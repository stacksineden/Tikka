// NEW DIRECTION, stage 2 (docs/OWNER_JOURNEYS.md journeys 4–6): what came in, what was spent and
// what's still owed. Pure, so Today, Money and the tests agree. Amounts are kobo.
//
// Where each number comes from (shown to the owner):
// - "auto": deposits and pay links paid online through Tikka.
// - "recorded": cash, transfers and card, when the owner taps Paid or New sale.
// - "added" / "regular": what the owner spent, once or every week or month.

import { watInstant, watParts } from "./bookings";
import { phoneKey } from "./phone";
import { paymentsOf, type LaterPayment } from "./quote-parts";

export type PayMethod = "cash" | "transfer" | "card" | "pay_link";
export const METHOD_LABEL: Record<PayMethod, string> = { cash: "Cash", transfer: "Transfer", card: "Card", pay_link: "Payment link" };

export interface Sale {
  id: string;
  /** When it was sold (ISO). */
  at: string;
  name: string;
  item: string;
  /** What it cost (after any deposit already paid through Tikka). */
  totalKobo: number;
  /** Payments towards it, oldest first. Less than the total means they still owe the rest. */
  payments: { at: string; kobo: number; method: PayMethod }[];
  /** The booking it settles, if any. */
  bookingId?: string;
  phone?: string;
  /** Asked for on the day ("Wash and beads"), already in the total. */
  added?: { label: string; kobo: number };
  /** The sale that bought a prepaid package (lib/packages.ts): the money for its visits, not a visit. */
  packageId?: string;
  /** A visit used from that package: nothing to collect, or only the extras. */
  packageUse?: string;
  /** Pay for a job on another business's team (lib/circle.ts): money in, never a customer or a visit. */
  teamJob?: boolean;
  /** A paid payment link made for a Tikka: that Tikka (its payment and the Tikka are one visit). */
  claimId?: string;
}

export const EXPENSE_KINDS = ["Products", "Rent", "Transport", "Helper", "Data", "Light / fuel", "Other"] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

export interface Expense {
  id: string;
  at: string;
  kind: ExpenseKind;
  kobo: number;
  /** Team pay: whose pay it was (lib/team-pay.ts). */
  payTo?: string;
}

/** A cost the owner adds once and Tikka counts: every week (on the weekday it started) or every month (on its day). */
export interface RegularCost {
  id: string;
  kind: ExpenseKind;
  kobo: number;
  every: "week" | "month";
  /** The first time it's counted (ISO). */
  from: string;
  /** When the owner stopped it (ISO): the days before that day still count. */
  until?: string;
}

export interface Ledger {
  sales: Sale[];
  expenses: Expense[];
  regular: RegularCost[];
}

export const paidOf = (s: Sale) => s.payments.reduce((n, p) => n + p.kobo, 0);
export const owedOf = (s: Sale) => Math.max(0, s.totalKobo - paidOf(s));

/** Monday 00:00 WAT of the week `now` is in. */
export function weekStart(now: Date): Date {
  const { day } = watParts(now);
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  const back = (weekday + 6) % 7;
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - back);
  return new Date(watInstant(d.toISOString().slice(0, 10), 0));
}

/** The days a regular cost falls on between two instants. */
export function regularDates(r: RegularCost, from: Date, to: Date): Date[] {
  const out: Date[] = [];
  const start = new Date(r.from);
  const first = watParts(start).day;
  const cursor = new Date(`${first}T12:00:00Z`);
  const stop = r.until ? new Date(watInstant(watParts(r.until).day, 0)) : null;
  for (let i = 0; i < 400; i++) {
    const at = new Date(watInstant(cursor.toISOString().slice(0, 10), 0));
    if (at >= to || (stop && at >= stop)) break;
    if (at >= from) out.push(at);
    if (r.every === "week") cursor.setUTCDate(cursor.getUTCDate() + 7);
    else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return out;
}

export interface MoneyLine {
  label: string;
  kobo: number;
  source: "auto" | "recorded" | "added" | "regular";
  note?: string;
}

export interface MoneySummary {
  inKobo: number;
  spentKobo: number;
  keptKobo: number;
  came: MoneyLine[];
  spent: MoneyLine[];
  best?: { service: string; kobo: number };
  busiestDay?: string;
  topCustomer?: { name: string; kobo: number };
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface DepositIn {
  at: string;
  kobo: number;
  name: string;
  item: string;
  /** Unset or "pay_link": paid online. Cash, transfer or card: the owner took it themself. */
  method?: "cash" | "transfer" | "card" | "pay_link";
  /** A later payment on a booking paid in parts, not its deposit. */
  part?: boolean;
}

/** Bookings' deposits (and later payments, when paid in parts) as money in, on the day they were paid. */
export function depositsOf(bookings: { depositPaidKobo?: number; depositPaidAt?: string; depositMethod?: DepositIn["method"]; laterPayments?: LaterPayment[]; createdAt: string; firstName: string; service: string }[]): DepositIn[] {
  return bookings.flatMap((b) => paymentsOf(b).map((p) => ({ at: p.at, kobo: p.kobo, name: b.firstName, item: b.service, method: p.method, ...(p.part ? { part: true } : {}) })));
}

/**
 * The money between two instants. `deposits` are bookings' deposits: online through Tikka, a Tikka's
 * pay link, or taken by the owner (counted with cash or transfers).
 * Sale payments count on the day they were paid; regular costs on each day they fall on.
 */
export function moneyBetween(ledger: Ledger, deposits: DepositIn[], from: Date, to: Date): MoneySummary {
  const inside = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= from.getTime() && t < to.getTime();
  };
  const byMethod: Record<PayMethod, number> = { cash: 0, transfer: 0, card: 0, pay_link: 0 };
  const perService = new Map<string, number>();
  const perCustomer = new Map<string, number>();
  const perDay = new Map<number, number>();
  const add = (m: Map<string, number> | Map<number, number>, k: string | number, v: number) => (m as Map<typeof k, number>).set(k, ((m as Map<typeof k, number>).get(k) ?? 0) + v);

  for (const s of ledger.sales) {
    for (const p of s.payments) {
      if (!inside(p.at)) continue;
      byMethod[p.method] += p.kobo;
      add(perService, s.item, p.kobo);
      add(perCustomer, s.name, p.kobo);
      add(perDay, new Date(new Date(p.at).getTime() + 3_600_000).getUTCDay(), p.kobo);
    }
  }
  let depositKobo = 0;
  for (const d of deposits) {
    if (!inside(d.at)) continue;
    if (d.method === "cash" || d.method === "transfer" || d.method === "card") byMethod[d.method] += d.kobo;
    else depositKobo += d.kobo;
    add(perService, d.item, d.kobo);
    add(perCustomer, d.name, d.kobo);
  }

  const came: MoneyLine[] = [
    { label: "Deposits and payment links", kobo: depositKobo + byMethod.pay_link, source: "auto", note: "Paid online, straight to your bank" },
    { label: "Cash", kobo: byMethod.cash, source: "recorded", note: "When you took a payment on Today, or added a deposit" },
    { label: "Transfers and card", kobo: byMethod.transfer + byMethod.card, source: "recorded", note: "When you took a payment on Today, or added a deposit" },
  ];

  const spent: MoneyLine[] = [];
  const once = new Map<ExpenseKind, number>();
  for (const e of ledger.expenses) if (inside(e.at)) once.set(e.kind, (once.get(e.kind) ?? 0) + e.kobo);
  for (const [kind, kobo] of once) spent.push({ label: kind, kobo, source: "added" });
  for (const r of ledger.regular) {
    const n = regularDates(r, from, to).length;
    if (n) spent.push({ label: r.kind, kobo: r.kobo * n, source: "regular", note: r.every === "week" ? "Every week" : "Every month" });
  }

  const inKobo = came.reduce((n, l) => n + l.kobo, 0);
  const spentKobo = spent.reduce((n, l) => n + l.kobo, 0);
  const top = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  const bestS = top(perService);
  const bestC = top(perCustomer);
  const bestD = top(perDay);
  return {
    inKobo,
    spentKobo,
    keptKobo: inKobo - spentKobo,
    came,
    spent,
    best: bestS ? { service: bestS[0], kobo: bestS[1] } : undefined,
    busiestDay: bestD ? DAY_NAMES[bestD[0]] : undefined,
    topCustomer: bestC ? { name: bestC[0], kobo: bestC[1] } : undefined,
  };
}

/** How far back something spent can be dated. */
export const SPENT_DAYS_BACK = 365;
export const dayBefore = (day: string, n: number) => new Date(new Date(`${day}T12:00:00Z`).getTime() - n * 86_400_000).toISOString().slice(0, 10);

/**
 * "When did you spend it?": when a day (WAT, YYYY-MM-DD) counts. Today is now, an earlier day is noon that
 * day; null when it's ahead, too far back or not a day. Mirrors private.spent_at().
 */
export function spentAt(day: string, now: Date): string | null {
  const today = watParts(now).day;
  if (day === today) return now.toISOString();
  const at = new Date(`${day}T12:00:00+01:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(at.getTime()) || watParts(at).day !== day) return null;
  return day > today || day < dayBefore(today, SPENT_DAYS_BACK) ? null : at.toISOString();
}

/** One thing on a day: money that came in, or something spent. */
export interface DayEntry {
  kind: "in" | "out";
  /** Who paid, or what was spent. */
  label: string;
  /** What for and how ("Soft glam · Transfer", "Deposit · Paid online", "Every week"). */
  sub: string;
  kobo: number;
  at: string;
  /** Something spent: which one, so it can be changed or removed from the day. */
  expense?: { id: string; kind: "once" | "regular"; what: ExpenseKind };
}

export interface MoneyDay {
  /** The day in WAT, YYYY-MM-DD. */
  day: string;
  inKobo: number;
  spentKobo: number;
  keptKobo: number;
  /** Oldest first. */
  entries: DayEntry[];
}

/**
 * The money day by day (WAT), from `from` (a midnight) up to `to`. Each day's totals come from
 * moneyBetween(), so the days always add up to the week.
 */
export function moneyByDay(ledger: Ledger, deposits: DepositIn[], from: Date, to: Date): MoneyDay[] {
  const days: MoneyDay[] = [];
  for (let start = from.getTime(); start < to.getTime(); start += 86_400_000) {
    const a = new Date(start);
    const b = new Date(Math.min(start + 86_400_000, to.getTime()));
    const inside = (iso: string) => {
      const t = new Date(iso).getTime();
      return t >= a.getTime() && t < b.getTime();
    };
    const m = moneyBetween(ledger, deposits, a, b);
    const entries: DayEntry[] = [];
    for (const s of ledger.sales)
      for (const p of s.payments)
        if (inside(p.at)) entries.push({ kind: "in", label: s.name, sub: `${s.item} · ${METHOD_LABEL[p.method]}`, kobo: p.kobo, at: p.at });
    for (const d of deposits)
      if (inside(d.at)) {
        const how = d.method ? METHOD_LABEL[d.method] : "Paid online";
        entries.push({ kind: "in", label: d.name, sub: `${d.part ? "Part payment" : "Deposit"} · ${d.item} · ${how}`, kobo: d.kobo, at: d.at });
      }
    for (const e of ledger.expenses)
      if (inside(e.at)) entries.push({ kind: "out", label: e.kind, sub: e.payTo ? `${e.payTo}'s pay` : "Added by you", kobo: e.kobo, at: e.at, expense: { id: e.id, kind: "once", what: e.kind } });
    for (const r of ledger.regular)
      for (const at of regularDates(r, a, b))
        entries.push({ kind: "out", label: r.kind, sub: r.every === "week" ? "Every week" : "Every month", kobo: r.kobo, at: at.toISOString(), ...(r.until ? {} : { expense: { id: r.id, kind: "regular" as const, what: r.kind } }) });
    entries.sort((x, y) => x.at.localeCompare(y.at));
    days.push({ day: watParts(a).day, inKobo: m.inKobo, spentKobo: m.spentKobo, keptKobo: m.keptKobo, entries });
  }
  return days;
}

/** Everyone who still owes, biggest first. */
export function owedList(ledger: Ledger): { sale: Sale; owedKobo: number }[] {
  return ledger.sales
    .map((sale) => ({ sale, owedKobo: owedOf(sale) }))
    .filter((x) => x.owedKobo > 0)
    .sort((a, b) => b.owedKobo - a.owedKobo);
}

/** The reminder the owner sends from their own WhatsApp. */
export function reminderText(kind: "visit" | "balance", v: { first: string; business: string; time?: string; item?: string; dueKobo?: number; home?: string }): string {
  const amount = v.dueKobo ? "₦" + Math.round(v.dueKobo / 100).toLocaleString("en-NG") : "";
  if (kind === "balance") return `Hi ${v.first}, hope you're well. Just a reminder about the ${amount} balance from your last visit to ${v.business}. You can pay by transfer. Thank you!`;
  return `Hi ${v.first}, see you today at ${v.time} for your ${(v.item ?? "appointment").toLowerCase()} at ${v.business}${v.home ? ` (I'll come to you in ${v.home})` : ""}. ${amount ? `${amount} to pay on the day. ` : ""}See you soon!`;
}

/** wa.me link for the owner's own WhatsApp, or null for a number we can't use. */
export function waLink(phone: string | undefined, text: string): string | null {
  const e164 = phoneKey(phone);
  return e164 ? `https://wa.me/${e164.slice(1)}?text=${encodeURIComponent(text)}` : null;
}
