// Vendor circle, Bring a team (docs/VENDOR_CIRCLE.md, 23 Dec 2026). A business keeps a circle of people
// it trusts. On a quote it says who's on the job and what each gets; each says yes or no from their own
// link; the customer pays the business one price; the business pays each person and marks it. Tikka never
// holds or splits the money. Pure rules, mirrored by supabase/migrations/20261231850000_vendor_circle.sql;
// lib/circle-data.ts has the data. Amounts are kobo.

import { dayLabel, timeLabel } from "./bookings";
import { naira } from "./format";
import type { Quote } from "./quotes";

export interface CircleMember {
  id: string;
  name: string;
  /** "Gele", "Photos" */
  does: string;
  /** Owners only. */
  phone: string;
  /** Their own business on Tikka is connected, so booked jobs go on their calendar. */
  onTikka: boolean;
  /** They added themselves from the owner's circle link. */
  joinedAt?: string;
}

/** What the quote form sends. */
export interface TeamInput {
  memberId: string;
  kobo: number;
}

/** Someone on a job, as the lead sees them. */
export interface TeamRow {
  id: string;
  memberId: string;
  name: string;
  does: string;
  phone: string;
  kobo: number;
  token: string;
  askedAt?: string;
  answer?: "in" | "out";
  /** The lead opened WhatsApp to tell them it's booked. */
  toldAt?: string;
  paidAt?: string;
  onTikka: boolean;
}

/** Their own link: their job and amount only. */
export interface TeamJob {
  id: string;
  token: string;
  name: string;
  does: string;
  kobo: number;
  startsAt: string;
  wholeDay: boolean;
  minutes: number;
  place?: string;
  answer?: "in" | "out";
  removed: boolean;
  paidAt?: string;
  /** waiting: the customer hasn't booked yet; off: cancelled, or the price ran out. */
  job: "waiting" | "booked" | "off";
  past: boolean;
  /** The signed-in owner's business is this person's: calendar, clashes and Money. */
  mine: boolean;
  connected: boolean;
  canConnect: boolean;
  inMoney: boolean;
  clashes: number;
  /** The lead's invite code, for "Want your own booking page?". */
  ref?: string;
}

export const CIRCLE_LIMITS = { name: 30, does: 30, people: 50 } as const;
export const DOES_IDEAS = ["Gele", "Photos", "Video", "Nails", "Hair", "Makeup", "Lashes", "Henna", "Decor", "Cake", "Food", "MC", "DJ"] as const;

const DAY = 86_400_000;
const first = (s: string) => s.trim().split(/\s+/)[0];
/** "Ada", "Ada and Dayo", "Ada, Dayo and Femi" */
export const namesOf = (list: { name: string }[]) =>
  list.length < 2 ? (list[0] ? first(list[0].name) : "") : `${list.slice(0, -1).map((x) => first(x.name)).join(", ")} and ${first(list[list.length - 1].name)}`;

export const teamKobo = (team: { kobo: number }[]) => team.reduce((n, t) => n + t.kobo, 0);
/** The owner's own circle link: people join by themselves, before any job. */
export const circleUrl = (site: string, token: string) => `${site}/circle/${token}`;
/** For WhatsApp, to one person or a group. */
export const circleMessage = (business: string, url: string) =>
  `Hi! It's ${business}. I'm putting together the people I call when I have a job. Add your name and what you do here, so I can reach you when one comes: ${url}`;
export const JOINED_ALERT_URL = "/app/circle";
export const joinedAlertText = (v: { businessName: string; name: string; does: string }) => ({ title: `${first(v.name)} joined your circle · ${v.businessName}`, body: `${v.does}. You can bring them on your next job.` });
export const jobUrl = (site: string, token: string) => `${site}/job/${token}`;

/** When the job is now: the booking's time once there is one. */
export const jobStart = (q: Pick<Quote, "startsAt" | "job">) => q.job?.startsAt ?? q.startsAt;
export const jobWhen = (startsAt: string) => `${dayLabel(startsAt)}, ${timeLabel(startsAt)}`;

/** The one thing to do about each person, in order of the job. */
export type TeamStep = "ask" | "waiting" | "replace" | "in" | "tell" | "pay" | "paid";
export function teamStep(t: TeamRow, q: Pick<Quote, "status" | "startsAt" | "job">, now: Date): TeamStep {
  if (t.paidAt) return "paid";
  if (t.answer === "out") return "replace";
  if (!t.answer) return t.askedAt ? "waiting" : "ask";
  if (q.status !== "booked") return "in";
  if (Date.parse(jobStart(q)) <= now.getTime()) return "pay";
  return t.toldAt ? "in" : "tell";
}

export const teamReady = (team: TeamRow[]) => team.length > 0 && team.every((t) => t.answer === "in");

/** "Everyone is in", "1 of 2 said yes", "Dayo can't make it" */
export function teamLine(q: Pick<Quote, "status" | "startsAt" | "job"> & { team?: TeamRow[] }): string {
  const team = q.team ?? [];
  const out = team.filter((t) => t.answer === "out");
  if (out.length) return `${namesOf(out)} can't make it`;
  if (q.status === "booked" && team.length && team.every((t) => t.paidAt)) return "Everyone is paid";
  if (teamReady(team)) return team.length === 1 ? `${first(team[0].name)} is in` : "Everyone is in";
  if (team.every((t) => !t.askedAt && !t.answer)) return "Not asked yet";
  return `${team.filter((t) => t.answer === "in").length} of ${team.length} said yes`;
}

/** What's still for the team out of money already in: never the owner's to keep. */
export function teamOwed(quotes: Quote[]): { kobo: number; people: number; quoteId?: string } {
  let kobo = 0;
  let people = 0;
  let quoteId: string | undefined;
  for (const q of quotes) {
    if (q.status !== "booked" || !q.job) continue;
    const waiting = (q.team ?? []).filter((t) => !t.paidAt);
    const paidOut = teamKobo((q.team ?? []).filter((t) => t.paidAt));
    const mine = Math.min(teamKobo(waiting), Math.max(0, q.job.paidKobo - paidOut));
    if (mine <= 0) continue;
    kobo += mine;
    people += waiting.length;
    quoteId = quoteId === undefined ? q.id : "";
  }
  return { kobo, people, quoteId: quoteId || undefined };
}

/* ------------------------------------------------------------ messages, from the lead's own WhatsApp */

export function askMessage(business: string, t: Pick<TeamRow, "name" | "does">, startsAt: string, url: string): string {
  return `Hi ${first(t.name)}, it's ${business}. I have a job on ${dayLabel(startsAt)} and I'd love you on it for ${lower(t.does)}. Can you do it? See the details and tell me here: ${url}`;
}
export function bookedMessage(business: string, t: Pick<TeamRow, "name" | "does">, startsAt: string, url: string): string {
  return `Hi ${first(t.name)}, it's ${business}. ${dayLabel(startsAt)} is booked, so we're on. You're doing ${lower(t.does)}, from ${timeLabel(startsAt)}. Everything is here: ${url}`;
}
export function paidMessage(business: string, t: Pick<TeamRow, "name" | "kobo">, startsAt: string, url: string): string {
  return `Hi ${first(t.name)}, it's ${business}. I've sent you ${naira(t.kobo / 100)} for ${dayLabel(startsAt)}. Thank you for coming through! ${url}`;
}
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** The push to the lead when someone answers. */
export const TEAM_ALERT_URL = "/app/quotes";
export function answerAlertText(v: { businessName: string; name: string; does: string; answer: "in" | "out"; startsAt: string }): { title: string; body: string } {
  return v.answer === "in"
    ? { title: `${first(v.name)} is in · ${v.businessName}`, body: `${v.does}, ${jobWhen(v.startsAt)}.` }
    : { title: `${first(v.name)} can't make it · ${v.businessName}`, body: `${v.does}, ${jobWhen(v.startsAt)}. Tap to find someone else.` };
}

/* ------------------------------------------------------------ Things to do */

export interface TeamNudge {
  id: string;
  title: string;
  detail: string;
  href: string;
}

/** A quiet link is worth a nudge after this long. */
export const ANSWER_NUDGE_MS = DAY;

/** One job per quote, the most pressing: someone dropped out, the team is waiting for pay, or no answer yet. */
export function teamJobs(quotes: Quote[], now: Date): TeamNudge[] {
  const out: (TeamNudge & { rank: number; at: string })[] = [];
  for (const q of quotes) {
    const team = q.team ?? [];
    if (!team.length || !["waiting", "paying", "booked"].includes(q.status)) continue;
    const at = jobStart(q);
    const past = Date.parse(at) <= now.getTime();
    const href = `/app/quotes/${q.id}/team`;
    const gone = team.filter((t) => t.answer === "out" && !t.paidAt);
    const unpaid = team.filter((t) => t.answer === "in" && !t.paidAt);
    const quiet = team.filter((t) => !t.answer && t.askedAt && now.getTime() - Date.parse(t.askedAt) >= ANSWER_NUDGE_MS);
    const day = dayLabel(at);
    if (gone.length && !past) out.push({ rank: 0, at, id: `out:${q.id}`, href, title: `${namesOf(gone)} can't make it`, detail: `${gone.map((t) => t.does).join(", ")} for ${q.firstName} on ${day}. Find someone else.` });
    else if (q.status === "booked" && past && unpaid.length) out.push({ rank: 1, at, id: `pay:${q.id}`, href, title: `Pay your circle ${naira(teamKobo(unpaid) / 100)}`, detail: `${namesOf(unpaid)}, for ${q.firstName} on ${day}` });
    else if (quiet.length && !past) out.push({ rank: 2, at, id: `quiet:${q.id}`, href, title: `${namesOf(quiet)} ${quiet.length === 1 ? "hasn't" : "haven't"} answered`, detail: `For ${q.firstName} on ${day}. Ask again.` });
  }
  return out.sort((a, b) => a.rank - b.rank || a.at.localeCompare(b.at)).map(({ id, title, detail, href }) => ({ id, title, detail, href }));
}
