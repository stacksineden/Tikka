import "server-only";

import type { BookingChoice } from "./booking-price";
import type { Booking, BookingRules, BookingSetup, DepositSettings, ServiceDepositMode } from "./bookings";
import { DEFAULT_NO_SHOW_RULE, type NoShowRule, type NoShowStatus } from "./no-show";
import { laterFrom, planFrom } from "./quote-parts";
import { adminClient } from "./supabase/admin";
import type { TransferAccount } from "./transfers";
import { createClient } from "./supabase/server";

// Bookings for businesses in Supabase (supabase/migrations/20261120100000_bookings.sql). Who may
// do what (owners, staff, the public) is checked in the database, not here.

type Row = Record<string, unknown>;

export function bookingFrom(r: Row): Booking {
  return {
    id: String(r.id),
    service: String(r.service),
    serviceId: (r.service_id as string | null) ?? undefined,
    minutes: Number(r.minutes),
    wholeDay: r.event_day === true,
    startsAt: String(r.starts_at),
    endsAt: String(r.ends_at),
    firstName: String(r.first_name),
    phone: (r.phone as string | null) ?? undefined,
    source: r.source as Booking["source"],
    status: r.status as Booking["status"],
    code: String(r.code),
    claimId: (r.claim_id as string | null) ?? undefined,
    leadId: (r.lead_id as string | null) ?? undefined,
    viewToken: (r.view_token as string | null) ?? undefined,
    moved: r.moved === true,
    createdAt: String(r.created_at),
    depositPaidKobo: r.deposit_paid_kobo == null ? undefined : Number(r.deposit_paid_kobo),
    depositPaidAt: (r.deposit_paid_at as string | null) ?? undefined,
    depositMethod: (r.deposit_method as Booking["depositMethod"] | null) ?? undefined,
    priceKobo: r.price_kobo == null ? undefined : Number(r.price_kobo),
    tikkaOffKobo: r.tikka_off_kobo == null ? undefined : Number(r.tikka_off_kobo),
    priceKind: (r.price_kind as Booking["priceKind"]) ?? undefined,
    depositCounts: r.deposit_counts == null ? undefined : r.deposit_counts === true,
    laterPayments: laterFrom(r.later_payments),
    plan: planFrom(r.plan),
    // Booking with choices (booking_choices migration): the address reaches owners only.
    homeArea: (r.home_area as string | null) ?? undefined,
    detail: (r.detail as string | null) ?? undefined,
    foundVia: r.found_via === "search" ? "search" : undefined,
    foundNew: r.found_new == null ? undefined : r.found_new === true,
    paidInFull: r.paid_in_full === true,
    personId: (r.person_id as string | null) ?? undefined,
    personName: (r.person_name as string | null) ?? undefined,
    mine: r.mine === true,
    askedId: (r.asked_id as string | null) ?? undefined,
    askedName: (r.asked_name as string | null) ?? undefined,
    askedTold: r.asked_told === true,
  };
}

/** What the booking sheet needs to work out free times, or null when bookings are off. Public. */
export async function dbBookingRules(businessId: string, from: Date, days: number): Promise<BookingRules | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("booking_busy", { p_business: businessId, p_from: from.toISOString(), p_days: days });
  if (error || !data) return null;
  const r = data as Row;
  return {
    capacity: Number(r.capacity),
    noticeMinutes: Number(r.notice_minutes),
    aheadDays: Number(r.ahead_days),
    hours: (r.hours as BookingRules["hours"]) ?? null,
    busy: (r.busy as [string, string][]) ?? [],
    blocked: (r.blocked as [string, string][]) ?? [],
  };
}

export type BookResult = { kind: "booked" | "already" | "pay"; token: string; code?: string; id?: string; deposit_kobo?: number; pay_by?: "transfer" | "paystack" } | { kind: string };

/** book_time(): server only, after the route's rate limits. */
export async function dbBookTime(input: {
  businessId: string;
  serviceId: string;
  startsAt: string;
  firstName: string;
  phone: string;
  futureOffers: boolean;
  visitorId: string;
  mode: "test" | "live" | null;
  email: string | null;
}): Promise<BookResult> {
  const { data, error } = await adminClient().rpc("book_time", {
    p_business: input.businessId,
    p_service: input.serviceId,
    p_start: input.startsAt,
    p_first_name: input.firstName,
    p_phone: input.phone,
    p_future: input.futureOffers,
    p_visitor: input.visitorId,
    p_mode: input.mode,
    p_email: input.email,
  });
  if (error) return { kind: error.code === "P0002" ? "not_found" : "error" };
  return data as BookResult;
}

export interface BookingPass {
  code: string;
  service: string;
  minutes: number;
  wholeDay?: boolean;
  startsAt: string;
  status: Booking["status"];
  firstName: string;
  moved: boolean;
  businessSlug: string;
  businessId: string;
  /** Deposits: what it takes, what was paid, the price when booked, and whether the 10-minute hold is live. */
  depositKobo?: number;
  depositPaidKobo?: number;
  depositCounts?: boolean;
  priceKobo?: number;
  priceKind?: string;
  holdLive?: boolean;
  /** Booked with a Tikka: its card link (code and QR for the counter), its reward, and whether it's used. */
  tikka?: { token: string; reward: string; used: boolean };
  /** A home visit's address (the demo; real passes say only that it's a home visit), and what was picked. */
  homeArea?: string;
  home?: boolean;
  detail?: string;
  /** Who made it: a booking the owner added never shows a balance amount and is moved by messaging them. */
  source?: Booking["source"];
  /** The owner said nothing more is due. */
  paidInFull?: boolean;
  depositMethod?: Booking["depositMethod"];
  depositPaidAt?: string;
  /** Paid in parts (lib/quote-parts.ts), and whether the visit's bill is already made (nothing more to pay here). */
  plan?: Booking["plan"];
  laterPayments?: Booking["laterPayments"];
  settled?: boolean;
  /** They chose who does it: the name on it now. */
  withPerson?: string;
  /** Paid by transfer to the business (docs/DIRECT_TRANSFERS.md): the account while it's held, and where it's at. */
  transfer?: {
    account: TransferAccount | null;
    holdUntil: string | null;
    sentAt: string | null;
    answer: "received" | "not_received" | "part" | null;
    cardToo: boolean;
    idChecked: boolean;
    /** What they said they sent, what the business confirmed so far (part-paid), whether the business
     *  said the last top-up hadn't come in, and whether the part-paid wait ran out (money to come back). */
    saidKobo: number | null;
    receivedKobo: number;
    missing: boolean;
    lapsed: boolean;
  };
}

/** The customer's booking pass, by its link. Never the phone number. */
export async function dbBookingPass(token: string): Promise<BookingPass | null> {
  if (!/^[0-9a-f]{24}$/.test(token)) return null;
  const { data, error } = await adminClient().rpc("booking_pass", { p_token: token });
  if (error || !data) return null;
  const r = data as Row;
  return {
    code: String(r.code),
    service: String(r.service),
    minutes: Number(r.minutes),
    wholeDay: r.event_day === true,
    startsAt: String(r.starts_at),
    status: r.status as Booking["status"],
    firstName: String(r.first_name),
    moved: r.moved === true,
    businessSlug: String(r.business_slug),
    businessId: String(r.business_id),
    depositKobo: r.deposit_kobo == null ? undefined : Number(r.deposit_kobo),
    depositPaidKobo: r.deposit_paid_kobo == null ? undefined : Number(r.deposit_paid_kobo),
    depositCounts: r.deposit_counts == null ? undefined : r.deposit_counts === true,
    priceKobo: r.price_kobo == null ? undefined : Number(r.price_kobo),
    priceKind: (r.price_kind as string | null) ?? undefined,
    holdLive: r.hold_live === true,
    tikka: r.tikka_token ? { token: String(r.tikka_token), reward: String(r.tikka_reward ?? ""), used: r.tikka_used === true } : undefined,
    home: r.home === true,
    detail: (r.detail as string | null) ?? undefined,
    source: (r.source as Booking["source"] | null) ?? undefined,
    paidInFull: r.paid_in_full === true,
    depositMethod: (r.deposit_method as Booking["depositMethod"] | null) ?? undefined,
    depositPaidAt: (r.deposit_paid_at as string | null) ?? undefined,
    plan: planFrom(r.plan),
    laterPayments: laterFrom(r.later_payments),
    settled: r.settled === true,
    withPerson: (r.with_person as string | null) ?? undefined,
    transfer:
      r.pay_by === "transfer"
        ? {
            account: r.account
              ? {
                  bankName: String((r.account as Row).bank_name ?? ""),
                  accountNumber: String((r.account as Row).account_number ?? ""),
                  accountName: String((r.account as Row).account_name ?? ""),
                }
              : null,
            holdUntil: (r.hold_until as string | null) ?? null,
            sentAt: (r.transfer_sent_at as string | null) ?? null,
            answer: r.transfer_answer === "received" || r.transfer_answer === "not_received" || r.transfer_answer === "part" ? r.transfer_answer : null,
            cardToo: r.card_too === true,
            idChecked: r.id_checked === true,
            saidKobo: r.transfer_said_kobo == null ? null : Number(r.transfer_said_kobo),
            receivedKobo: Number(r.transfer_received_kobo ?? 0),
            missing: r.transfer_missing === true,
            lapsed: r.transfer_lapsed === true,
          }
        : undefined,
  };
}

/** set_booking_paid_in_full(): 'saved', or 'not_found', 'cancelled', 'no_deposit', 'settled'. */
export async function dbSetPaidInFull(businessId: string, bookingId: string, full: boolean): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_booking_paid_in_full", { p_business: businessId, p_booking: bookingId, p_full: full });
  return error || !data ? "error" : String(data);
}

/** set_booking_free(): their free reward covers the whole visit, or not after all. Owner only. */
export async function dbSetBookingFree(businessId: string, bookingId: string, free: boolean): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_booking_free", { p_business: businessId, p_booking: bookingId, p_free: free });
  return error || !data ? "error" : String(data);
}

/* ------------------------------------------------ booking with choices (docs/DB_MOVE.md step 2) */

export interface ChoiceInput {
  option?: number;
  people?: number[];
  extras?: number[];
  home?: boolean;
  /** A home visit's zone (lib/travel.ts): the server charges that zone's fee or marks travel to agree. */
  zone?: import("./travel").TravelZone;
  /** Per hour or per item: how many (the server keeps it within the owner's range). */
  qty?: number;
}

/** book_time_v2(): Postgres prices the picks and works out the deposit. Server only, after the route's rate limits. */
export async function dbBookTimeV2(input: {
  businessId: string;
  serviceId: string;
  startsAt: string;
  firstName: string;
  phone: string;
  choice: ChoiceInput;
  address?: string;
  area?: string;
  answers?: string;
  futureOffers: boolean;
  visitorId: string;
  mode: "test" | "live" | null;
  email: string | null;
  /** The person they chose (book_time_with(): that person too, or no booking). */
  personId?: string;
}): Promise<BookResult> {
  const { data, error } = await adminClient().rpc(input.personId ? "book_time_with" : "book_time_v2", {
    ...(input.personId ? { p_person: input.personId } : {}),
    p_business: input.businessId,
    p_service: input.serviceId,
    p_start: input.startsAt,
    p_first_name: input.firstName,
    p_phone: input.phone,
    p_choice: input.choice,
    p_address: input.address ?? null,
    p_area: input.area ?? null,
    p_answers: input.answers ?? null,
    p_future: input.futureOffers,
    p_visitor: input.visitorId,
    p_mode: input.mode,
    p_email: input.email,
  });
  if (error) return { kind: "error" };
  return data as BookResult;
}

export interface ServerPrice {
  /** A visit from their prepaid package covers this much: no deposit, only anything above it on the day. */
  packageKobo?: number;
  totalKobo: number;
  depositKobo: number;
  depositCounts: boolean;
  minutes: number;
  gapMinutes: number;
  /** They missed bookings here before (no-show protection): the deposit is the full price. */
  full: boolean;
  /** How the deposit is paid: by transfer to the business, or on Paystack (docs/DIRECT_TRANSFERS.md). */
  payBy: "transfer" | "paystack" | null;
  /** A transfer business that takes cards too ("Pay by card instead"). */
  cardToo: boolean;
}

/**
 * price_booking(): what the sheet shows before Pay, the same sums book_time_v2() charges. With the
 * customer's number (the 5-argument form, server only) it says whether they pay in full.
 */
export async function dbPriceBooking(businessId: string, serviceId: string, choice: ChoiceInput, mode: "test" | "live" | null, phone?: string | null, startsAt?: string | null): Promise<ServerPrice | null> {
  const { data, error } = await adminClient().rpc("price_booking", { p_business: businessId, p_service: serviceId, p_choice: choice, p_mode: mode, p_phone: phone ?? null, ...(startsAt ? { p_start: startsAt } : {}) });
  if (error || !data) return null;
  const r = data as Row;
  return {
    totalKobo: Number(r.total_kobo),
    depositKobo: Number(r.deposit_kobo),
    depositCounts: r.deposit_counts === true,
    minutes: Number(r.minutes),
    gapMinutes: Number(r.gap_minutes ?? 0),
    full: r.full === true,
    packageKobo: r.package_kobo == null ? undefined : Number(r.package_kobo),
    payBy: r.pay_by === "transfer" || r.pay_by === "paystack" ? r.pay_by : null,
    cardToo: r.card_too === true,
  };
}

/* ------------------------------------------------------------ no-show protection (owners only) */

export async function dbNoShowRule(businessId: string): Promise<NoShowRule> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_no_show_rule", { p_business: businessId });
  if (error || !data) return DEFAULT_NO_SHOW_RULE;
  const r = data as Row;
  return { on: r.on !== false, limit: Number(r.limit ?? 2) };
}

export async function dbSetNoShowRule(businessId: string, rule: NoShowRule): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_no_show_rule", { p_business: businessId, p_on: rule.on, p_limit: rule.limit });
  if (error) throw new Error("Only the owner changes no-show protection.");
  return String(data);
}

export async function dbNoShowStatus(businessId: string, phone: string): Promise<NoShowStatus | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("no_show_status", { p_business: businessId, p_phone: phone });
  if (error || !data) return null;
  const r = data as Row;
  return { count: Number(r.count ?? 0), rule: { on: r.on !== false, limit: Number(r.limit ?? 2) }, paysInFull: r.pays_in_full === true, forgivenAt: (r.forgiven_at as string | null) ?? undefined };
}

export async function dbForgiveNoShows(businessId: string, phone: string): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("forgive_no_shows", { p_business: businessId, p_phone: phone });
  if (error) throw new Error("Only the owner forgives missed bookings.");
  return String(data);
}

/** change_from_pass(): move (24 hours' notice, the deposit stays) or cancel (no refund). Server only. */
export async function dbChangeFromPass(token: string, change: { kind: "cancel" } | { kind: "move"; startsAt: string }): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!/^[0-9a-f]{24}$/.test(token)) return { ok: false, reason: "not_found" };
  const { data, error } = await adminClient().rpc("change_from_pass", {
    p_token: token,
    p_kind: change.kind,
    p_start: change.kind === "move" ? change.startsAt : null,
  });
  if (error || !data) return { ok: false, reason: "error" };
  const kind = String((data as Row).kind);
  return kind === "moved" || kind === "cancelled" ? { ok: true } : { ok: false, reason: kind };
}

/* ------------------------------------------------------------ the waitlist (docs/DB_MOVE.md step 3) */

/** join_waitlist(): one entry per number per day. Server only, after the route's rate limits. */
export async function dbJoinWaitlist(input: { businessId: string; serviceId: string; day: string; firstName: string; phone: string; visitorId: string }): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { data, error } = await adminClient().rpc("join_waitlist", {
    p_business: input.businessId,
    p_service: input.serviceId,
    p_day: input.day,
    p_first_name: input.firstName,
    p_phone: input.phone,
    p_visitor: input.visitorId,
  });
  if (error || !data) return { ok: false, reason: "error" };
  const kind = String((data as Row).kind);
  return kind === "joined" ? { ok: true } : { ok: false, reason: kind };
}

export interface WaitlistRow {
  id: string;
  day: string;
  serviceId?: string;
  service: string;
  name: string;
  phone: string;
  createdAt: string;
}

/** get_waitlist(): the owner's waitlist from today on (owners only: it holds numbers). */
export async function dbGetWaitlist(businessId: string): Promise<WaitlistRow[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_waitlist", { p_business: businessId });
  if (error) return [];
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r.id),
    day: String(r.day),
    serviceId: (r.service_id as string | null) ?? undefined,
    service: String(r.service),
    name: String(r.first_name),
    phone: String(r.phone),
    createdAt: String(r.created_at),
  }));
}

/** remove_waitlist(): "Done, remove" (owners only). */
export async function dbRemoveWaitlist(businessId: string, id: string): Promise<void> {
  const sb = await createClient();
  await sb.rpc("remove_waitlist", { p_business: businessId, p_id: id });
}

/** What moving from the pass needs: the business, the booking's own time and gap, and whether it's an event day. */
export async function dbPassBooking(token: string): Promise<{ slug: string; minutes: number; gap: number; eventDay: boolean; startsAt: string; personId?: string } | null> {
  if (!/^[0-9a-f]{24}$/.test(token)) return null;
  const { data, error } = await adminClient().rpc("booking_pass", { p_token: token });
  if (error || !data) return null;
  const r = data as Row;
  return { slug: String(r.business_slug), minutes: Number(r.minutes), gap: Number(r.gap_minutes ?? 0), eventDay: r.event_day === true, startsAt: String(r.starts_at), personId: (r.chosen_person as string | null) ?? undefined };
}

export async function dbBookings(businessId: string, from: Date, to: Date): Promise<Booking[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_bookings", { p_business: businessId, p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw new Error("Only the business's team sees its bookings.");
  return ((data ?? []) as Row[]).map(bookingFrom);
}

export async function dbBookingSetup(businessId: string): Promise<BookingSetup> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_booking_setup", { p_business: businessId });
  if (error || !data) throw new Error("Only the business's team sees its booking setup.");
  const r = data as Row;
  return {
    setUp: r.set_up === true,
    enabled: r.enabled === true,
    capacity: Number(r.capacity),
    noticeMinutes: Number(r.notice_minutes),
    aheadDays: Number(r.ahead_days),
    deposit: r.deposit
      ? {
          mode: ((r.deposit as Row).mode as DepositSettings["mode"]) ?? "off",
          percent: (r.deposit as Row).percent == null ? undefined : Number((r.deposit as Row).percent),
          fixedKobo: (r.deposit as Row).fixed_kobo == null ? undefined : Number((r.deposit as Row).fixed_kobo),
          counts: (r.deposit as Row).counts !== false,
          eventPercent: (r.deposit as Row).event_percent == null ? undefined : Number((r.deposit as Row).event_percent),
        }
      : undefined,
    serviceDeposits: Object.fromEntries(
      Object.entries((r.service_deposits as Record<string, { mode: ServiceDepositMode; kobo: number | null }>) ?? {}).map(([id, d]) => [id, { mode: d.mode, kobo: d.kobo ?? undefined }]),
    ),
    blocks: ((r.blocks as Row[]) ?? []).map((k) => ({
      id: String(k.id),
      startsAt: String(k.starts_at),
      endsAt: String(k.ends_at),
      note: (k.note as string | null) ?? undefined,
    })),
  };
}

export async function dbSaveBookingSettings(
  businessId: string,
  s: { enabled: boolean; capacity: number; noticeMinutes: number; aheadDays: number; minutes: Record<string, number | null> },
): Promise<void> {
  const sb = await createClient();
  const { error } = await sb.rpc("save_booking_settings", {
    p_business: businessId,
    p_enabled: s.enabled,
    p_capacity: s.capacity,
    p_notice: s.noticeMinutes,
    p_ahead: s.aheadDays,
    p_minutes: Object.fromEntries(Object.entries(s.minutes).map(([k, v]) => [k, v === null ? "" : String(v)])),
  });
  if (error) throw new Error("Couldn't save your booking settings. Try again.");
}

async function call(fn: string, args: Record<string, unknown>): Promise<Row> {
  const sb = await createClient();
  const { data, error } = await sb.rpc(fn, args);
  if (error) return { kind: error.code === "42501" ? "no_access" : error.code === "P0002" ? "not_found" : "error" };
  return (data ?? {}) as Row;
}

/** A paid pay link the owner can use as this booking's deposit (deposit_link_options()). */
export interface DepositLinkOption {
  id: string;
  kobo: number;
  note: string;
  paidAt: string;
}

/** deposit_link_options(): this customer's paid, plain pay links not used anywhere else. Owners only. */
export async function dbDepositLinkOptions(businessId: string, bookingId: string): Promise<DepositLinkOption[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("deposit_link_options", { p_business: businessId, p_booking: bookingId });
  if (error || !Array.isArray(data)) return [];
  return (data as Row[]).map((r) => ({ id: String(r.id), kobo: Number(r.kobo), note: String(r.note ?? ""), paidAt: String(r.paid_at) }));
}

/** use_link_as_deposit(): 'saved', or 'not_found', 'has_deposit', 'not_allowed'. */
export async function dbPayLinkDeposit(businessId: string, bookingId: string, linkId: string): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("use_link_as_deposit", { p_business: businessId, p_booking: bookingId, p_link: linkId });
  return error || !data ? "error" : String(data);
}

/** record_booking_deposit(): a deposit the owner took themself; 0 clears it. */
export async function dbRecordBookingDeposit(businessId: string, bookingId: string, kobo: number, method: "cash" | "transfer" | "card", paidAt?: string): Promise<string> {
  const sb = await createClient();
  // The day they paid, when it wasn't today (20261226140000_deposit_paid_on.sql); left out otherwise.
  const { data, error } = await sb.rpc("record_booking_deposit", { p_business: businessId, p_booking: bookingId, p_kobo: kobo, p_method: method, ...(paidAt ? { p_paid_at: paidAt } : {}) });
  return error || !data ? "error" : String(data);
}

/** add_booking_payment(): 'saved', or 'not_found', 'cancelled', 'no_plan', 'settled', 'bad_method', 'bad_date', 'bad_amount'. */
export async function dbAddBookingPayment(businessId: string, bookingId: string, kobo: number, method: "cash" | "transfer" | "card", paidAt?: string): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("add_booking_payment", { p_business: businessId, p_booking: bookingId, p_kobo: kobo, p_method: method, p_paid_at: paidAt ?? null });
  return error || !data ? "error" : String(data);
}

/** remove_booking_payment(): 'removed', or 'not_found', 'paid_online', 'settled'. */
export async function dbRemoveBookingPayment(businessId: string, paymentId: string): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("remove_booking_payment", { p_business: businessId, p_payment: paymentId });
  return error || !data ? "error" : String(data);
}

/** pay_booking_part(): the payment link for the next part (or everything left). Server only, by the pass. */
export async function dbPayBookingPart(token: string, all: boolean, mode: "test" | "live" | null): Promise<{ kind: string; token?: string }> {
  if (!/^[0-9a-f]{24}$/.test(token)) return { kind: "not_found" };
  const { data, error } = await adminClient().rpc("pay_booking_part", { p_token: token, p_all: all, p_mode: mode ?? "" });
  return error || !data ? { kind: "error" } : (data as { kind: string; token?: string });
}

export const dbAddBooking = (businessId: string, b: { serviceId: string | null; startsAt: string; firstName: string; phone: string | null; force: boolean; claimId?: string; choice?: BookingChoice; other?: { name: string; priceKobo: number } }) =>
  call("add_booking", {
    p_business: businessId,
    p_service: b.serviceId,
    p_start: b.startsAt,
    p_first_name: b.firstName,
    p_phone: b.phone,
    p_force: b.force,
    p_claim: b.claimId ?? null,
    // Only sent with a choice, so the call still works before 20261226100000_exact_prices.sql.
    ...(b.choice ? { p_choice: b.choice } : {}),
    // "Something else" (20261231200000_add_booking_today.sql): its own name and price, no service.
    ...(b.other ? { p_other: { name: b.other.name, price_kobo: b.other.priceKobo } } : {}),
  });

export const dbMoveBooking = (businessId: string, id: string, startsAt: string, force: boolean) =>
  call("move_booking", { p_business: businessId, p_booking: id, p_start: startsAt, p_force: force });

export const dbCancelBooking = (businessId: string, id: string) => call("cancel_booking", { p_business: businessId, p_booking: id });

export const dbMarkBooking = (businessId: string, id: string, status: "arrived" | "no_show" | "booked") =>
  call("mark_booking", { p_business: businessId, p_booking: id, p_status: status });

export const dbBlockTime = (businessId: string, startsAt: string, endsAt: string, note: string) =>
  call("block_time", { p_business: businessId, p_start: startsAt, p_end: endsAt, p_note: note });

export const dbRemoveBlock = (businessId: string, id: string) => call("remove_block", { p_business: businessId, p_block: id });

export interface BookingLeadRow {
  lead_id: string;
  first_name: string;
  phone: string;
  phone_confirmed: boolean;
  marketing_opt_in: boolean;
  first_seen_at: string;
  claims_count: number;
  sources: string[] | null;
  bookings: number;
  came: number;
  last_at: string;
  next: { starts_at: string; service: string; code: string; claim_id: string | null } | null;
}

/** Everyone who booked, one per person (owner only, in SQL). */
export async function dbBookingLeads(businessId: string): Promise<BookingLeadRow[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_booking_leads", { p_business: businessId });
  if (error) return [];
  return (data ?? []) as BookingLeadRow[];
}

export interface TikkaInfo {
  businessId: string;
  firstName: string;
  expiresAt: string;
  redeemed: boolean;
  reward: string;
  booking: { viewToken: string; startsAt: string; service: string } | null;
}

/** A Tikka and its booking, by the card's link (server only). */
export async function dbTikkaInfo(token: string): Promise<TikkaInfo | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const { data, error } = await adminClient().rpc("tikka_booking_info", { p_view_token: token });
  if (error || !data) return null;
  const r = data as Row;
  const b = r.booking as Row | null;
  return {
    businessId: String(r.business_id),
    firstName: String(r.first_name),
    expiresAt: String(r.expires_at),
    redeemed: r.redeemed === true,
    reward: String(r.reward ?? ""),
    booking: b ? { viewToken: String(b.view_token), startsAt: String(b.starts_at), service: String(b.service) } : null,
  };
}

/** book_for_claim_v2(): the claimer books a time to use their Tikka, with the choice (server only). */
export async function dbBookForClaim(token: string, serviceId: string, startsAt: string, picks?: { choice?: Record<string, unknown>; answers?: string; personId?: string }): Promise<BookResult> {
  const { data, error } = await adminClient().rpc(picks?.personId ? "book_for_claim_with" : "book_for_claim_v2", {
    ...(picks?.personId ? { p_person: picks.personId } : {}),
    p_view_token: token,
    p_service: serviceId,
    p_start: startsAt,
    p_choice: picks?.choice ?? {},
    p_answers: picks?.answers ?? null,
  });
  if (error) return { kind: error.code === "P0002" ? "not_found" : "error" };
  return data as BookResult;
}

/** A BK- code at the counter (team only, never the number). */
export async function dbCheckBookingCode(businessId: string, code: string): Promise<Row> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("check_booking_code", { p_business: businessId, p_code: code });
  if (error) return { kind: "no_access" };
  return (data ?? { kind: "unknown" }) as Row;
}

/* ------------------------------------------------- deposits (REVENUE_PLAN 5.4) */

/** Each service's deposit (kobo) for the booking sheet and the business page. Public; amounts only. */
export async function dbBookingDeposits(businessId: string, mode: "test" | "live" | null): Promise<{ counts: boolean; services: Record<string, number> }> {
  if (!mode) return { counts: true, services: {} };
  const sb = await createClient();
  const { data, error } = await sb.rpc("booking_deposits", { p_business: businessId, p_mode: mode });
  if (error || !data) return { counts: true, services: {} };
  const r = data as { counts: boolean; services: Record<string, number> };
  return { counts: r.counts !== false, services: Object.fromEntries(Object.entries(r.services ?? {}).map(([k, v]) => [k, Number(v)])) };
}

export interface DepositCheckout {
  id: string;
  status: string;
  depositKobo: number;
  /** The customer's fee on top (0 for a booking made before it was switched on), and what they pay. */
  customerFeeKobo: number;
  totalKobo: number;
  tikkaKobo: number;
  /** Who pays Paystack's fee (see PayCheckout.bearer). */
  bearer: "account" | "subaccount";
  subaccount: string | null;
  mode: "test" | "live" | null;
  email: string | null;
  holdLive: boolean;
  businessName: string;
  /** The business may take payments right now (private.payments_problem()). */
  paymentsOk: boolean;
}

export async function dbDepositCheckout(token: string): Promise<DepositCheckout | null> {
  if (!/^[0-9a-f]{24}$/.test(token)) return null;
  const { data, error } = await adminClient().rpc("booking_checkout", { p_token: token });
  if (error || !data) return null;
  const r = data as Row;
  return {
    id: String(r.id),
    status: String(r.status),
    depositKobo: Number(r.deposit_kobo ?? 0),
    customerFeeKobo: Number(r.customer_fee_kobo ?? 0),
    totalKobo: Number(r.total_kobo ?? r.deposit_kobo ?? 0),
    tikkaKobo: Number(r.tikka_kobo ?? 0),
    bearer: r.bearer === "account" || (r.bearer == null && Number(r.customer_fee_kobo ?? 0) > 0) ? "account" : "subaccount",
    subaccount: (r.subaccount as string | null) ?? null,
    mode: (r.mode as "test" | "live" | null) ?? null,
    email: (r.email as string | null) ?? null,
    holdLive: r.hold_live === true,
    businessName: String(r.business_name),
    paymentsOk: r.payments_ok !== false,
  };
}

export async function dbRehold(token: string): Promise<string> {
  const { data, error } = await adminClient().rpc("rehold_booking", { p_token: token });
  if (error) return "error";
  return String((data as Row)?.kind ?? "error");
}

export async function dbCompleteDeposit(reference: string, amountKobo: number, feeKobo: number, email: string | null): Promise<{ kind: string; id?: string }> {
  const { data, error } = await adminClient().rpc("complete_booking_deposit", { p_reference: reference, p_amount_kobo: amountKobo, p_fee_kobo: feeKobo, p_email: email });
  if (error) return { kind: "error" };
  return data as { kind: string; id?: string };
}

export async function dbSaveDepositSettings(
  businessId: string,
  s: { mode: DepositSettings["mode"]; percent: number | null; fixedKobo: number | null; counts: boolean; services: Record<string, { mode: ServiceDepositMode | null; kobo?: number | null }> },
): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_deposit_settings", {
    p_business: businessId,
    p_mode: s.mode,
    p_percent: s.percent,
    p_fixed_kobo: s.fixedKobo,
    p_counts: s.counts,
    p_services: s.services,
  });
  if (error) return "error";
  return String((data as Row)?.kind ?? "error");
}

/** The wedding deposit (set_event_deposit(), owner only): 20 to 100. */
export async function dbSetEventDeposit(businessId: string, percent: number): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_event_deposit", { p_business: businessId, p_percent: percent });
  if (error) return "error";
  return String((data as Row)?.kind ?? "error");
}

export interface DepositPaid {
  id: string;
  firstName: string;
  service: string;
  startsAt: string;
  status: string;
  paidKobo: number;
  feeKobo: number;
  tikkaKobo: number;
  /** What came out of the business's own money (0 when the customer paid the fee). */
  ownerFeeKobo: number;
  paidAt: string;
  mode: "test" | "live";
}

/** Deposits paid, for the Money screen (owner only). */
export async function dbDeposits(businessId: string): Promise<DepositPaid[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_deposits", { p_business: businessId, p_limit: 200 });
  if (error) return [];
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r.id),
    firstName: String(r.first_name),
    service: String(r.service),
    startsAt: String(r.starts_at),
    status: String(r.status),
    paidKobo: Number(r.paid_kobo ?? 0),
    feeKobo: Number(r.fee_kobo ?? 0),
    tikkaKobo: Number(r.tikka_kobo ?? 0),
    ownerFeeKobo: r.owner_fee_kobo == null ? Number(r.fee_kobo ?? 0) + Number(r.tikka_kobo ?? 0) : Number(r.owner_fee_kobo),
    paidAt: String(r.paid_at),
    mode: (r.mode as "test" | "live") ?? "live",
  }));
}

/** set_booking_price(): the agreed price of a booking the owner adds. */
export async function dbSetBookingPrice(businessId: string, bookingId: string, kobo: number): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_booking_price", { p_business: businessId, p_booking: bookingId, p_kobo: kobo });
  return error || !data ? "error" : String(data);
}

/** set_booking_people(): a group at an agreed price each ("4 people × ₦20,000"). */
export async function dbSetBookingPeople(businessId: string, bookingId: string, people: number, eachKobo: number): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_booking_people", { p_business: businessId, p_booking: bookingId, p_people: people, p_each_kobo: eachKobo });
  return error || !data ? "error" : String(data);
}

/** add_booking_travel(): the travel agreed on WhatsApp for a far trip, added to its bill. */
export async function dbAddBookingTravel(businessId: string, bookingId: string, kobo: number): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("add_booking_travel", { p_business: businessId, p_booking: bookingId, p_kobo: kobo });
  return error || !data ? "error" : String(data);
}

/** add_to_booking(): something extra on the day, before it's marked paid. */
export async function dbAddToBooking(businessId: string, bookingId: string, item: string, kobo: number): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("add_to_booking", { p_business: businessId, p_booking: bookingId, p_item: item, p_kobo: kobo });
  return error || !data ? "error" : String(data);
}

/**
 * close_visit(): an old visit they came to, closed without counting old money as today's: a payment link
 * already paid for it, what they paid on top (on the day it was paid), what they still owe. Owners only.
 * 'closed', or 'not_found', 'not_came', 'settled', 'bad_amount', 'bad_method', 'bad_date', 'link_not_allowed'.
 */
export async function dbCloseVisit(businessId: string, bookingId: string, input: { linkId?: string; moreKobo: number; method?: "cash" | "transfer" | "card"; paidAt?: string; owedKobo: number }): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("close_visit", {
    p_business: businessId,
    p_booking: bookingId,
    p_link: input.linkId ?? null,
    p_more_kobo: input.moreKobo,
    p_method: input.method ?? null,
    p_paid_at: input.paidAt ?? null,
    p_owed_kobo: input.owedKobo,
  });
  return error || !data ? "error" : String(data);
}
