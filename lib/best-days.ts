// Best days (23 Dec 2026, docs/PLUS_PHASES.md phase 4): which days and services bring in the most, in
// plain words, from the visits already recorded. Pure, so the screen, Spark and the tests agree.
//
// Honest numbers: it looks at whole weeks only, so every weekday had the same chance; money belongs to
// the day the customer came in, not the day a deposit was paid; and with too little recorded, or no
// clear answer, it says so instead of guessing.
import { openRange, watInstant, watParts } from "./bookings";
import type { Client, ClientVisit } from "./clients";
import { WEEKDAYS } from "./month-report";
import type { OpeningHours } from "./types";
import { counts } from "./year";

const DAY = 86_400_000;
/** How far back it looks. */
export const MAX_WEEKS = 12;
/** Less than this says nothing yet. */
export const MIN_WEEKS = 4;
export const MIN_VISITS = 12;
/** A day or a service needs this many visits before it's called the best. */
const ENOUGH = 3;
/** From this long a booking is a whole day (a wedding): not an hourly rate, and not a time of day. */
const WHOLE_DAY_MINUTES = 480;

export interface DayStat {
  /** 0 is Sunday. */
  weekday: number;
  name: string;
  open: boolean;
  visits: number;
  /** Paid by the customers who came in on this day. */
  kobo: number;
  /** On an average one of these days. */
  averageKobo: number;
}

export interface ServiceRate {
  name: string;
  visits: number;
  koboPerHour: number;
}

export interface BestDays {
  weeks: number;
  visits: number;
  /** Monday first; closed days only when someone came in. */
  days: DayStat[];
  /** One day, or two that are about the same. Empty: no day stands out. */
  best: DayStat[];
  /** An open day with a third of the busiest day's visits, or fewer. */
  quiet?: DayStat;
  /** When most booked customers come. */
  time?: { name: "mornings" | "afternoons" | "evenings"; visits: number; of: number };
  /** What each service brings in for an hour of work, best first. Two or more, or none. */
  rates: ServiceRate[];
  /** Some visits were used from prepaid packages, whose money came on another day. */
  packages: boolean;
}

export type BestDaysResult = { ready: true; r: BestDays } | { ready: false; weeks: number; visits: number };

/** To the nearest ₦100: an average isn't exact. */
const round = (kobo: number) => Math.round(kobo / 10_000) * 10_000;
const weekdayOf = (iso: string) => new Date(`${watParts(iso).day}T12:00:00Z`).getUTCDay();

export function bestDays(clients: Client[], hours: OpeningHours | undefined, now: Date): BestDaysResult {
  // Up to the end of yesterday: today isn't over.
  const end = watInstant(watParts(now).day, 0);
  const all: ClientVisit[] = clients.flatMap((c) => {
    // A payment link paid towards a booking has its own row: its money belongs to that visit.
    const extra = new Map<string, number>();
    for (const v of c.history) if (v.towards?.bookingId) extra.set(v.towards.bookingId, (extra.get(v.towards.bookingId) ?? 0) + v.paidKobo);
    return c.history.filter((v) => counts(v, now) && Date.parse(v.at) < end).map((v) => (v.bookingId && extra.has(v.bookingId) ? { ...v, paidKobo: v.paidKobo + extra.get(v.bookingId)! } : v));
  });
  if (!all.length) return { ready: false, weeks: 0, visits: 0 };
  const first = watInstant(watParts(all.reduce((a, v) => (v.at < a ? v.at : a), all[0].at)).day, 0);
  const weeks = Math.min(MAX_WEEKS, Math.floor((end - first) / (7 * DAY)));
  const visits = all.filter((v) => Date.parse(v.at) >= end - weeks * 7 * DAY);
  if (weeks < MIN_WEEKS || visits.length < MIN_VISITS) return { ready: false, weeks, visits: weeks ? visits.length : all.length };

  const days = [1, 2, 3, 4, 5, 6, 0]
    .map((weekday): DayStat => {
      const mine = visits.filter((v) => weekdayOf(v.at) === weekday);
      const kobo = mine.reduce((n, v) => n + v.paidKobo, 0);
      return { weekday, name: WEEKDAYS[weekday], open: !!openRange(hours, weekday), visits: mine.length, kobo, averageKobo: round(kobo / weeks) };
    })
    .filter((d) => d.open || d.visits > 0);

  // By money, or by visits when no money was recorded. One big job isn't a pattern, so it needs a few visits.
  const by = visits.some((v) => v.paidKobo > 0) ? (d: DayStat) => d.kobo : (d: DayStat) => d.visits;
  const ranked = days.filter((d) => d.visits >= ENOUGH && by(d) > 0).sort((a, b) => by(b) - by(a));
  const near = ranked.filter((d) => by(d) >= by(ranked[0]) * 0.9);
  const best = near.length <= 2 && days.length > near.length ? near : [];

  const busiest = Math.max(...days.map((d) => d.visits));
  const quiet = days
    .filter((d) => d.open && !best.includes(d) && d.visits * 3 <= busiest)
    .sort((a, b) => a.visits - b.visits || a.kobo - b.kobo)[0];

  return { ready: true, r: { weeks, visits: visits.length, days, best, quiet, time: timeOfDay(visits), rates: serviceRates(visits), packages: visits.some((v) => v.pkg) } };
}

/** From appointments only: a walk-in's time is when it was marked, not when they came. */
function timeOfDay(visits: ClientVisit[]): BestDays["time"] {
  const booked = visits.filter((v) => v.kind === "booking" && (v.minutes ?? 0) < WHOLE_DAY_MINUTES);
  if (booked.length < MIN_VISITS) return undefined;
  const n = { mornings: 0, afternoons: 0, evenings: 0 };
  for (const v of booked) {
    const m = watParts(v.at).minute;
    n[m < 12 * 60 ? "mornings" : m < 16 * 60 ? "afternoons" : "evenings"]++;
  }
  const [name, top] = (Object.entries(n) as [keyof typeof n, number][]).sort((a, b) => b[1] - a[1])[0];
  return top * 2 > booked.length ? { name, visits: top, of: booked.length } : undefined;
}

/** Paid appointments with a length, what they brought in over the time booked for them. */
function serviceRates(visits: ClientVisit[]): ServiceRate[] {
  const by = new Map<string, { name: string; visits: number; kobo: number; minutes: number }>();
  for (const v of visits) {
    // A package visit was paid for on another day, and a balance still owed would make it look cheap.
    if (v.kind !== "booking" || !v.minutes || v.minutes >= WHOLE_DAY_MINUTES || v.pkg || v.paidKobo <= 0 || v.owedKobo > 0 || !v.settled) continue;
    const key = v.title.trim().toLowerCase();
    const s = by.get(key) ?? { name: v.title.trim(), visits: 0, kobo: 0, minutes: 0 };
    s.visits++;
    s.kobo += v.paidKobo;
    s.minutes += v.minutes;
    by.set(key, s);
  }
  const rates = [...by.values()]
    .filter((s) => s.visits >= ENOUGH)
    .map((s) => ({ name: s.name, visits: s.visits, koboPerHour: round((s.kobo * 60) / s.minutes) }))
    .sort((a, b) => b.koboPerHour - a.koboPerHour);
  return rates.length >= 2 ? rates : [];
}

/** "Saturdays", "Fridays and Saturdays" */
export const dayNames = (days: Pick<DayStat, "name">[]) => days.map((d) => `${d.name}s`).join(" and ");

/** The one line that matters. */
export function bestLine(r: BestDays): string {
  if (!r.best.length) return "No day stands out yet. Your days bring in about the same.";
  const money = r.best[0].kobo > 0;
  if (r.best.length === 2) return `${dayNames(r.best)} are your ${money ? "best" : "busiest"} days.`;
  return money ? `${dayNames(r.best)} bring in the most.` : `${dayNames(r.best)} are your busiest days.`;
}

/** What Spark is asked when the owner taps "Find people for Tuesday". */
export const fillDayAsk = (weekday: string) => `Fill my ${weekday}`;
