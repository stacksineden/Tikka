import "server-only";

// "Before you come" data (lib/before-visit.ts has the rules). Owners read and save their own through
// my_before_visit() and save_before_visit(); the pass reads one booking's note on the server. The demo
// keeps them in memory.

import { beforeKey } from "./before-visit";
import { demoBookingByToken } from "./bookings-data";
import { isDbId } from "./data";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

const demo: Map<string, Record<string, string>> = ((globalThis as { __tikkaBeforeVisit?: Map<string, Record<string, string>> }).__tikkaBeforeVisit ??= new Map());

/** The owner's notes by service name (lowercase). null: couldn't read them. */
export async function getBefore(user: Pick<SessionUser, "id">, b: Pick<Business, "id">): Promise<Record<string, string> | null> {
  if (!isDbId(user.id)) return demo.get(user.id) ?? {};
  const { data, error } = await (await createClient()).rpc("my_before_visit", { p_business: b.id });
  return error ? null : ((data as Record<string, string>) ?? {});
}

export async function saveBefore(user: Pick<SessionUser, "id">, b: Pick<Business, "id">, list: { service: string; notes: string }[]): Promise<boolean> {
  if (!isDbId(user.id)) {
    demo.set(user.id, { ...demo.get(user.id), ...Object.fromEntries(list.map((x) => [beforeKey(x.service), x.notes.trim()])) });
    return true;
  }
  const { data, error } = await (await createClient()).rpc("save_before_visit", { p_business: b.id, p_notes: list });
  return !error && data === true;
}

/** The note for one booking, by its pass. */
export async function passBefore(token: string): Promise<string | null> {
  const d = demoBookingByToken(token);
  if (d) return demo.get(d.ownerId)?.[beforeKey(d.booking.service)] ?? null;
  const { data } = await adminClient().rpc("booking_before_visit", { p_token: token });
  return typeof data === "string" ? data : null;
}
