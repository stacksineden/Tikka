// Quotes paid in parts (docs/INSTALMENTS.md, 23 Dec 2026): a deposit now, then up to 4 payments with
// their dates before the day. Pure rules shared by the quote form, the bride's quote and pass, the
// owner's bookings, Things to do and the demo; the database mirrors them in private.clean_parts(),
// plan_next() and plan_due() (supabase/migrations/20261231770000_quote_parts.sql).
//
// What's paid fills the steps in order, however it came in: a short payment leaves the rest of its
// step due, a big one starts on the next. Amounts are kobo, dates are WAT days (YYYY-MM-DD).

import { dayLabel, watParts } from "./bookings";
import { naira } from "./format";

export interface QuotePart {
  kobo: number;
  due: string;
}

/** On a booking: what holds the date, then the parts. */
export interface PayPlan {
  hold: number;
  parts: QuotePart[];
}

/** A payment on a booking after the first (booking_payments). */
export interface LaterPayment {
  id: string;
  at: string;
  kobo: number;
  method: "cash" | "transfer" | "card" | "pay_link";
}

export const PART_LIMITS = { max: 4, minKobo: 100_000 } as const;

const DAY = 86_400_000;
const noon = (day: string) => new Date(`${day}T12:00:00Z`).getTime();
const addDays = (day: string, n: number) => new Date(noon(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((noon(to) - noon(from)) / DAY);

/** "Sat 31 Jan" for a WAT day. */
export const dueLabel = (due: string) => dayLabel(`${due}T12:00:00+01:00`);

/** Parts can be offered: something is left after a deposit, and there's a day between now and then. */
export function canSplit(totalKobo: number, depositKobo: number, day: string, today: string): boolean {
  return depositKobo > 0 && totalKobo - depositKobo >= PART_LIMITS.minKobo && !!day && daysBetween(today, day) >= 2;
}

/** Why parts can't be picked yet, in the owner's words; null when they can. */
export function splitNeeds(totalKobo: number, depositKobo: number, day: string, today: string): string | null {
  if (!day) return "For instalments, pick the day first (under When?).";
  if (totalKobo <= 0) return "For instalments, add your prices first.";
  if (daysBetween(today, day) < 2) return "The day is too close for instalments.";
  if (depositKobo <= 0) return "For instalments, add a deposit first: it's the first payment.";
  return totalKobo - depositKobo < PART_LIMITS.minKobo ? "What's left after the deposit is too small to split." : null;
}

/** The most parts that fit: at least ₦1,000 and a day each, never more than 4. */
export function maxParts(totalKobo: number, depositKobo: number, day: string, today: string): number {
  if (!canSplit(totalKobo, depositKobo, day, today)) return 0;
  return Math.min(PART_LIMITS.max, Math.floor((totalKobo - depositKobo) / PART_LIMITS.minKobo), daysBetween(today, lastDue(day, today)));
}

/** The last payment: a week before the day, or the day before when it's soon. */
function lastDue(day: string, today: string): string {
  return addDays(day, daysBetween(today, day) >= 14 ? -7 : -1);
}

/** Two payments when the day is 45 days away or more, else one. */
export const suggestedCount = (day: string, today: string) => (daysBetween(today, day) >= 45 ? 2 : 1);

/** Even amounts to the next ₦500 with the last taking what's left, spread evenly up to a week before the day. */
export function suggestParts(totalKobo: number, depositKobo: number, day: string, today: string, count = suggestedCount(day, today)): QuotePart[] {
  const n = Math.min(count, maxParts(totalKobo, depositKobo, day, today));
  if (n < 1) return [];
  const rest = totalKobo - depositKobo;
  const last = lastDue(day, today);
  const span = daysBetween(today, last);
  let each = Math.ceil(rest / n / 50_000) * 50_000;
  // Rounding up must leave a real last payment.
  if (rest - each * (n - 1) < PART_LIMITS.minKobo) each = Math.floor(rest / n / 100) * 100;
  return Array.from({ length: n }, (_, i) => ({
    kobo: i === n - 1 ? rest - each * (n - 1) : each,
    due: i === n - 1 ? last : addDays(today, Math.round((span * (i + 1)) / n)),
  }));
}

/** What's wrong with the parts, in the owner's words; null when they're fine. Mirrors private.clean_parts(). */
export function partsProblem(parts: QuotePart[], totalKobo: number, depositKobo: number, day: string, today: string): string | null {
  if (!parts.length) return null;
  if (depositKobo <= 0) return "Add a deposit first: it's the first payment.";
  if (parts.length > PART_LIMITS.max) return "Use up to 4 payments after the deposit.";
  let before = today;
  for (const p of parts) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.due) || Number.isNaN(noon(p.due))) return "Pick a date for each payment.";
    if (!Number.isFinite(p.kobo) || p.kobo < PART_LIMITS.minKobo) return "Each payment is at least ₦1,000.";
    if (p.due <= before) return p.due <= today ? "Pick payment dates after today." : "Put the payment dates in order, each after the one before.";
    if (p.due > day) return "Every payment is due by the day itself.";
    before = p.due;
  }
  const off = totalKobo - depositKobo - parts.reduce((n, p) => n + p.kobo, 0);
  if (off > 0) return `The payments are ${naira(off / 100)} short of the total.`;
  if (off < 0) return `The payments are ${naira(-off / 100)} more than the total.`;
  return null;
}

/** "Deposit", "2nd payment", "Last payment": step 0 is the deposit. */
export function stepName(i: number, parts: number): string {
  if (i === 0) return "Deposit";
  if (i === parts) return "Last payment";
  return `${i + 1}${i === 1 ? "nd" : i === 2 ? "rd" : "th"} payment`;
}

export interface PlanStep {
  name: string;
  kobo: number;
  leftKobo: number;
  /** None for the deposit (now) and extras (on the day). */
  due?: string;
  state: "paid" | "late" | "today" | "next" | "later" | "on_day";
}

/** The plan as it stands: each step, what's left of it and whether it's late. Extras come last, paid on the day. */
export function planSteps(b: { priceKobo?: number | null; depositPaidKobo?: number | null; plan?: PayPlan | null }, today: string): PlanStep[] {
  if (!b.plan) return [];
  const price = b.priceKobo ?? 0;
  const paid = b.depositPaidKobo ?? 0;
  const all = [{ kobo: b.plan.hold, due: undefined as string | undefined }, ...b.plan.parts];
  const out: PlanStep[] = [];
  let cum = 0;
  let nextGiven = false;
  all.forEach((s, i) => {
    const from = Math.min(cum, price);
    cum += s.kobo;
    const to = Math.min(cum, price);
    if (to <= from) return; // The price came down: this step isn't needed any more.
    const left = Math.max(0, to - Math.max(paid, from));
    let state: PlanStep["state"] = "later";
    if (left === 0) state = "paid";
    else if (!s.due || s.due === today) state = "today";
    else if (s.due < today) state = "late";
    else if (!nextGiven) state = "next";
    if (left > 0) nextGiven = true;
    out.push({ name: stepName(i, b.plan!.parts.length), kobo: to - from, leftKobo: left, due: s.due, state });
  });
  if (price > cum) {
    const left = Math.max(0, price - Math.max(paid, cum));
    out.push({ name: "Extras", kobo: price - cum, leftKobo: left, state: left === 0 ? "paid" : "on_day" });
  }
  return out;
}

/** The first step with money left, leaving out extras. */
export function nextStep(steps: PlanStep[]): PlanStep | null {
  return steps.find((s) => s.leftKobo > 0 && s.state !== "on_day") ?? null;
}

/** One line for the owner's booking card: "₦150,000 due Sat 31 Jan", "₦150,000 was due Sat 31 Jan". */
export function planLine(steps: PlanStep[]): string | null {
  const s = nextStep(steps);
  if (!s) return null;
  const n = naira(s.leftKobo / 100);
  if (!s.due) return `${n} deposit not paid yet`;
  if (s.state === "late") return `${n} was due ${dueLabel(s.due)}`;
  return s.state === "today" ? `${n} is due today` : `${n} due ${dueLabel(s.due)}`;
}

/** The owner's reminder, from their own WhatsApp: their voice, one ask, the pass (where it's paid) last. */
export function partText(v: { name: string; business: string; service: string; startsAt: string; step: PlanStep; passUrl?: string }): string {
  const first = v.name.trim().split(/\s+/)[0] || "there";
  const what = /^[A-Z][a-z]/.test(v.service) ? v.service.charAt(0).toLowerCase() + v.service.slice(1) : v.service;
  const n = naira(v.step.leftKobo / 100);
  const when = !v.step.due
    ? `The ${n} deposit for your ${what} on ${dayLabel(v.startsAt)} hasn't come in yet.`
    : v.step.state === "late"
      ? `The ${n} for your ${what} on ${dayLabel(v.startsAt)} was due on ${dueLabel(v.step.due)}.`
      : `Your next ${n} for your ${what} on ${dayLabel(v.startsAt)} is due ${v.step.state === "today" ? "today" : `on ${dueLabel(v.step.due)}`}.`;
  const late = !v.step.due || v.step.state === "late";
  return `Hi ${first}, it's ${v.business}. ${when}${late ? " Can you send it today?" : ""}${v.passUrl ? ` You can pay it here: ${v.passUrl}` : ""}`;
}

/**
 * A booking's money before the visit as dated payments: the deposit, then each later payment. The
 * booking's own depositPaidKobo is the total of them all.
 */
export function paymentsOf<M extends string>(b: { depositPaidKobo?: number | null; depositPaidAt?: string | null; depositMethod?: M | null; createdAt: string; laterPayments?: LaterPayment[] | null }): { at: string; kobo: number; method?: M | LaterPayment["method"]; part: boolean }[] {
  const later = b.laterPayments ?? [];
  const first = (b.depositPaidKobo ?? 0) - later.reduce((n, p) => n + p.kobo, 0);
  return [
    ...(first > 0 ? [{ at: b.depositPaidAt ?? b.createdAt, kobo: first, method: b.depositMethod ?? undefined, part: false }] : []),
    ...later.map((p) => ({ at: p.at, kobo: p.kobo, method: p.method, part: true })),
  ];
}

export const todayWat = (now: Date) => watParts(now).day;

/** The database's plan and later payments, tidied. */
export function planFrom(v: unknown): PayPlan | undefined {
  const p = v as { hold?: number; parts?: { kobo: number; due: string }[] } | null;
  if (!p || !Array.isArray(p.parts) || !p.parts.length) return undefined;
  return { hold: Number(p.hold ?? 0), parts: p.parts.map((x) => ({ kobo: Number(x.kobo), due: String(x.due) })) };
}
export function laterFrom(v: unknown): LaterPayment[] | undefined {
  if (!Array.isArray(v) || !v.length) return undefined;
  return (v as Record<string, unknown>[]).map((p) => ({ id: String(p.id), at: String(p.at), kobo: Number(p.kobo), method: p.method as LaterPayment["method"] }));
}
