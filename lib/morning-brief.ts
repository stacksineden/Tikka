// The morning brief (web push to the owner's phone, 07:00 WAT; the business manager, docs/PLAN_2027.md):
// the day ahead in one notification, and a tap opens Today's Things to do. Pure, so the tests pin the
// words. Shows on the lock screen: first names, services and times only, never a phone number
// (rule 4). Plain words for owners who aren't tech-savvy: short, most important first.
// Spark writes this later from the same facts.

import { timeLabel, watParts } from "./bookings";
import { naira } from "./format";

export interface BriefBooking {
  firstName: string;
  service: string;
  startsAt: string;
}

export interface BriefInput {
  businessName: string;
  day: string;
  today: BriefBooking[];
  /** People who still owe from sales before today, and how much in all (kobo). */
  owedCount: number;
  owedKobo: number;
  /** Transfers customers say they sent, waiting for the owner to check. */
  toCheck: number;
  /** Tikka Plus: payments on bookings paid in parts, due today or late (lib/quote-parts.ts). */
  partsCount?: number;
  partsKobo?: number;
  /** Tikka Plus: today's status picture and words are ready (lib/status-calendar.ts). */
  status?: boolean;
}

/** The hour (WAT) it goes: 07:00, before the first customer. */
export const BRIEF_HOUR_WAT = 7;

/** Whether the scheduled send is due at this moment. */
export function briefDue(now: Date): boolean {
  return new Date(now.getTime() + 3_600_000).getUTCHours() === BRIEF_HOUR_WAT;
}

const who = (b: BriefBooking) => b.firstName.trim() || "A customer";
const what = (b: BriefBooking) => (b.service.trim() ? `${who(b)}, ${b.service.trim()}` : who(b));

/**
 * "Good morning · Glow Studio" /
 * "3 appointments today. First: Ada, Knotless braids at 9:00am. 1 payment to check. 2 people owe you ₦21,000. Tap to see what to do."
 * Every day: a quiet one gets a nudge to share their page. Tapping opens Today.
 */
export function morningBriefText(a: BriefInput): { title: string; body: string; url: string; tag: string } {
  const list = [...a.today].sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  const parts: string[] = [];

  if (!list.length) parts.push(a.status ? "Nothing booked today yet." : "Nothing booked today yet. Share your page on your WhatsApp status to fill the day.");
  else if (list.length === 1) parts.push(`1 appointment today: ${what(list[0])} at ${timeLabel(list[0].startsAt)}.`);
  else parts.push(`${list.length} appointments today. First: ${what(list[0])} at ${timeLabel(list[0].startsAt)}.`);

  // Money waiting on the owner comes before money owed to them: a customer may be waiting for a yes.
  if (a.toCheck > 0) parts.push(a.toCheck === 1 ? "1 payment to check." : `${a.toCheck} payments to check.`);
  if (a.partsCount && a.partsKobo) parts.push(a.partsCount === 1 ? `1 booking payment due: ${naira(a.partsKobo / 100)}.` : `${a.partsCount} booking payments due: ${naira(a.partsKobo / 100)}.`);
  if (a.owedCount > 0 && a.owedKobo > 0) parts.push(a.owedCount === 1 ? `1 person owes you ${naira(a.owedKobo / 100)}.` : `${a.owedCount} people owe you ${naira(a.owedKobo / 100)}.`);
  if (a.status) parts.push("Today's status is ready to post.");
  if (a.toCheck > 0 || a.owedCount > 0 || list.length > 0 || a.status || a.partsCount) parts.push("Tap to see what to do.");

  return {
    title: `Good morning · ${a.businessName}`,
    body: parts.join(" "),
    url: "/app",
    // One per day: a second send replaces it rather than stacking.
    tag: `morning-${a.day}`,
  };
}

/** Today's WAT day key ("2026-12-19"). */
export const briefDay = (now: Date) => watParts(now).day;
