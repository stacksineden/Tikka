// "Your week" on Money (28 Dec 2026): the week in Sunday's alert, kept where the owner can find it
// after the alert is gone. One week only, the last one finished: it takes over on Sunday at 19:00 WAT,
// when the alert goes, and stays until the next Sunday at 19:00. The bigger picture is the monthly
// report. Pure: the same sums as the alert (moneyBetween()).

import { daysText } from "./birthdays";
import { watParts } from "./bookings";
import { moneyBetween, weekStart, type DepositIn, type Ledger } from "./ledger";

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

export interface WeekRecap {
  /** "21 to 27 December" */
  dates: string;
  inKobo: number;
  spentKobo: number;
  keptKobo: number;
  best?: string;
}

/** Monday to Sunday of the week to show: the running week counts as finished from Sunday 19:00 WAT. */
export function recapWeek(now: Date): { from: Date; to: Date } {
  const to = weekStart(new Date(now.getTime() + 5 * HOUR));
  return { from: new Date(to.getTime() - WEEK), to };
}

/** Null when nothing was recorded that week. */
export function weekRecap(ledger: Ledger, deposits: DepositIn[], now: Date): WeekRecap | null {
  const { from, to } = recapWeek(now);
  const m = moneyBetween(ledger, deposits, from, to);
  if (!m.inKobo && !m.spentKobo) return null;
  return { dates: daysText({ from: watParts(from).day, to: watParts(new Date(to.getTime() - HOUR)).day }), inKobo: m.inKobo, spentKobo: m.spentKobo, keptKobo: m.keptKobo, best: m.best?.service };
}
