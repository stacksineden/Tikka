"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendDemoPayAlert } from "@/lib/money-alert-data";
import { getBusiness, isDbId, memberBusinessId } from "@/lib/data";
import { dbCancelPayLink, dbCounterExtras, dbCreatePayLink } from "@/lib/paylinks-db";
import { paystackMode } from "@/lib/paystack";
import { phoneKey } from "@/lib/clients";
import { cancelDemoPayLink, createDemoPayLink, isDemoToken, payDemoLink } from "@/lib/paylinks-demo";
import { getOwnerUser, getSessionUser } from "@/lib/session";
import type { SessionUser } from "@/lib/types";
import { openBookingFor, type OpenBooking } from "@/lib/bill";
import { getBookings } from "@/lib/bookings-data";
import { timeLabel, todayKey, watInstant, watParts } from "@/lib/bookings";
import { getLedger } from "@/lib/ledger-data";
import { siteUrl } from "@/lib/supabase/env";
import { dbPayoutState } from "@/lib/payouts-db";
import { trackAction } from "@/lib/analytics-server";
import { EVENTS } from "@/lib/analytics";

// Pay links from the dashboard (REVENUE_PLAN 5.3). Owners only; the database checks again that
// payments are open, the account matches this Paystack key, and the amount is within the maximum.

export type CreateResult =
  | { kind: "created"; url: string }
  /** Their booking today still has money left: ask "Is this for that booking?" before making a separate link. */
  | { kind: "open_booking"; booking: OpenBooking & { time: string } }
  | { kind: string; maxKobo?: number };

/**
 * A payment link for someone with a booking today that isn't marked paid and has money left belongs on
 * that booking (Maril kay, 21 Dec 2026: a "Balance" link became a second walk-in). Owners only.
 */
async function openBookingToday(user: SessionUser, phone: string | undefined): Promise<(OpenBooking & { time: string }) | null> {
  if (!phone) return null;
  const now = new Date();
  const today = todayKey(now);
  const start = new Date(watInstant(today, 0));
  const [bookings, ledger] = await Promise.all([getBookings(user, start, new Date(start.getTime() + 86_400_000)), getLedger(user)]);
  const settled = new Set(ledger.sales.filter((x) => x.bookingId).map((x) => x.bookingId!));
  const hit = openBookingFor(phone, bookings, (id) => settled.has(id), (iso) => watParts(iso).day === today);
  return hit ? { ...hit, time: timeLabel(hit.startsAt) } : null;
}

export async function createPayLinkAction(input: { naira: number; note: string; name: string; claimId?: string; phone?: string; saleId?: string; notForBooking?: boolean }): Promise<CreateResult> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (user && b && !input.saleId && !input.claimId && !input.notForBooking) {
    const open = await openBookingToday(user, phoneKey(input.phone) ?? undefined).catch(() => null);
    if (open) return { kind: "open_booking", booking: open };
  }
  // NEW DIRECTION (demo businesses): the in-memory pay links, paid by pretending on the pay page.
  if (user && b && !isDbId(b.id)) {
    const phone = phoneKey(input.phone) ?? undefined;
    // Every customer has a WhatsApp number (a balance's sale already has one).
    if (!phone && !input.saleId) return { kind: "bad_phone" };
    const r = await createDemoPayLink(
      user,
      b.slug,
      {
        amountKobo: Math.round(Number(input.naira) * 100),
        note: String(input.note ?? ""),
        name: String(input.name ?? ""),
        phone,
        for: input.saleId ? { kind: "balance", saleId: String(input.saleId) } : input.claimId ? { kind: "tikka", claimId: String(input.claimId) } : { kind: "other" },
      },
      new Date(),
    );
    if (r.kind !== "created") return r;
    revalidatePath("/app", "layout");
    return { kind: "created", url: `${siteUrl()}/pay/${r.token}` };
  }
  const mode = paystackMode();
  if (!b || !isDbId(b.id) || !mode) return { kind: "not_enabled" };
  const kobo = Math.round(Number(input.naira) * 100);
  if (!Number.isFinite(kobo)) return { kind: "too_small" };
  // A balance's sale and a Tikka bring their own number; anything else needs one (every customer has a WhatsApp number).
  const phone = phoneKey(input.phone) ?? undefined;
  if (!phone && !input.saleId && !input.claimId) return { kind: "bad_phone" };
  const r = await dbCreatePayLink(b.id, {
    amountKobo: kobo,
    note: String(input.note ?? ""),
    name: String(input.name ?? ""),
    claimId: input.claimId,
    mode,
    saleId: input.saleId && isDbId(String(input.saleId)) ? String(input.saleId) : undefined,
    phone,
  });
  if (r.kind !== "created") return { kind: String(r.kind), maxKobo: r.max_kobo == null ? undefined : Number(r.max_kobo) };
  trackAction(user!, EVENTS.paymentLinkSent, { for: input.saleId ? "balance" : input.claimId ? "tikka" : "other" });
  revalidatePath("/app", "layout");
  return { kind: "created", url: `${siteUrl()}/pay/${String(r.token)}` };
}

export async function cancelPayLinkAction(id: string): Promise<{ kind: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (user && b && !isDbId(b.id)) {
    const ok = await cancelDemoPayLink(user, String(id));
    revalidatePath("/app", "layout");
    return { kind: ok ? "cancelled" : "not_found" };
  }
  if (!b || !isDbId(b.id)) return { kind: "no_access" };
  const kind = await dbCancelPayLink(b.id, id);
  revalidatePath("/app/money");
  return { kind };
}

/** At the counter, beside a Tikka's code: paid online for it and its booking (owners and staff; never the number). */
export async function counterExtrasAction(code: string): Promise<{ paidKobo: number; booking: { startsAt: string; service: string; code: string } | null }> {
  const user = await getSessionUser();
  const biz = user ? await memberBusinessId(user) : null;
  if (!biz || !isDbId(biz)) return { paidKobo: 0, booking: null };
  return dbCounterExtras(biz, String(code ?? "").slice(0, 20));
}

/** DEMO: the customer's pay page pretends the payment (only demo links, which exist only in development). */
export async function payDemoLinkAction(token: string): Promise<{ kind: string }> {
  const t = String(token ?? "");
  if (!isDemoToken(t)) return { kind: "not_found" };
  const r = await payDemoLink(t, new Date());
  if (r.kind === "paid") {
    const l = r.link;
    // The owner's "₦X paid" alert, after the customer's page has answered.
    after(async () => {
      const b = await getBusiness({ id: l.owner, role: "owner" });
      await sendDemoPayAlert(l.owner, { businessName: b?.name ?? "Tikka", firstName: l.customerName ?? "", amountKobo: l.amountKobo, note: l.note, linkId: l.id });
    });
  }
  revalidatePath(`/pay/${t}`);
  revalidatePath("/app", "layout");
  return { kind: r.kind };
}

/**
 * Whether this business's payment links are paid by bank transfer straight to its account (direct
 * transfers). "They want to transfer instead?" hides then: the link already shows the account.
 */
export async function takesTransfersAction(): Promise<boolean> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!b || !isDbId(b.id)) return false;
  const state = await dbPayoutState(b.id).catch(() => null);
  return !!state?.transfer.ready;
}
