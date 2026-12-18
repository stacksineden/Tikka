import "server-only";

import { getBookings } from "./bookings-data";
import { depositsOf, type Ledger } from "./ledger";
import { getLedger } from "./ledger-data";
import { moneyReport, periodRange, type MoneyReport, type Period } from "./money-report";
import type { SessionUser } from "./types";

// What the Money screen and its downloadable report read: the ledger and bookings' deposits for the
// period and the one before it. Owners only (getLedger() answers nothing for anyone else).

const DAY = 86_400_000;

export async function loadMoney(user: SessionUser, period: Period, now: Date): Promise<{ report: MoneyReport; ledger: Ledger; bookings: Awaited<ReturnType<typeof getBookings>> }> {
  const range = periodRange(period, now);
  const [ledger, bookings] = await Promise.all([
    getLedger(user),
    // A deposit counts on the day it was paid, often weeks before the appointment.
    getBookings(user, new Date(range.prevFrom.getTime() - 120 * DAY), new Date(now.getTime() + 365 * DAY)),
  ]);
  return { report: moneyReport(ledger, depositsOf(bookings), range), ledger, bookings };
}
