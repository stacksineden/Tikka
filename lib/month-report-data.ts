import "server-only";

// The monthly report's data (rules in lib/month-report.ts). Owners only: it reads the ledger and the
// client book; counts, naira and names of services leave here, and
// for the owner's own screen the names of customers Tikka Plus brought in, never a number.

import { getBookings } from "./bookings-data";
import { getClients } from "./clients-data";
import type { Client } from "./clients";
import { depositsOf, type Ledger } from "./ledger";
import { getLedger } from "./ledger-data";
import { getLoyalty } from "./loyalty-data";
import { defaultMonth, firstReportMonth, isMonthKey, monthKeyOf, monthPeople, monthRange, monthReport, newsMonth, peopleLine, type MonthPeople, type MonthReport } from "./month-report";
import { getPlusMessages } from "./plus-value-data";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;
const DAY = 86_400_000;

export interface MonthReportData {
  report: MonthReport;
  /** The first and last months there is a report for. */
  first: string;
  last: string;
}

/** The month asked for, kept between their first month and this one; else the month that opens. */
const pick = (asked: string | undefined, first: string, now: Date) => (isMonthKey(asked) && asked >= first && asked <= monthKeyOf(now) ? asked : defaultMonth(first, now));

export async function getMonthReport(user: Owner, b: Business, asked: string | undefined, now: Date): Promise<MonthReportData> {
  if (user.role !== "owner") throw new Error("Only the owner sees the report.");
  const [ledger, clients, bookings, loyalty] = await Promise.all([
    getLedger(user),
    getClients(user),
    // A year back, and ahead for deposits paid for later appointments.
    getBookings(user, new Date(now.getTime() - 400 * DAY), new Date(now.getTime() + 400 * DAY)),
    getLoyalty(user).catch(() => null),
  ]);
  const deposits = depositsOf(bookings);
  const first = firstReportMonth({ ledger, deposits, clients, now });
  const key = pick(asked, first, now);
  const messages = await getPlusMessages(user, b, monthRange(key, now).from);
  return {
    report: monthReport({ key, now, ledger, deposits, clients, bookings, hours: b.hours, uses: loyalty?.uses, referrals: loyalty?.referrals, ...messages }),
    first,
    last: monthKeyOf(now),
  };
}

/** Free: who came in that month, nothing else. */
export async function getMonthPeople(user: Owner, asked: string | undefined, now: Date): Promise<{ key: string; people: MonthPeople }> {
  const clients = await getClients(user);
  const first = firstReportMonth({ ledger: { sales: [], expenses: [], regular: [] }, deposits: [], clients, now });
  const key = pick(asked, first, now);
  return { key, people: monthPeople(clients, key, now) };
}

/** Things to do in the first days of a month: last month's one real line, or null when there's nothing to report. */
export function reportNews(clients: Client[], ledger: Ledger, now: Date): { month: string; line: string } | null {
  const month = newsMonth(now);
  if (!month) return null;
  const line = peopleLine(monthPeople(clients, month, now));
  if (line) return { month, line };
  return ledger.sales.some((s) => s.payments.some((p) => monthKeyOf(p.at) === month)) ? { month, line: "What came in and your best services" } : null;
}
