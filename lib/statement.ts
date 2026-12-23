// The business statement (23 Dec 2026, docs/PLUS_PHASES.md phase 4): what the business earned over its
// last finished months, on one page an owner can give a bank or a lender. Pure, so the screen, the PDF
// and the tests agree. Each month comes from the Money screen's own rules (moneyReport()), and the
// totals add those months up. Only finished months count: half a month would pull the average down.
// It never says more than was recorded: months without spending say so, and "kept" gets a total only
// when every month that earned has spending too.
import type { Client } from "./clients";
import { moneyBetween, type DepositIn, type Ledger } from "./ledger";
import { moneyReport } from "./money-report";
import { addMonths, monthKeyOf, monthName, monthPeople, monthRange } from "./month-report";
import { counts } from "./year";

export const STATEMENT_MONTHS = 12;
/** Opens on this many when there are enough. */
const USUAL = 6;

export interface StatementMonth {
  key: string;
  inKobo: number;
  /** Null when nothing was recorded as spent. */
  spentKobo: number | null;
  keptKobo: number | null;
  customers: number;
}

export interface Statement {
  from: string;
  to: string;
  /** Oldest first. */
  months: StatementMonth[];
  inKobo: number;
  averageKobo: number;
  /** Only when every month that earned has spending recorded. */
  spentKobo: number | null;
  keptKobo: number | null;
  income: { online: number; transfer: number; cash: number; card: number };
  /** Different people who came in, and how many of them came more than once. */
  customers: number;
  returning: number;
}

export interface StatementInput {
  ledger: Ledger;
  deposits: DepositIn[];
  clients: Client[];
  now: Date;
}

/** How many finished months there are to show: from the first one with money in, up to 12. */
export function finishedMonths(input: Pick<StatementInput, "ledger" | "deposits" | "now">): number {
  const last = addMonths(monthKeyOf(input.now), -1);
  for (let n = STATEMENT_MONTHS; n > 0; n--) {
    const r = monthRange(addMonths(last, 1 - n), input.now);
    if (moneyBetween(input.ledger, input.deposits, r.from, r.to).inKobo > 0) return n;
  }
  return 0;
}

/** The lengths to pick from: 3 and 6 months when there's more than that, and everything there is. */
export const statementChoices = (available: number): number[] => (available ? [...[3, 6].filter((n) => n < available), available] : []);

/** The length asked for, else 6 months, else everything there is. */
export function pickLength(asked: string | undefined, available: number): number {
  const all = statementChoices(available);
  const n = Number(asked);
  return all.includes(n) ? n : all.includes(USUAL) ? USUAL : available;
}

export function statement(input: StatementInput, length: number): Statement {
  const { ledger, deposits, clients, now } = input;
  const to = addMonths(monthKeyOf(now), -1);
  const income = { online: 0, transfer: 0, cash: 0, card: 0 };
  const months = Array.from({ length }, (_, i) => addMonths(to, i + 1 - length)).map((key): StatementMonth => {
    const m = moneyReport(ledger, deposits, monthRange(key, now));
    for (const k of Object.keys(income) as (keyof typeof income)[]) income[k] += m.income[k];
    const spent = m.spentKobo > 0;
    return { key, inKobo: m.inKobo, spentKobo: spent ? m.spentKobo : null, keptKobo: spent ? m.keptKobo : null, customers: monthPeople(clients, key, now).customers };
  });
  const from = months[0]?.key ?? to;
  const inKobo = months.reduce((n, m) => n + m.inKobo, 0);
  const spentKobo = months.reduce((n, m) => n + (m.spentKobo ?? 0), 0);
  const whole = spentKobo > 0 && months.every((m) => m.inKobo === 0 || m.spentKobo !== null);

  const visits = clients.map((c) => c.history.filter((v) => counts(v, now) && monthKeyOf(v.at) >= from && monthKeyOf(v.at) <= to).length).filter((n) => n > 0);
  return {
    from, to, months, inKobo, income,
    averageKobo: months.length ? Math.round(inKobo / months.length) : 0,
    spentKobo: whole ? spentKobo : null,
    keptKobo: whole ? inKobo - spentKobo : null,
    customers: visits.length,
    returning: visits.filter((n) => n > 1).length,
  };
}

/** "July to December 2026", "November 2026 to January 2027", "December 2026" */
export function statementPeriod(s: Pick<Statement, "from" | "to">): string {
  if (s.from === s.to) return monthName(s.to, true);
  return `${monthName(s.from, s.from.slice(0, 4) !== s.to.slice(0, 4))} to ${monthName(s.to, true)}`;
}

export const INCOME_ROWS = [
  ["online", "Online and payment links"],
  ["transfer", "Bank transfer"],
  ["card", "Card"],
  ["cash", "Cash"],
] as const;

/** What the reader should know about the numbers, on the screen and the PDF. */
export function statementNotes(s: Statement, business: string): string[] {
  return [
    `These are ${business}'s own records in Tikka. Tikka hasn't audited them, and anything not recorded isn't here.`,
    "Money counts on the day it was paid, including deposits and packages paid for in advance. Money given back to customers isn't taken off.",
    ...(s.income.cash > 0 ? ["Cash is shown on its own because it may not be on a bank statement."] : []),
    ...(s.keptKobo === null ? ["Spending wasn't recorded for every month, so there's no total for what was kept."] : []),
  ];
}
