import "server-only";

import { clientName } from "./client-name";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// Paying the business directly (supabase/migrations/20261231380000_direct_transfers.sql). Customer
// steps are server only (their routes are rate-limited); owner steps run as the owner, and the
// database checks it.

export type SentResult = { kind: "sent"; id: string; businessId: string; alert: boolean } | { kind: string };

/** "I've sent it" on a booking pass, with how much when it isn't the amount asked (null). */
export async function dbMarkTransferSent(token: string, saidKobo: number | null = null): Promise<SentResult> {
  const { data, error } = await adminClient().rpc("mark_transfer_sent", { p_token: token, p_said_kobo: saidKobo });
  if (error || !data) return { kind: "error" };
  const r = data as { kind: string; id?: string; business_id?: string; alert?: boolean };
  return r.kind === "sent" ? { kind: "sent", id: String(r.id), businessId: String(r.business_id), alert: r.alert === true } : { kind: r.kind };
}

/** "I've sent it" on a payment link, with how much when it isn't the amount asked (null). */
export async function dbMarkLinkSent(token: string, saidKobo: number | null = null): Promise<SentResult> {
  const { data, error } = await adminClient().rpc("mark_link_sent", { p_token: token, p_said_kobo: saidKobo });
  if (error || !data) return { kind: "error" };
  const r = data as { kind: string; id?: string; business_id?: string; alert?: boolean };
  return r.kind === "sent" ? { kind: "sent", id: String(r.id), businessId: String(r.business_id), alert: r.alert === true } : { kind: r.kind };
}

/** "Pay by card instead" on a transfer booking: it becomes a Paystack booking. */
export async function dbSwitchToCard(token: string, email: string, mode: "test" | "live" | null): Promise<string> {
  const { data, error } = await adminClient().rpc("switch_to_card", { p_token: token, p_email: email, p_mode: mode });
  if (error || !data) return "error";
  return String((data as { kind?: string }).kind ?? "error");
}

export interface WaitingTransfer {
  kind: "booking" | "link";
  id: string;
  firstName: string;
  phone: string | null;
  kobo: number;
  for: string | null;
  startsAt: string | null;
  ref: string;
  sentAt: string;
  token: string;
  /** What the customer says they sent (null: the amount asked, `kobo`). */
  saidKobo: number | null;
  /** Part-paid bookings: what came in before this transfer, and the whole deposit. */
  receivedKobo: number;
  depositKobo: number;
}

/** Payments to check: customers said they sent it, the owner hasn't answered (owner only). */
export async function dbWaitingTransfers(businessId: string): Promise<WaitingTransfer[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("waiting_transfers", { p_business: businessId });
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    kind: r.kind === "link" ? "link" : "booking",
    id: String(r.id),
    firstName: clientName(r.first_name),
    phone: (r.phone as string | null) ?? null,
    kobo: Number(r.kobo ?? 0),
    for: (r.for as string | null) ?? null,
    startsAt: (r.starts_at as string | null) ?? null,
    ref: String(r.ref ?? ""),
    sentAt: String(r.sent_at),
    token: String(r.token),
    saidKobo: r.said_kobo == null ? null : Number(r.said_kobo),
    receivedKobo: Number(r.received_kobo ?? 0),
    depositKobo: Number(r.deposit_kobo ?? r.kobo ?? 0),
  }));
}

/**
 * received: booked or paid (short: less than asked; backKobo: over the price, to send back).
 * part: a booking waiting for the rest (leftKobo) until `until`. taken: the time went.
 */
export type AnswerResult = { kind: string; token?: string; short?: boolean; leftKobo?: number; backKobo?: number; until?: string };

/** Got it / Not received (owner only). `kobo`: what they really sent, when it isn't the amount asked. */
export async function dbAnswerTransfer(kind: "booking" | "link", id: string, received: boolean, kobo: number | null): Promise<AnswerResult> {
  const sb = await createClient();
  const { data, error } =
    kind === "booking"
      ? await sb.rpc("answer_transfer", { p_booking: id, p_received: received, p_kobo: kobo })
      : await sb.rpc("answer_link_transfer", { p_link: id, p_received: received, p_kobo: kobo });
  if (error || !data) return { kind: error?.code === "42501" ? "no_access" : "error" };
  const r = data as { kind: string; token?: string; short?: boolean; left_kobo?: number; back_kobo?: number; until?: string };
  return {
    kind: r.kind,
    token: r.token,
    short: r.short === true,
    leftKobo: r.left_kobo == null ? undefined : Number(r.left_kobo),
    backKobo: r.back_kobo == null ? undefined : Number(r.back_kobo),
    until: r.until ?? undefined,
  };
}

/** Book them anyway (owner only): a part-paid booking, with what came in. */
export async function dbBookPartPaid(id: string): Promise<AnswerResult> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("book_part_paid", { p_booking: id });
  if (error || !data) return { kind: error?.code === "42501" ? "no_access" : "error" };
  const r = data as { kind: string; token?: string; back_kobo?: number };
  return { kind: r.kind, token: r.token, backKobo: r.back_kobo == null ? undefined : Number(r.back_kobo) };
}

/** "I've sent it back" (owner only): 'done', 'already', 'nothing', 'not_found'. */
export async function dbTransferRefundDone(id: string): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("transfer_refund_done", { p_booking: id });
  return error || !data ? "error" : String(data);
}

export interface PartPaid {
  /** waiting: part-paid, waiting for the rest. refund: money for the owner to send back. */
  state: "waiting" | "refund";
  id: string;
  firstName: string;
  phone: string | null;
  for: string | null;
  startsAt: string;
  ref: string;
  token: string;
  depositKobo: number;
  priceKobo: number | null;
  receivedKobo: number;
  /** What to send back: all of it for a time that wasn't kept, the difference over the price. */
  refundKobo: number;
  /** The part-paid wait ends (or ended). */
  until: string | null;
  /** The owner said a top-up hadn't come in. */
  missing: boolean;
  /** Booked, but paid more than the price. */
  overPrice: boolean;
  parts: { kobo: number; at: string }[];
}

/** Part-paid bookings and money to send back (owner only). */
export async function dbPartPaidTransfers(businessId: string): Promise<PartPaid[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("part_paid_transfers", { p_business: businessId });
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    state: r.state === "waiting" ? "waiting" : "refund",
    id: String(r.id),
    firstName: clientName(r.first_name),
    phone: (r.phone as string | null) ?? null,
    for: (r.for as string | null) ?? null,
    startsAt: String(r.starts_at),
    ref: String(r.ref ?? ""),
    token: String(r.token),
    depositKobo: Number(r.deposit_kobo ?? 0),
    priceKobo: r.price_kobo == null ? null : Number(r.price_kobo),
    receivedKobo: Number(r.received_kobo ?? 0),
    refundKobo: Number(r.refund_kobo ?? 0),
    until: (r.until as string | null) ?? null,
    missing: r.missing === true,
    overPrice: r.over_price === true,
    parts: Array.isArray(r.parts) ? (r.parts as { kobo: number; at: string }[]).map((p) => ({ kobo: Number(p.kobo), at: String(p.at) })) : [],
  }));
}

/** The owner's alert (server only): first name, amount and what for, never the number. */
export async function dbTransferAlert(kind: "booking" | "link", id: string) {
  const { data, error } = await adminClient().rpc("transfer_alert", { p_kind: kind, p_id: id });
  if (error || !data) return null;
  return data as {
    business_id: string;
    business_name: string;
    first_name: string;
    kobo: number;
    for: string | null;
    starts_at: string | null;
    ref: string;
    subscriptions: { endpoint: string; p256dh: string; auth: string }[];
  };
}

/** Unanswered transfers due another reminder (server only, the outbound cron). */
export async function dbTransfersToRemind(): Promise<{ kind: "booking" | "link"; id: string }[]> {
  const { data, error } = await adminClient().rpc("transfers_to_remind");
  if (error || !Array.isArray(data)) return [];
  return (data as { kind: string; id: string }[]).map((r) => ({ kind: r.kind === "link" ? "link" : "booking", id: String(r.id) }));
}

export async function dbTransferReminded(kind: "booking" | "link", id: string): Promise<void> {
  await adminClient().rpc("transfer_reminded", { p_kind: kind, p_id: id });
}

/** The customer copied the account number or the amount (server only, the first copy). */
export async function dbMarkTransferCopied(kind: "booking" | "link", token: string): Promise<boolean> {
  const { data, error } = await adminClient().rpc("mark_transfer_copied", { p_kind: kind, p_token: token });
  return !error && data === "ok";
}

export interface UnsentTransfer {
  kind: "booking" | "link";
  id: string;
  firstName: string;
  phone: string | null;
  kobo: number;
  for: string | null;
  startsAt: string | null;
  ref: string;
  token: string;
  createdAt: string;
  /** When they copied the account number or amount: they probably paid. */
  copiedAt: string | null;
  /** The owner said Not received earlier: the money may still come. */
  notReceived: boolean;
  /** A booking whose 30 minutes ran out. */
  expired: boolean;
}

/** Transfers the customer hasn't marked as sent (owner only): the owner can confirm them from the bank. */
export async function dbUnsentTransfers(businessId: string): Promise<UnsentTransfer[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("unsent_transfers", { p_business: businessId });
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    kind: r.kind === "link" ? "link" : "booking",
    id: String(r.id),
    firstName: clientName(r.first_name),
    phone: (r.phone as string | null) ?? null,
    kobo: Number(r.kobo ?? 0),
    for: (r.for as string | null) ?? null,
    startsAt: (r.starts_at as string | null) ?? null,
    ref: String(r.ref ?? ""),
    token: String(r.token),
    createdAt: String(r.created_at),
    copiedAt: (r.copied_at as string | null) ?? null,
    notReceived: r.not_received === true,
    expired: r.expired === true,
  }));
}

/** Copied 10 minutes ago and still not marked as sent: due one nudge (server only, the outbound cron). */
export async function dbTransfersToNudge(): Promise<{ kind: "booking" | "link"; id: string }[]> {
  const { data, error } = await adminClient().rpc("transfers_to_nudge");
  if (error || !Array.isArray(data)) return [];
  return (data as { kind: string; id: string }[]).map((r) => ({ kind: r.kind === "link" ? "link" : "booking", id: String(r.id) }));
}

export async function dbTransferNudged(kind: "booking" | "link", id: string): Promise<void> {
  await adminClient().rpc("transfer_nudged", { p_kind: kind, p_id: id });
}
