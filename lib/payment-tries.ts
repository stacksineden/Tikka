import "server-only";

import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// Payment tries (supabase/migrations/20261231270000_payment_tries.sql): every checkout Tikka starts
// with Paystack, and what Paystack later says happened, so Tikka admin can see why a payment didn't
// go through without searching Paystack. Logging never throws and never blocks a payment.

export type TryOutcome = "started" | "start_failed" | "paid" | "failed" | "abandoned" | "reversed";

export interface PaymentTry {
  reference: string;
  kind: "deposit" | "pay_link" | "plus" | "drop" | "other";
  mode: "test" | "live";
  amountKobo: number;
  outcome: TryOutcome;
  message: string | null;
  channel: string | null;
  attempts: number | null;
  errors: number | null;
  history: { type?: string; message?: string; time?: number }[];
  createdAt: string;
  checkedAt: string | null;
  paidAt: string | null;
  email: string | null;
  businessName: string | null;
  businessSlug: string | null;
  service: string | null;
  priceKobo: number | null;
}

type Row = Record<string, unknown>;

/** The server started a checkout: Paystack gave a page (ok) or refused it (with its message). */
export async function logPaymentTry(input: { reference: string; mode: "test" | "live" | null; amountKobo: number; email?: string | null; ok: boolean; message?: string | null }): Promise<void> {
  if (!input.mode) return;
  try {
    await adminClient().rpc("log_payment_try", {
      p_reference: input.reference,
      p_mode: input.mode,
      p_amount_kobo: input.amountKobo,
      p_email: input.email ?? null,
      p_ok: input.ok,
      p_message: input.message ?? null,
    });
  } catch {}
}

/** What Paystack said about a try (the webhook on success, or verify from the scheduler). */
export async function savePaymentCheck(reference: string, c: { status: string; message?: string | null; channel?: string | null; attempts?: number | null; errors?: number | null; history?: unknown }): Promise<void> {
  try {
    await adminClient().rpc("save_payment_check", {
      p_reference: reference,
      p_status: c.status,
      p_message: c.message ?? null,
      p_channel: c.channel ?? null,
      p_attempts: c.attempts ?? null,
      p_errors: c.errors ?? null,
      p_history: Array.isArray(c.history) ? c.history.slice(0, 30) : null,
    });
  } catch {}
}

/** The scheduler: ask Paystack about tries 20+ minutes old that haven't finished (this key's mode only). */
export async function checkPaymentTries(mode: "test" | "live" | null, verify: (reference: string) => Promise<{ status: string; message: string | null; channel: string | null; attempts: number | null; errors: number | null; history: unknown }>): Promise<number> {
  if (!mode) return 0;
  const { data, error } = await adminClient().rpc("payment_tries_to_check", { p_mode: mode, p_limit: 20 });
  if (error || !Array.isArray(data)) return 0;
  let n = 0;
  for (const ref of data as unknown[]) {
    const reference = typeof ref === "string" ? ref : String((ref as Row)?.payment_tries_to_check ?? "");
    if (!reference) continue;
    try {
      const v = await verify(reference);
      await savePaymentCheck(reference, v);
      n++;
    } catch (e) {
      // Paystack doesn't know the reference: the customer never got as far as paying.
      await savePaymentCheck(reference, { status: "abandoned", message: e instanceof Error ? e.message : null });
    }
  }
  return n;
}

export async function dbAdminPaymentTries(businessId?: string | null, days = 14): Promise<PaymentTry[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_payment_tries", { p_business: businessId ?? null, p_days: days });
  if (error || !Array.isArray(data)) return [];
  return (data as Row[]).map((r) => ({
    reference: String(r.reference),
    kind: r.kind as PaymentTry["kind"],
    mode: r.mode as PaymentTry["mode"],
    amountKobo: Number(r.amount_kobo ?? 0),
    outcome: r.outcome as TryOutcome,
    message: (r.message as string | null) ?? null,
    channel: (r.channel as string | null) ?? null,
    attempts: r.attempts == null ? null : Number(r.attempts),
    errors: r.errors == null ? null : Number(r.errors),
    history: Array.isArray(r.history) ? (r.history as PaymentTry["history"]) : [],
    createdAt: String(r.created_at),
    checkedAt: (r.checked_at as string | null) ?? null,
    paidAt: (r.paid_at as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    businessName: (r.business_name as string | null) ?? null,
    businessSlug: (r.business_slug as string | null) ?? null,
    service: (r.service as string | null) ?? null,
    priceKobo: r.price_kobo == null ? null : Number(r.price_kobo),
  }));
}

/* ------------------------------------------------------------ pay in full */

/** How much this booking can be paid in full online (0: only the deposit). Server only. */
export async function dbFullPayKobo(businessId: string, serviceId: string, totalKobo: number, mode: "test" | "live" | null): Promise<number> {
  if (!mode) return 0;
  const { data, error } = await adminClient().rpc("full_pay_kobo", { p_business: businessId, p_service: serviceId, p_total: totalKobo, p_mode: mode });
  return error ? 0 : Number(data ?? 0);
}

/** The customer chose to pay it all: the held booking's deposit becomes the whole price (if allowed). */
export async function dbHoldPayFull(token: string, mode: "test" | "live" | null): Promise<boolean> {
  if (!mode) return false;
  const { data, error } = await adminClient().rpc("hold_pay_full", { p_token: token, p_mode: mode });
  return !error && (data as Row | null)?.kind === "full";
}

/* ------------------------------------------------------------ didn't finish paying (owners) */

export interface UnpaidHold {
  id: string;
  firstName: string;
  phone: string;
  service: string;
  startsAt: string;
  depositKobo: number;
  priceKobo: number;
  createdAt: string;
  tries: number;
  /** What the last try asked them to pay (deposit plus any fee). */
  askedKobo: number | null;
  /** By transfer: the owner can confirm it from their bank ("They paid me"). */
  transfer: boolean;
}

export async function dbUnpaidHolds(businessId: string): Promise<UnpaidHold[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("unpaid_holds", { p_business: businessId });
  if (error || !Array.isArray(data)) return [];
  return (data as Row[]).map((r) => ({
    id: String(r.id),
    firstName: String(r.first_name ?? ""),
    phone: String(r.phone ?? ""),
    service: String(r.service ?? ""),
    startsAt: String(r.starts_at),
    depositKobo: Number(r.deposit_kobo ?? 0),
    priceKobo: Number(r.price_kobo ?? 0),
    createdAt: String(r.created_at),
    tries: Number(r.tries ?? 1),
    askedKobo: r.paid_kobo == null ? null : Number(r.paid_kobo),
    transfer: r.pay_by === "transfer",
  }));
}

export async function dbDismissUnpaidHold(businessId: string, bookingId: string): Promise<boolean> {
  const sb = await createClient();
  const { error } = await sb.rpc("dismiss_unpaid_hold", { p_business: businessId, p_booking: bookingId });
  return !error;
}
