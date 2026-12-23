// The admin day log (28 Nov 2026): one business's day, read from admin_day_log(). Pure: the events
// in plain words and the day's totals, so the page and the tests agree.

import { naira } from "./format";
import { TAKEN_LABEL, type TakenHow } from "./bill";

export interface DayEvent {
  at: string;
  kind:
    | "booking_made"
    | "booking_arrived"
    | "booking_no_show"
    | "booking_moved"
    | "booking_cancelled"
    | "deposit"
    | "sale_made"
    | "booking_settled"
    | "payment"
    | "link_made"
    | "link_paid"
    | "link_cancelled";
  name?: string | null;
  phone?: string | null;
  what?: string | null;
  when?: string | null;
  source?: string | null;
  kobo?: number | null;
  method?: string | null;
  mode?: string | null;
  /** A sale or payment that belongs to a pay link used as a booking's deposit (counted on the booking). */
  linked_deposit?: boolean;
  /** A later payment on a booking paid in parts, not its deposit. */
  part?: boolean;
}

export interface DayAppointment {
  id: string;
  starts_at: string;
  name: string;
  phone?: string | null;
  service: string;
  detail?: string | null;
  status: string;
  source: string;
  price_kobo: number | null;
  deposit_kobo: number | null;
  deposit_method: string | null;
  paid_in_full: boolean;
  sale_total_kobo: number | null;
  sale_paid_kobo: number;
}

export interface DayLog {
  business: { id: string; name: string; slug: string } | null;
  appointments: DayAppointment[];
  events: DayEvent[];
  owed: { name: string; what: string; at: string; owed_kobo: number }[];
}

const n = (kobo?: number | null) => naira((kobo ?? 0) / 100);
const who = (e: DayEvent) => `${e.name || "Someone"}${e.phone ? ` (…${e.phone})` : ""}`;
const how = (m?: string | null) => (m && m in TAKEN_LABEL ? TAKEN_LABEL[m as TakenHow].toLowerCase() : m === "online" || !m ? "online" : m);
const SOURCE: Record<string, string> = { owner: "added by the owner", page: "booked on their page", tikka: "booked with a Tikka" };

/** One line per event, in owners' words. */
export function eventText(e: DayEvent): string {
  const what = e.what ? ` · ${e.what}` : "";
  switch (e.kind) {
    case "booking_made":
      return `Booking made: ${who(e)}${what}${e.source ? `, ${SOURCE[e.source] ?? e.source}` : ""}${e.kobo ? ` · ${n(e.kobo)}` : ""}`;
    case "booking_arrived":
      return `${who(e)} marked as arrived${what}`;
    case "booking_no_show":
      return `${who(e)} marked as didn't come${what}`;
    case "booking_moved":
      return `${who(e)}'s booking moved${what}`;
    case "booking_cancelled":
      return `${who(e)}'s booking cancelled${what}`;
    case "deposit":
      return `${who(e)} paid ${e.part ? `${n(e.kobo)} towards their booking` : `a ${n(e.kobo)} deposit`} by ${how(e.method)}${what}`;
    case "sale_made":
      return e.linked_deposit ? `Payment link recorded as a deposit (not a separate sale): ${who(e)} · ${n(e.kobo)}` : `New sale: ${who(e)}${what} · ${n(e.kobo)}`;
    case "booking_settled":
      return `${who(e)} marked paid at the visit${what} · ${n(e.kobo)} to collect`;
    case "payment":
      return e.linked_deposit ? `${who(e)} paid ${n(e.kobo)} by payment link (counted on their booking)` : `${who(e)} paid ${n(e.kobo)} by ${how(e.method)}${what}`;
    case "link_made":
      return `Payment link made: ${n(e.kobo)} to ${who(e)}${what}${e.mode === "test" ? " (test mode)" : ""}`;
    case "link_paid":
      return `Payment link paid: ${n(e.kobo)} by ${who(e)}${e.mode === "test" ? " (test mode)" : ""}`;
    case "link_cancelled":
      return `Payment link cancelled: ${n(e.kobo)} to ${who(e)}`;
  }
}

/** Money events get a ₦ badge; the rest are plain. */
export const moneyIn = (e: DayEvent) => (e.kind === "deposit" || (e.kind === "payment" && !e.linked_deposit) ? (e.kobo ?? 0) : 0);

/** What came in that day, by how: payments on sales and booking deposits (a deposit pay link once). */
export function dayTotals(log: Pick<DayLog, "events" | "owed">): { inKobo: number; by: Partial<Record<TakenHow, number>>; owedKobo: number } {
  const by: Partial<Record<TakenHow, number>> = {};
  for (const e of log.events) {
    const k = moneyIn(e);
    if (!k) continue;
    const m = (e.kind === "deposit" ? e.method ?? "online" : e.method ?? "cash") as TakenHow;
    const key: TakenHow = m in TAKEN_LABEL ? m : "online";
    by[key] = (by[key] ?? 0) + k;
  }
  return { inKobo: Object.values(by).reduce((s, k) => s + (k ?? 0), 0), by, owedKobo: log.owed.reduce((s, o) => s + o.owed_kobo, 0) };
}

/** An appointment's money in one line: from its sale once marked paid, else its price and deposit. */
export function appointmentLine(a: DayAppointment): string {
  const deposit = a.deposit_kobo ?? 0;
  if (a.sale_total_kobo != null) {
    const total = a.sale_total_kobo + deposit;
    const paid = a.sale_paid_kobo + deposit;
    const left = a.sale_total_kobo - a.sale_paid_kobo;
    return left > 0 ? `${n(total)} · ${n(paid)} paid · ${n(left)} left` : `Paid in full · ${n(paid)}`;
  }
  if (!a.price_kobo) return deposit ? `${n(deposit)} deposit · no price` : "No price";
  const left = Math.max(0, a.price_kobo - deposit);
  return left > 0 ? `${n(a.price_kobo)} · ${n(deposit)} paid · ${n(left)} left` : `Paid in full · ${n(deposit)}`;
}
