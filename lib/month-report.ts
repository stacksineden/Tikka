// The monthly business report (23 Dec 2026, docs/PLUS_PHASES.md phase 2 step 5): the month in plain
// words. Money comes from the same rules as the Money screen (moneyReport()), people from the client
// book, and what Tikka Plus brought from plusValue(). Pure, so the screen, the PDF, Today's line and
// the tests agree. It only knows what the owner recorded: when something looks missing it says so,
// and without any spending it never calls the money "kept".
import { openRange, watInstant, watParts } from "./bookings";
import type { Client } from "./clients";
import { moneyBetween, type DepositIn, type Ledger } from "./ledger";
import type { LoyaltyReferral, LoyaltyUse } from "./loyalty";
import { moneyReport, type MoneyReport, type PeriodRange } from "./money-report";
import type { FollowUpMark } from "./follow-up";
import { plusValue, type PlusValue } from "./plus-value";
import type { OpeningHours } from "./types";
import { counts } from "./year";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** How far back the report goes. */
export const REPORT_MONTHS = 12;
/** A finished month's report is news (Things to do) until this day of the next month. */
export const REPORT_NEWS_DAYS = 10;
/** The alert goes on the 1st at 13:00 WAT; the 2nd and 3rd catch a missed one. */
export const REPORT_ALERT_DAYS = 3;
const DAY = 86_400_000;

export const isMonthKey = (v: unknown): v is string => typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);

/** "2026-12" */
export const monthKeyOf = (at: Date | string) => watParts(at).day.slice(0, 7);

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** "December", or "December 2025" when the year isn't obvious. */
export function monthName(key: string, long = false): string {
  return new Date(`${key}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC", ...(long ? { year: "numeric" } : {}) });
}

const startOf = (key: string) => new Date(watInstant(`${key}-01`, 0));

/** A month as the Money rules want it; this month stops at the end of today and compares the same days before. */
export function monthRange(key: string, now: Date): PeriodRange {
  const from = startOf(key);
  const fullTo = startOf(addMonths(key, 1));
  const running = key === monthKeyOf(now);
  const endOfToday = new Date(watInstant(watParts(now).day, 0) + DAY);
  const to = running ? new Date(Math.min(fullTo.getTime(), endOfToday.getTime())) : fullTo;
  const prevFrom = startOf(addMonths(key, -1));
  const prevTo = running ? new Date(Math.min(prevFrom.getTime() + (to.getTime() - from.getTime()), from.getTime())) : from;
  const name = monthName(key);
  const before = monthName(addMonths(key, -1));
  return {
    period: running ? "month" : "last-month", from, to, fullTo, label: name, phrase: running ? `in ${name} so far` : `in ${name}`,
    prevFrom, prevTo, prevLabel: running ? `the same days in ${before}` : before, running,
  };
}

export interface MonthPeople {
  /** Different people who came in. */
  customers: number;
  /** Of them, people whose first visit ever was this month. */
  newCustomers: number;
  returning: number;
  visits: number;
}

export function monthPeople(clients: Client[], key: string, now: Date): MonthPeople {
  let customers = 0;
  let newCustomers = 0;
  let visits = 0;
  for (const c of clients) {
    const mine = c.history.filter((v) => counts(v, now) && monthKeyOf(v.at) === key).length;
    if (!mine) continue;
    customers++;
    visits += mine;
    // Their first visit ever, visits from before Tikka included.
    const first = c.history.filter((v) => (v.status === "came" || v.status === "used" || v.status === "paid") && !v.towards).reduce((a, v) => (v.at < a ? v.at : a), "9");
    if (monthKeyOf(first) === key) newCustomers++;
  }
  return { customers, newCustomers, returning: customers - newCustomers, visits };
}

const people = (n: number) => `${n} ${n === 1 ? "customer" : "customers"}`;

/** The one line Free sees: "14 customers came in, 5 of them new". Null when nobody was marked as in. */
export function peopleLine(p: MonthPeople): string | null {
  if (!p.customers) return null;
  if (!p.newCustomers) return `${people(p.customers)} came in`;
  if (p.newCustomers === p.customers) return p.customers === 1 ? "1 new customer came in" : `${people(p.customers)} came in, all of them new`;
  return `${people(p.customers)} came in, ${p.newCustomers} of them new`;
}

export interface MonthReport {
  key: string;
  range: PeriodRange;
  money: MoneyReport;
  /** Any spending recorded: only then is "you kept" true. */
  knowsSpending: boolean;
  people: MonthPeople;
  /** Appointments for the month (not cancelled, not ahead) and how many didn't come. */
  booked: number;
  noShows: number;
  /** Visits per weekday, Sunday first. */
  weekdays: number[];
  bestDay?: { name: string; visits: number };
  /** An open day with far fewer visits than the best one (finished, busy enough months only). */
  quietDay?: { name: string; visits: number };
  /** The last 6 months, oldest first, from the first one with money in it. */
  months: { key: string; name: string; inKobo: number; spentKobo: number }[];
  plus: PlusValue | null;
  /** What looks missing, so the numbers aren't taken for more than they are. */
  missing: { id: "spending" | "unmarked"; text: string; action: string; href: string }[];
  next: { text: string; action: string; href?: string; ask?: string } | null;
}

export interface MonthReportInput {
  key: string;
  now: Date;
  ledger: Ledger;
  deposits: DepositIn[];
  clients: Client[];
  bookings: { id: string; startsAt: string; status: string }[];
  hours?: OpeningHours;
  uses?: LoyaltyUse[];
  referrals?: LoyaltyReferral[];
  marks?: FollowUpMark[];
  plusFrom?: Date;
}

/** Fewer visits than this say nothing about which days are quiet. */
const ENOUGH_VISITS = 10;

export function monthReport(input: MonthReportInput): MonthReport {
  const { key, now, ledger, deposits, clients } = input;
  const range = monthRange(key, now);
  const money = moneyReport(ledger, deposits, range);
  const who = monthPeople(clients, key, now);

  const weekdays = Array<number>(7).fill(0);
  for (const c of clients)
    for (const v of c.history) if (counts(v, now) && monthKeyOf(v.at) === key) weekdays[new Date(`${watParts(v.at).day}T12:00:00Z`).getUTCDay()]++;
  const top = weekdays.reduce((b, n, i) => (n > weekdays[b] ? i : b), 0);
  // A tie says there's no best day.
  const bestDay = weekdays[top] >= 3 && weekdays.filter((n) => n === weekdays[top]).length === 1 ? { name: WEEKDAYS[top], visits: weekdays[top] } : undefined;
  let quietDay: MonthReport["quietDay"];
  if (!range.running && who.visits >= ENOUGH_VISITS && bestDay) {
    const open = weekdays.map((n, i) => ({ n, i })).filter((d) => openRange(input.hours, d.i));
    const low = open.sort((a, b) => a.n - b.n || a.i - b.i)[0];
    if (low && low.n * 3 <= bestDay.visits) quietDay = { name: WEEKDAYS[low.i], visits: low.n };
  }

  const sold = new Set(ledger.sales.map((s) => s.bookingId).filter(Boolean));
  const mine = input.bookings.filter((b) => monthKeyOf(b.startsAt) === key && new Date(b.startsAt) <= now && b.status !== "cancelled" && b.status !== "held");
  const noShows = mine.filter((b) => b.status === "no_show").length;
  // Still "booked" a few hours after it started: nobody said whether they came.
  const unmarked = mine.filter((b) => b.status === "booked" && !sold.has(b.id) && now.getTime() - new Date(b.startsAt).getTime() > 6 * 3_600_000).length;

  const months = Array.from({ length: 6 }, (_, i) => addMonths(key, i - 5)).map((k) => {
    const r = monthRange(k, now);
    const m = moneyBetween(ledger, deposits, r.from, r.to);
    return { key: k, name: monthName(k), inKobo: m.inKobo, spentKobo: m.spentKobo };
  });
  const firstMonth = months.findIndex((m) => m.inKobo > 0 || m.spentKobo > 0);

  const value = plusValue({ clients, uses: input.uses ?? [], referrals: input.referrals ?? [], marks: input.marks, plusFrom: input.plusFrom, since: range.from, now: new Date(Math.min(range.to.getTime() - 1, now.getTime())) });

  const missing: MonthReport["missing"] = [];
  const knowsSpending = money.spentKobo > 0;
  if (!knowsSpending && money.inKobo > 0)
    missing.push({ id: "spending", text: `You didn't add anything you spent in ${range.label}, so this can't show what you kept.`, action: range.running ? "Add spending" : "Open Money", href: "/app/money" });
  if (unmarked > 0)
    missing.push({ id: "unmarked", text: `${unmarked} ${unmarked === 1 ? "booking wasn't" : "bookings weren't"} marked as came or didn't come, so ${unmarked === 1 ? "it isn't" : "they aren't"} counted here.`, action: "Open Calendar", href: "/app/bookings" });

  return {
    key, range, money, knowsSpending, people: who, booked: mine.length, noShows, weekdays, bestDay, quietDay,
    months: firstMonth < 0 ? [] : months.slice(firstMonth),
    plus: value.visits ? value : null,
    missing,
    next: nextStep({ quietDay, noShows, booked: mine.length, people: who }),
  };
}

/** The one thing worth doing about it. */
function nextStep(r: Pick<MonthReport, "quietDay" | "noShows" | "booked" | "people">): MonthReport["next"] {
  if (r.noShows >= 3 && r.noShows * 5 >= r.booked)
    return { text: `${r.noShows} people booked and didn't come. A deposit makes people show up.`, action: "See your deposit", href: "/app/bookings?edit=1" };
  if (r.quietDay) return { text: `${r.quietDay.name}s are quiet. Shall I find people to ask for the next one?`, action: "Find people", ask: `Fill my ${r.quietDay.name}` };
  if (r.people.customers > 0) return { text: "Customers who came before are the easiest to bring back. See who's worth a message.", action: "Follow up", href: "/app/follow-up" };
  return null;
}

const naira = (kobo: number) => "₦" + Math.round(Math.abs(kobo) / 100).toLocaleString("en-NG");

/** The big number: what they kept, only when spending was recorded; else what came in. */
export function headlineMoney(r: Pick<MonthReport, "money" | "knowsSpending" | "range">): { label: string; kobo: number; compare: string | null; up: boolean } {
  const kept = r.knowsSpending;
  const kobo = kept ? r.money.keptKobo : r.money.inKobo;
  // Compare like with like: "kept" only against a month that had spending recorded too.
  const canCompare = r.money.prev.inKobo > 0 && (!kept || r.money.prev.spentKobo > 0);
  const diff = kobo - (kept ? r.money.prev.keptKobo : r.money.prev.inKobo);
  return {
    label: kept ? `${kobo < 0 ? "You spent more than came in" : "You kept"} ${r.range.phrase}` : `Came in during ${r.range.phrase.replace(/^in /, "")}`,
    kobo,
    compare: !canCompare ? null : diff === 0 ? `The same as ${r.range.prevLabel}` : `${naira(diff)} ${diff > 0 ? "more" : "less"} than ${r.range.prevLabel}`,
    up: diff >= 0,
  };
}

/** The first month worth a report (up to a year back), or this month. */
export function firstReportMonth(input: Pick<MonthReportInput, "ledger" | "deposits" | "clients" | "now">): string {
  const nowKey = monthKeyOf(input.now);
  const ats = [
    ...input.ledger.sales.flatMap((s) => s.payments.map((p) => p.at)),
    ...input.ledger.expenses.map((e) => e.at),
    ...input.deposits.map((d) => d.at),
    ...input.clients.flatMap((c) => c.history.filter((v) => counts(v, input.now)).map((v) => v.at)),
  ];
  const first = ats.reduce((a, at) => (at < a ? at : a), input.now.toISOString());
  const oldest = addMonths(nowKey, -(REPORT_MONTHS - 1));
  const k = monthKeyOf(first);
  return k < oldest ? oldest : k > nowKey ? nowKey : k;
}

/** Which month opens: the one just finished while it's news, else this month. */
export function defaultMonth(first: string, now: Date): string {
  const key = monthKeyOf(now);
  const prev = addMonths(key, -1);
  return Number(watParts(now).day.slice(8)) <= REPORT_NEWS_DAYS && prev >= first ? prev : key;
}

/** The month whose report is news on this day ("2026-12" from 1 to 10 January), or null. */
export function newsMonth(now: Date): string | null {
  return Number(watParts(now).day.slice(8)) <= REPORT_NEWS_DAYS ? addMonths(monthKeyOf(now), -1) : null;
}

/** Whether the 13:00 job should send the alert today. */
export const reportAlertDue = (now: Date) => Number(watParts(now).day.slice(8)) <= REPORT_ALERT_DAYS;

/** The notification: no amounts, it shows on a lock screen. */
export function reportAlertText(a: { businessName: string; month: string; plus: boolean }): { title: string; body: string; url: string; tag: string } {
  const name = monthName(a.month);
  return {
    title: a.plus ? `Your ${name} report is ready · ${a.businessName}` : `Your ${name} in numbers · ${a.businessName}`,
    body: a.plus ? "What came in, who came back and your best days. Tap to see it." : `See how many customers came in, and how many were new.`,
    url: `/app/report?m=${a.month}`,
    tag: `report-${a.month}`,
  };
}
