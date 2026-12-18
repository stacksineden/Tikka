// The Money screen as a business manager (18 Dec 2026): pick a period, see what you kept (profit),
// money in by how, spending by what (each item changeable), day by day, best earners and how it
// compares with before. Pure, so the screen, the downloadable report and the tests agree. Amounts
// are kobo. Every total comes from moneyBetween() / moneyByDay(), the same rules Today and the
// Sunday alert use.

import { watInstant, watParts } from "./bookings";
import {
  moneyBetween,
  moneyByDay,
  regularDates,
  weekStart,
  type DepositIn,
  type ExpenseKind,
  type Ledger,
  type MoneyDay,
} from "./ledger";

export const PERIODS = ["week", "month", "last-month"] as const;
export type Period = (typeof PERIODS)[number];

export const isPeriod = (v: unknown): v is Period => typeof v === "string" && (PERIODS as readonly string[]).includes(v);

export interface PeriodRange {
  period: Period;
  from: Date;
  /** The end of the period, or the end of today when the period is still running. */
  to: Date;
  /** The whole period (a week's Sunday night, a month's last day), for the chart's empty days. */
  fullTo: Date;
  /** "This week", "December", … */
  label: string;
  /** "this week so far", "in November" */
  phrase: string;
  /** The same stretch before, to compare with. */
  prevFrom: Date;
  prevTo: Date;
  /** "the same days last week", "November" */
  prevLabel: string;
  running: boolean;
}

const DAY = 86_400_000;
const monthName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });

/** The first day of the month `months` away from `day`'s month, as YYYY-MM-DD. */
function monthStartKey(day: string, months: number): string {
  const [y, m] = day.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 10);
}

export function periodRange(period: Period, now: Date): PeriodRange {
  const today = watParts(now).day;
  const endOfToday = new Date(watInstant(today, 0) + DAY);
  if (period === "week") {
    const from = weekStart(now);
    const fullTo = new Date(from.getTime() + 7 * DAY);
    const to = new Date(Math.min(fullTo.getTime(), endOfToday.getTime()));
    return {
      period, from, to, fullTo, label: "This week", phrase: "this week so far",
      prevFrom: new Date(from.getTime() - 7 * DAY), prevTo: new Date(to.getTime() - 7 * DAY), prevLabel: "the same days last week", running: true,
    };
  }
  if (period === "month") {
    const from = new Date(watInstant(monthStartKey(today, 0), 0));
    const fullTo = new Date(watInstant(monthStartKey(today, 1), 0));
    const to = new Date(Math.min(fullTo.getTime(), endOfToday.getTime()));
    const prevFrom = new Date(watInstant(monthStartKey(today, -1), 0));
    // The same number of days into last month, never past its end.
    const prevTo = new Date(Math.min(prevFrom.getTime() + (to.getTime() - from.getTime()), from.getTime()));
    return {
      period, from, to, fullTo, label: "This month", phrase: "this month so far",
      prevFrom, prevTo, prevLabel: `the same days in ${monthName(monthStartKey(today, -1))}`, running: true,
    };
  }
  const from = new Date(watInstant(monthStartKey(today, -1), 0));
  const to = new Date(watInstant(monthStartKey(today, 0), 0));
  const prevFrom = new Date(watInstant(monthStartKey(today, -2), 0));
  const name = monthName(monthStartKey(today, -1));
  return {
    period, from, to, fullTo: to, label: name, phrase: `in ${name}`,
    prevFrom, prevTo: from, prevLabel: monthName(monthStartKey(today, -2)), running: false,
  };
}

/** One thing spent in the period: an expense (changeable) or a day a regular cost fell on. */
export interface SpendItem {
  id: string;
  kind: "once" | "regular";
  what: ExpenseKind;
  at: string;
  kobo: number;
}

export interface SpendGroup {
  what: ExpenseKind;
  kobo: number;
  items: SpendItem[];
}

export interface Earner {
  name: string;
  kobo: number;
  /** How many payments it was. */
  times: number;
}

export interface MoneyReport {
  range: PeriodRange;
  inKobo: number;
  spentKobo: number;
  keptKobo: number;
  /** Money in by how it came: online (deposits and payment links through Tikka), transfer, cash, card. */
  income: { online: number; transfer: number; cash: number; card: number };
  /** Biggest first. */
  spending: SpendGroup[];
  days: MoneyDay[];
  /** Every day of the period, with empty days still to come, for the chart. */
  chart: MoneyDay[];
  services: Earner[];
  customers: Earner[];
  /** How many payments came in. */
  payments: number;
  prev: { inKobo: number; spentKobo: number; keptKobo: number };
}

function addTo(m: Map<string, Earner>, name: string, kobo: number) {
  const e = m.get(name) ?? { name, kobo: 0, times: 0 };
  e.kobo += kobo;
  e.times += 1;
  m.set(name, e);
}

const top = (m: Map<string, Earner>, n: number) => [...m.values()].sort((a, b) => b.kobo - a.kobo).slice(0, n);

export function moneyReport(ledger: Ledger, deposits: DepositIn[], range: PeriodRange): MoneyReport {
  const { from, to } = range;
  const inside = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= from.getTime() && t < to.getTime();
  };
  const sum = moneyBetween(ledger, deposits, from, to);
  const prev = moneyBetween(ledger, deposits, range.prevFrom, range.prevTo);

  const income = { online: 0, transfer: 0, cash: 0, card: 0 };
  const services = new Map<string, Earner>();
  const customers = new Map<string, Earner>();
  let payments = 0;
  for (const s of ledger.sales)
    for (const p of s.payments) {
      if (!inside(p.at)) continue;
      if (p.method === "pay_link") income.online += p.kobo;
      else income[p.method] += p.kobo;
      addTo(services, s.item, p.kobo);
      addTo(customers, s.name, p.kobo);
      payments++;
    }
  for (const d of deposits) {
    if (!inside(d.at)) continue;
    if (d.method === "cash" || d.method === "transfer" || d.method === "card") income[d.method] += d.kobo;
    else income.online += d.kobo;
    addTo(services, d.item, d.kobo);
    addTo(customers, d.name, d.kobo);
    payments++;
  }

  const groups = new Map<ExpenseKind, SpendGroup>();
  const add = (it: SpendItem) => {
    const g = groups.get(it.what) ?? { what: it.what, kobo: 0, items: [] };
    g.kobo += it.kobo;
    g.items.push(it);
    groups.set(it.what, g);
  };
  for (const e of ledger.expenses) if (inside(e.at)) add({ id: e.id, kind: "once", what: e.kind, at: e.at, kobo: e.kobo });
  for (const r of ledger.regular) for (const at of regularDates(r, from, to)) add({ id: r.id, kind: "regular", what: r.kind, at: at.toISOString(), kobo: r.kobo });
  const spending = [...groups.values()].sort((a, b) => b.kobo - a.kobo);
  for (const g of spending) g.items.sort((a, b) => b.at.localeCompare(a.at));

  const days = moneyByDay(ledger, deposits, from, to);
  const chart = [...days];
  for (let t = to.getTime(); t < range.fullTo.getTime(); t += DAY) chart.push({ day: watParts(new Date(t)).day, inKobo: 0, spentKobo: 0, keptKobo: 0, entries: [] });

  return {
    range,
    inKobo: sum.inKobo,
    spentKobo: sum.spentKobo,
    keptKobo: sum.keptKobo,
    income,
    spending,
    days,
    chart,
    services: top(services, 5),
    customers: top(customers, 5),
    payments,
    prev: { inKobo: prev.inKobo, spentKobo: prev.spentKobo, keptKobo: prev.keptKobo },
  };
}

/**
 * What they'd kept so far at the end of each day of the chart (a running total: up when money comes
 * in, down when they spend), for the line. Days still to come are null, so the line stops at today.
 */
export function keptSoFar(chart: MoneyDay[], today: string): (number | null)[] {
  let run = 0;
  return chart.map((d) => {
    if (d.day > today) return null;
    run += d.keptKobo;
    return run;
  });
}

/** Of every ₦100 that came in, how much they kept. Null when nothing came in. */
export function keptPerHundred(r: Pick<MoneyReport, "inKobo" | "keptKobo">): number | null {
  if (r.inKobo <= 0) return null;
  return Math.round((r.keptKobo / r.inKobo) * 100);
}

const naira = (kobo: number) => "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");

/** "₦30,000 more than the same days last week", or null when there's nothing to compare. */
export function compareLine(r: Pick<MoneyReport, "keptKobo" | "prev" | "range">): { text: string; up: boolean } | null {
  if (r.prev.inKobo === 0 && r.prev.spentKobo === 0) return null;
  const diff = r.keptKobo - r.prev.keptKobo;
  if (diff === 0) return { text: `The same as ${r.range.prevLabel}`, up: true };
  return { text: `${naira(diff)} ${diff > 0 ? "more" : "less"} than ${r.range.prevLabel}`, up: diff > 0 };
}

/** The report as CSV: a summary, then every payment and cost, oldest first. Excel and Google Sheets open it. */
export function reportCsv(r: MoneyReport, businessName: string): string {
  const cell = (v: string | number) => {
    const s = String(v);
    // Never let a cell start a formula in a spreadsheet.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const n = (kobo: number) => (kobo / 100).toFixed(0);
  const lastDay = watParts(new Date(r.range.to.getTime() - 1)).day;
  const rows: (string | number)[][] = [
    [`${businessName}: money ${r.range.phrase}`],
    ["From", watParts(r.range.from).day, "To", lastDay],
    [],
    ["Money in (₦)", n(r.inKobo)],
    ["Spent (₦)", n(r.spentKobo)],
    ["You kept (₦)", n(r.keptKobo)],
    [],
    ["Money in by how", "₦"],
    ["Paid online (deposits and payment links)", n(r.income.online)],
    ["Transfers", n(r.income.transfer)],
    ["Cash", n(r.income.cash)],
    ["Card", n(r.income.card)],
    [],
    ["Spent on", "₦"],
    ...r.spending.map((g) => [g.what, n(g.kobo)]),
    [],
    ["Date", "Time", "In or spent", "Who or what", "Details", "Amount (₦)"],
  ];
  for (const d of r.days)
    for (const e of d.entries) {
      const time = new Date(new Date(e.at).getTime() + 3_600_000).toISOString().slice(11, 16);
      rows.push([d.day, time, e.kind === "in" ? "In" : "Spent", e.label, e.sub, e.kind === "in" ? n(e.kobo) : `-${n(e.kobo)}`]);
    }
  // A minus in a number column is a number, not a formula: write those cells as they are.
  return rows
    .map((row) => row.map((v, i) => (i === 5 && /^-\d+$/.test(String(v)) ? String(v) : cell(v))).join(","))
    .join("\r\n") + "\r\n";
}
