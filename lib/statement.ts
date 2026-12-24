// The business statement (23 Dec 2026, docs/PLUS_PHASES.md phase 4; day by day since 24 Dec 2026): what
// the business earned over its last months, this month so far included, with every payment and cost on
// its day and a running total that ends at the total on top. For an accountant, a bank or a lender.
// Pure, so the screen, the PDF and the tests agree. Money comes from the Money screen's own rules
// (moneyReport()), plus what was typed at the counter and isn't recorded anywhere else, minus deposits
// on cancelled bookings, which are listed on their own.
// It never says more than was recorded: months without spending say so, and "kept" gets a total only
// when every month that earned has spending too.
import { watParts } from "./bookings";
import type { Client } from "./clients";
import { METHOD_LABEL, moneyBetween, regularDates, type DepositIn, type Ledger } from "./ledger";
import { moneyReport } from "./money-report";
import { addMonths, monthKeyOf, monthName, monthPeople, monthRange } from "./month-report";
import { counts } from "./year";

export const STATEMENT_MONTHS = 12;
/** Opens on this many when there are enough. */
const USUAL = 6;

export interface StatementMonth {
  key: string;
  /** This month, not finished yet. */
  running: boolean;
  inKobo: number;
  /** Null when nothing was recorded as spent. */
  spentKobo: number | null;
  keptKobo: number | null;
  customers: number;
}

/** One payment on a day. */
export interface StatementPayment {
  who: string;
  what: string;
  how: string;
  kobo: number;
}
export interface StatementDay {
  /** YYYY-MM-DD (WAT). */
  day: string;
  inKobo: number;
  /** Everything up to and including this day. */
  soFarKobo: number;
  payments: StatementPayment[];
}
export interface SpentDay {
  day: string;
  kobo: number;
  items: { what: string; payTo?: string; kobo: number }[];
}

export interface Statement {
  from: string;
  to: string;
  /** The last day on it: today. */
  lastDay: string;
  /** Oldest first. */
  months: StatementMonth[];
  inKobo: number;
  /** Over finished months; null with fewer than two of them (half a month would pull it down). */
  averageKobo: number | null;
  /** Only when every month that earned has spending recorded. */
  spentKobo: number | null;
  keptKobo: number | null;
  income: { online: number; transfer: number; cash: number; card: number; counter: number };
  /** Different people who came in, and how many of them came more than once. */
  customers: number;
  returning: number;
  /** Days money came in, oldest first. They add up to inKobo. */
  days: StatementDay[];
  /** Days something was spent, oldest first. */
  spent: SpentDay[];
  /** Deposits on bookings that were cancelled: not in the total. */
  leftOut: { day: string; who: string; what: string; kobo: number }[];
}

/** Typed at the counter for a used Tikka and not on a booking, a sale or a payment link. */
export interface CounterIn {
  at: string;
  kobo: number;
  name: string;
}

export interface StatementInput {
  ledger: Ledger;
  /** Of bookings that weren't cancelled. */
  deposits: DepositIn[];
  /** Of cancelled bookings. */
  cancelled?: DepositIn[];
  counter?: CounterIn[];
  clients: Client[];
  now: Date;
}

const within = (from: Date, to: Date) => (iso: string) => {
  const t = new Date(iso).getTime();
  return t >= from.getTime() && t < to.getTime();
};

/** How many months there are to show: from the first one with money in to this one, up to 12. */
export function monthsToShow(input: Pick<StatementInput, "ledger" | "deposits" | "counter" | "now">): number {
  const last = monthKeyOf(input.now);
  for (let n = STATEMENT_MONTHS; n > 0; n--) {
    const r = monthRange(addMonths(last, 1 - n), input.now);
    if (moneyBetween(input.ledger, input.deposits, r.from, r.to).inKobo > 0 || input.counter?.some((c) => within(r.from, r.to)(c.at))) return n;
  }
  return 0;
}

/** The lengths to pick from: this month, 3 and 6 months when there's more than that, and everything there is. */
export const statementChoices = (available: number): number[] => (available ? [...[1, 3, 6].filter((n) => n < available), available] : []);

export const lengthLabel = (n: number) => (n === 1 ? "This month" : `${n} months`);

/** The length asked for, else 6 months, else everything there is. */
export function pickLength(asked: string | undefined, available: number): number {
  const all = statementChoices(available);
  const n = Number(asked);
  return all.includes(n) ? n : all.includes(USUAL) ? USUAL : available;
}

/** What it was for, tidied: "Makeup artistry," reads "Makeup artistry". */
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/[\s,·+]+$/, "").trim();

export function statement(input: StatementInput, length: number): Statement {
  const { ledger, deposits, clients, now } = input;
  const counter = input.counter ?? [];
  const to = monthKeyOf(now);
  const income = { online: 0, transfer: 0, cash: 0, card: 0, counter: 0 };
  const months = Array.from({ length }, (_, i) => addMonths(to, i + 1 - length)).map((key): StatementMonth => {
    const r = monthRange(key, now);
    const m = moneyReport(ledger, deposits, r);
    const typed = counter.filter((c) => within(r.from, r.to)(c.at)).reduce((n, c) => n + c.kobo, 0);
    for (const k of Object.keys(m.income) as (keyof typeof m.income)[]) income[k] += m.income[k];
    income.counter += typed;
    const inKobo = m.inKobo + typed;
    const spent = m.spentKobo > 0;
    return { key, running: r.running, inKobo, spentKobo: spent ? m.spentKobo : null, keptKobo: spent ? inKobo - m.spentKobo : null, customers: monthPeople(clients, key, now).customers };
  });
  const from = months[0]?.key ?? to;
  const inKobo = months.reduce((n, m) => n + m.inKobo, 0);
  const spentKobo = months.reduce((n, m) => n + (m.spentKobo ?? 0), 0);
  const whole = spentKobo > 0 && months.every((m) => m.inKobo === 0 || m.spentKobo !== null);
  const done = months.filter((m) => !m.running);

  const visits = clients.map((c) => c.history.filter((v) => counts(v, now) && monthKeyOf(v.at) >= from && monthKeyOf(v.at) <= to).length).filter((n) => n > 0);
  const start = monthRange(from, now).from;
  const end = monthRange(to, now).to;
  return {
    from, to, months, inKobo, income,
    lastDay: watParts(now).day,
    averageKobo: done.length > 1 ? Math.round(done.reduce((n, m) => n + m.inKobo, 0) / done.length) : null,
    spentKobo: whole ? spentKobo : null,
    keptKobo: whole ? inKobo - spentKobo : null,
    customers: visits.length,
    returning: visits.filter((n) => n > 1).length,
    days: paidDays(input, start, end),
    spent: spentDays(ledger, start, end),
    leftOut: (input.cancelled ?? [])
      .filter((d) => within(start, end)(d.at))
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((d) => ({ day: watParts(d.at).day, who: d.name, what: tidy(d.item), kobo: d.kobo })),
  };
}

function paidDays({ ledger, deposits, counter = [] }: StatementInput, from: Date, to: Date): StatementDay[] {
  const inside = within(from, to);
  const all: (StatementPayment & { at: string })[] = [];
  for (const s of ledger.sales) for (const p of s.payments) if (p.kobo > 0) all.push({ at: p.at, who: s.name, what: tidy(s.item), how: METHOD_LABEL[p.method], kobo: p.kobo });
  for (const d of deposits) all.push({ at: d.at, who: d.name, what: `${tidy(d.item)} (${d.part ? "part payment" : "deposit or paid ahead"})`, how: d.method ? METHOD_LABEL[d.method] : "Paid online", kobo: d.kobo });
  for (const c of counter) all.push({ at: c.at, who: c.name, what: "Visit with their Tikka", how: "At the counter", kobo: c.kobo });

  const days: StatementDay[] = [];
  let soFar = 0;
  for (const { at, ...p } of all.filter((x) => inside(x.at)).sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())) {
    const day = watParts(at).day;
    let d = days.at(-1);
    if (d?.day !== day) days.push((d = { day, inKobo: 0, soFarKobo: 0, payments: [] }));
    soFar += p.kobo;
    d.inKobo += p.kobo;
    d.soFarKobo = soFar;
    d.payments.push(p);
  }
  return days;
}

function spentDays(ledger: Ledger, from: Date, to: Date): SpentDay[] {
  const inside = within(from, to);
  const by = new Map<string, SpentDay>();
  const add = (at: string | Date, what: string, kobo: number, payTo?: string) => {
    const day = watParts(at).day;
    const d = by.get(day) ?? { day, kobo: 0, items: [] };
    d.kobo += kobo;
    d.items.push({ what, kobo, ...(payTo ? { payTo } : {}) });
    by.set(day, d);
  };
  for (const e of ledger.expenses) if (inside(e.at)) add(e.at, e.kind, e.kobo, e.payTo);
  for (const r of ledger.regular) for (const at of regularDates(r, from, to)) add(at, r.kind, r.kobo);
  return [...by.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** "July to December 2026", "November 2026 to January 2027", "December 2026" */
export function statementPeriod(s: Pick<Statement, "from" | "to">): string {
  if (s.from === s.to) return monthName(s.to, true);
  return `${monthName(s.from, s.from.slice(0, 4) !== s.to.slice(0, 4))} to ${monthName(s.to, true)}`;
}

const date = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
/** "1 November to 24 December 2026": the exact days, for the PDF. */
export function statementDates(s: Pick<Statement, "from" | "lastDay">): string {
  const first = `${s.from}-01`;
  const long = { day: "numeric", month: "long", year: "numeric" } as const;
  if (first === s.lastDay) return date(first, long);
  return `${date(first, s.from.slice(0, 4) === s.lastDay.slice(0, 4) ? { day: "numeric", month: "long" } : long)} to ${date(s.lastDay, long)}`;
}
/** "Mon 16 Nov", with the year when the statement covers two. */
export const dayLabel = (day: string, year = false) => date(day, { weekday: "short", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) }).replace(",", "");

export const INCOME_ROWS = [
  ["online", "Online and payment links"],
  ["transfer", "Bank transfer"],
  ["card", "Card"],
  ["cash", "Cash"],
  ["counter", "Typed at the counter"],
] as const;

/** What the reader should know about the numbers, on the screen and the PDF. */
export function statementNotes(s: Statement, business: string): string[] {
  return [
    `These are ${business}'s own records in Tikka. Tikka hasn't checked them against a bank statement or audited them, and anything not recorded isn't here.`,
    "Money counts on the day it was paid, including deposits and packages paid for in advance. Money given back to customers isn't taken off.",
    ...(s.leftOut.length ? ["Deposits on cancelled bookings are listed on their own and aren't in the total."] : []),
    ...(s.income.cash > 0 || s.income.counter > 0 ? ["Cash and amounts typed at the counter are shown on their own because they may not be on a bank statement."] : []),
    ...(s.keptKobo === null ? ["Spending wasn't recorded for every month, so there's no total for what was kept."] : []),
  ];
}
