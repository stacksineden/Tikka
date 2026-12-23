// Quotes (19 Dec 2026, step 1: the quote alone). Pure rules shared by the owner's screens, the
// bride's page and the demo store; the database mirrors them in save_quote() and accept_quote()
// (supabase/migrations/20261231590000_quotes.sql). Amounts are kobo.

import { dayLabel, timeLabel, watParts } from "./bookings";
import { naira } from "./format";
import type { TeamInput, TeamRow } from "./circle";
import { dueLabel, partsProblem, todayWat, type QuotePart } from "./quote-parts";

export interface QuoteLine {
  label: string;
  kobo: number;
}

/** booked: paid (or booked by the owner); paying: the bride's hold is live; ended: its price ran out. */
export type QuoteStatus = "waiting" | "paying" | "booked" | "ended" | "cancelled";

export interface Quote {
  id: string;
  token: string;
  firstName: string;
  /** Owners only (rule 4); never on the bride's page. */
  phone?: string;
  title: string;
  startsAt: string;
  wholeDay: boolean;
  minutes: number;
  place?: string;
  lines: QuoteLine[];
  totalKobo: number;
  depositKobo: number;
  /** The rest in parts before the day (lib/quote-parts.ts); empty: paid on the day. */
  parts: QuotePart[];
  note?: string;
  validUntil: string;
  sentAt?: string;
  createdAt: string;
  status: QuoteStatus;
  bookingId?: string;
  bookingToken?: string;
  /** A paying bride tapped "I've sent it". */
  sentIt?: boolean;
  /** Owners: the day (or time) already went to someone else. */
  taken?: boolean;
  /** Bring a team (lib/circle.ts): who's on the job and what each gets. Owners only; never on the bride's page. */
  team?: TeamRow[];
  /** The bride sees the names of people who said yes (never the amounts). */
  showTeam?: boolean;
  /** Once booked: when it is now, and what the bride has paid. Owners only. */
  job?: { startsAt: string; endsAt: string; priceKobo: number; paidKobo: number } | null;
}

export interface QuoteInput {
  firstName: string;
  phone: string;
  title: string;
  startsAt: string;
  wholeDay: boolean;
  minutes: number;
  place?: string;
  lines: QuoteLine[];
  depositKobo: number;
  parts: QuotePart[];
  note?: string;
  /** How long the price lasts. */
  days: number;
  /** Bring a team: what each person gets, on top of the lines. */
  team?: TeamInput[];
  showTeam?: boolean;
}

export const QUOTE_LIMITS = { name: 30, title: 60, place: 120, note: 300, label: 60, lines: 20, team: 12, minDepositKobo: 100_000 } as const;
export const QUOTE_DAYS = [3, 7, 14] as const;
export const DEFAULT_QUOTE_DAYS = 7;

/** Lines with something in them: a blank row the owner added and left is dropped. */
export function cleanLines(lines: QuoteLine[]): QuoteLine[] {
  return lines
    .map((l) => ({ label: l.label.trim().slice(0, QUOTE_LIMITS.label), kobo: Math.round(l.kobo) }))
    .filter((l) => l.label !== "" || l.kobo > 0);
}

export function quoteTotal(lines: QuoteLine[]): number {
  return cleanLines(lines).reduce((t, l) => t + (Number.isFinite(l.kobo) ? l.kobo : 0), 0);
}

/** Half to hold the date, rounded up to ₦500, like event days; nothing under ₦1,000. */
export function suggestDeposit(totalKobo: number): number {
  if (totalKobo < QUOTE_LIMITS.minDepositKobo) return 0;
  return Math.min(totalKobo, Math.max(QUOTE_LIMITS.minDepositKobo, Math.ceil(totalKobo / 2 / 50_000) * 50_000));
}

export type QuoteProblem = "bad_name" | "bad_phone" | "bad_title" | "bad_time" | "bad_lines" | "bad_deposit" | "bad_parts" | "bad_team" | "team_paid" | "needs_plus";

/** What's wrong before saving, in the order the form asks. Mirrors save_quote(). */
export function quoteProblem(q: QuoteInput, now: Date): QuoteProblem | null {
  if (!q.firstName.trim()) return "bad_name";
  if (!/^\+[1-9][0-9]{7,14}$/.test(q.phone)) return "bad_phone";
  if (q.title.trim().length < 2) return "bad_title";
  const t = Date.parse(q.startsAt);
  if (Number.isNaN(t) || t < now.getTime()) return "bad_time";
  if (!q.wholeDay && (q.minutes < 15 || q.minutes > 720)) return "bad_time";
  const lines = cleanLines(q.lines);
  if (!lines.length || lines.length > QUOTE_LIMITS.lines || lines.some((l) => !l.label || !Number.isFinite(l.kobo) || l.kobo < 0)) return "bad_lines";
  const team = q.team ?? [];
  if (team.length > QUOTE_LIMITS.team || new Set(team.map((t) => t.memberId)).size !== team.length || team.some((t) => !(t.kobo >= 100))) return "bad_team";
  const total = quoteTotal(lines) + team.reduce((n, t) => n + t.kobo, 0);
  if (q.depositKobo < 0 || q.depositKobo > total || (q.depositKobo > 0 && q.depositKobo < QUOTE_LIMITS.minDepositKobo)) return "bad_deposit";
  if (partsProblem(q.parts, total, q.depositKobo, watParts(q.startsAt).day, todayWat(now))) return "bad_parts";
  return null;
}

export const QUOTE_PROBLEM_TEXT: Record<QuoteProblem | "locked" | "not_found", string> = {
  bad_name: "Add their name.",
  bad_phone: "Add their WhatsApp number.",
  bad_title: "Say what the quote is for, like Wedding makeup.",
  bad_time: "Pick a day that hasn't passed.",
  bad_lines: "Add at least one thing with its price.",
  bad_deposit: "The deposit is at least ₦1,000 and never more than the total.",
  bad_parts: "Check the payments: they must add up to the total, with dates in order before the day.",
  bad_team: "Add what each person from your circle gets.",
  team_paid: "You've paid someone on this job already, so they stay on it.",
  needs_plus: "Bringing your circle is part of Tikka Plus.",
  locked: "This quote is booked, so it can't change. Change the booking on Calendar.",
  not_found: "We can't find that quote.",
};

/** "Sat 14 Feb, from 6:00am" for a whole day; "Sat 14 Feb, 2:00pm" otherwise. */
export function quoteWhen(q: Pick<Quote, "startsAt" | "wholeDay">): string {
  return q.wholeDay ? `${dayLabel(q.startsAt)}, from ${timeLabel(q.startsAt)}` : `${dayLabel(q.startsAt)}, ${timeLabel(q.startsAt)}`;
}

export const quoteUrl = (token: string) => `https://usetikka.com/qt/${token}`;

/** "Wedding makeup" → "wedding makeup" mid-sentence, leaving names and capitals like "BBQ" alone. */
function lower(s: string): string {
  return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

/** The owner's WhatsApp message with the quote: their voice, the total, what holds the date, the link last. */
export function quoteMessage(business: string, q: Pick<Quote, "firstName" | "title" | "startsAt" | "wholeDay" | "totalKobo" | "depositKobo" | "validUntil" | "token"> & { parts?: QuotePart[] }): string {
  const parts = q.parts ?? [];
  const rest = parts.length
    ? ` Then ${parts.map((p) => `${naira(p.kobo / 100)} by ${dueLabel(p.due)}`).join(parts.length > 2 ? ", " : " and ")}.`
    : " The rest is paid on the day.";
  const hold = q.depositKobo > 0
    ? ` To hold the date, pay ${naira(q.depositKobo / 100)}.${rest}`
    : "";
  return `Hi ${q.firstName}, it's ${business}. Here's your price for your ${lower(q.title)} on ${dayLabel(q.startsAt)}: ${naira(q.totalKobo / 100)}.${hold} This price is good until ${dayLabel(q.validUntil)}. See everything here: ${quoteUrl(q.token)}`;
}

export const QUOTE_STATUS_TEXT: Record<QuoteStatus, string> = {
  waiting: "Waiting for them",
  paying: "Paying now",
  booked: "Booked",
  ended: "Price ended",
  cancelled: "Cancelled",
};

/** Waiting and paying first (they need the owner), then booked, then the rest; newest first within. */
export function sortQuotes(list: Quote[]): Quote[] {
  const rank: Record<QuoteStatus, number> = { paying: 0, waiting: 1, booked: 2, ended: 3, cancelled: 4 };
  return [...list].sort((a, b) => rank[a.status] - rank[b.status] || b.createdAt.localeCompare(a.createdAt));
}
