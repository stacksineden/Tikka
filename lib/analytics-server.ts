import "server-only";

import { after } from "next/server";
import { PostHog } from "posthog-node";
import { getBusiness, isDbId } from "./data";
import type { SessionUser } from "./types";
import { analyticsHost, analyticsKey, EVENTS, scrubProps, type EventName, type EventProps } from "./analytics";
import { adminClient } from "./supabase/admin";

// Server-side events and errors for PostHog (lib/analytics.ts says what may be sent). Events that
// happen without the owner's browser, like a customer's booking or deposit, are recorded against the
// business id. Off without NEXT_PUBLIC_POSTHOG_KEY. Never throws, never slows a request: callers run
// it inside after().

let client: PostHog | null = null;
function ph(): PostHog | null {
  const key = analyticsKey();
  if (!key) return null;
  client ??= new PostHog(key, { host: analyticsHost(), flushAt: 1, flushInterval: 0 });
  return client;
}

/** An event for a business (its id only). */
export async function trackServer(businessId: string, event: EventName, props?: EventProps): Promise<void> {
  try {
    const p = ph();
    if (!p) return;
    p.capture({ distinctId: businessId, event, properties: scrubProps({ ...props, business_id: businessId, source: "server" }) });
    await p.flush();
  } catch {
    // Analytics never breaks a request.
  }
}

/** A server error (instrumentation.ts onRequestError): the message, the route and its kind, nothing else. */
export async function trackServerError(err: unknown, path: string, kind: string): Promise<void> {
  try {
    const p = ph();
    if (!p) return;
    const e = err instanceof Error ? err : new Error(String(err));
    p.captureException(e, { distinctId: "server", properties: scrubProps({ $current_url: path, route_kind: kind }) });
    await p.flush();
  } catch {
    // Never throws.
  }
}

/**
 * An event from a server action, for the signed-in person's business (real businesses only, never
 * Tikka admins). Runs after the response, so it never slows the action.
 */
export function trackAction(user: Pick<SessionUser, "id" | "role" | "businessOwnerId" | "isAdmin">, event: EventName, props?: EventProps): void {
  if (!analyticsKey() || user.isAdmin) return;
  after(async () => {
    const b = await getBusiness(user as SessionUser).catch(() => null);
    if (b && isDbId(b.id)) await trackServer(b.id, event, { ...props, role: user.role });
  });
}

/** A customer paid a booking's deposit (the webhook or the return to the pass): for that booking's business. */
export async function trackDepositReceived(bookingId: string): Promise<void> {
  if (!analyticsKey()) return;
  try {
    const { data } = await adminClient().from("bookings").select("business_id, deposit_paid_kobo").eq("id", bookingId).maybeSingle();
    if (data?.business_id) await trackServer(String(data.business_id), EVENTS.depositReceived, { kobo: Number(data.deposit_paid_kobo ?? 0) });
  } catch {
    // Never throws.
  }
}
