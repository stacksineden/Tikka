// Vendor circle, Pass a job (docs/VENDOR_CIRCLE.md, 23 Dec 2026). An owner who can't do a booking passes
// it to someone in their circle for a share they choose. That person says yes or no from their own link,
// never seeing who the customer is; then the customer agrees on their booking pass; only then does it
// move. The customer's price never changes. What they already paid stays with the first business, which
// keeps its share and sends on the rest. Tikka only writes down who owes whom. Pure rules, mirrored by
// supabase/migrations/20261231860000_pass_a_job.sql; lib/pass-job-data.ts has the data. Amounts are kobo.

import { dayLabel, timeLabel } from "./bookings";
import type { TeamNudge } from "./circle";
import { naira } from "./format";

export type PassState = "new" | "asked" | "declined" | "accepted" | "customer" | "refused" | "moved" | "cancelled" | "off";

export interface PassMoney {
  /** What the job costs the customer in all. */
  totalKobo: number;
  /** What the first business has already. */
  paidKobo: number;
  /** What the first business keeps for passing it. */
  shareKobo: number;
  /** Above 0: the first business sends it on. Below 0: the new person sends it back. */
  owedKobo: number;
  /** What the customer still pays, now to the new person. */
  leftKobo: number;
}

export function passMoney(totalKobo: number, paidKobo: number, percent: number): PassMoney {
  const shareKobo = Math.round((totalKobo * percent) / 10_000) * 100;
  return { totalKobo, paidKobo, shareKobo, owedKobo: paidKobo - shareKobo, leftKobo: Math.max(0, totalKobo - paidKobo) };
}

/** A job the owner is passing, as only they see it. */
export interface JobPass extends PassMoney {
  id: string;
  bookingId: string;
  memberId: string;
  name: string;
  does: string;
  phone: string;
  percent: number;
  token: string;
  onTikka: boolean;
  state: PassState;
  askedAt?: string;
  customerAskedAt?: string;
  movedAt?: string;
  settledAt?: string;
  firstName: string;
  customerPhone: string;
  service: string;
  startsAt: string;
  wholeDay: boolean;
  /** The customer's booking pass, where they agree. */
  viewToken: string;
}

/** The new person's own link. */
export interface PassedJob extends PassMoney {
  id: string;
  token: string;
  name: string;
  percent: number;
  state: PassState;
  answer?: "in" | "out";
  service: string;
  detail?: string;
  minutes: number;
  startsAt: string;
  wholeDay: boolean;
  /** At the customer's place; otherwise at theirs. */
  home: boolean;
  /** The area only, until the customer agrees. */
  place?: string;
  workLink?: string;
  area?: string;
  settledAt?: string;
  mine: boolean;
  connected: boolean;
  canConnect: boolean;
  inMoney: boolean;
  onCalendar: boolean;
  clashes: number;
  ref?: string;
  /** Only once the customer has agreed. */
  customer?: { name: string; phone: string };
}

/** What the customer sees on their booking pass. */
export interface PassOffer {
  state: "ask" | "refused" | "moved";
  name: string;
  home: boolean;
  workLink?: string;
  area?: string;
  slug?: string;
  phone?: string;
  newToken?: string;
  totalKobo: number;
  paidKobo: number;
  leftKobo: number;
}

export const SHARES = [0, 5, 10, 15, 20] as const;
export const MAX_SHARE = 50;

const n = (kobo: number) => naira(kobo / 100);
const first = (s: string) => s.trim().split(/\s+/)[0];

/** "@adaglam", "instagram.com/adaglam" or a full link, as a safe https link; null when it isn't one. */
export function workLink(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^@?[a-z0-9._]{2,30}$/i.test(t) && (t.startsWith("@") || !/\.[a-z]{2,}$/i.test(t))) return `https://instagram.com/${t.replace(/^@/, "")}`;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return null;
    u.protocol = "https:";
    const out = u.toString();
    return out.length <= 190 ? out : null;
  } catch {
    return null;
  }
}
/** "instagram.com/adaglam" */
export const linkLabel = (url: string) => url.replace(/^https:\/\/(www\.)?/, "").replace(/[/?].*$/, (m) => (m.length > 1 ? m.split("?")[0].replace(/\/$/, "") : ""));

/** Who pays whom, in the owner's words. */
export function owedLine(p: PassMoney & { name: string }): string {
  const who = first(p.name);
  if (p.owedKobo > 0) return `You send ${who} ${n(p.owedKobo)}`;
  if (p.owedKobo < 0) return `${who} sends you ${n(-p.owedKobo)}`;
  return "Nothing to send each other";
}

/** On the Calendar card: "Ada is thinking about it". Null when the booking is just the owner's. */
export function passLine(p: JobPass): string | null {
  const who = first(p.name);
  const them = first(p.firstName);
  switch (p.state) {
    case "new":
      return `Passing to ${who}. Not asked yet`;
    case "asked":
      return `Passing to ${who}. Waiting for an answer`;
    case "declined":
      return `${who} can't take it`;
    case "accepted":
      return `${who} said yes. Now ask ${them}`;
    case "customer":
      return `${who} said yes. Waiting for ${them}`;
    case "refused":
      return `${them} wants to stay with you`;
    default:
      return null;
  }
}

/* ------------------------------------------------------------ messages, from the owner's own WhatsApp */

export function askPassMessage(business: string, p: Pick<JobPass, "name" | "service" | "startsAt">, url: string): string {
  return `Hi ${first(p.name)}, it's ${business}. I have a ${low(p.service)} job on ${dayLabel(p.startsAt)} at ${timeLabel(p.startsAt)} that I can't do. Would you like to take it? The price and everything are here: ${url}`;
}
export function askCustomerMessage(business: string, p: Pick<JobPass, "name" | "firstName" | "service" | "startsAt">, url: string): string {
  const who = first(p.name);
  return `Hi ${first(p.firstName)}, it's ${business}. I'm so sorry, I can't do your ${low(p.service)} on ${dayLabel(p.startsAt)} myself. I trust ${who} to do it for you: same time, same price. Please see ${who}'s work and tell me if you're happy with it: ${url}`;
}
export function movedToMessage(business: string, p: Pick<JobPass, "name" | "firstName" | "service" | "startsAt">, url: string): string {
  return `Hi ${first(p.name)}, it's ${business}. ${first(p.firstName)} is happy, so the ${low(p.service)} on ${dayLabel(p.startsAt)} is yours. Their number and everything are here: ${url}`;
}
export function sentMessage(business: string, p: Pick<JobPass, "name" | "firstName" | "owedKobo">, url: string): string {
  return `Hi ${first(p.name)}, it's ${business}. I've sent you ${n(p.owedKobo)} from ${first(p.firstName)}'s deposit. Thank you for coming through! ${url}`;
}
export function askShareMessage(business: string, p: Pick<JobPass, "name" | "firstName" | "owedKobo">): string {
  return `Hi ${first(p.name)}, it's ${business}. For ${first(p.firstName)}'s job I passed to you, please send me the ${n(-p.owedKobo)} we agreed. Thank you!`;
}
export const low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** The push to the owner when either of them answers. */
export function passAlertText(v: { businessName: string; name: string; customer: string; service: string; startsAt: string; state: PassState }): { title: string; body: string } | null {
  const who = first(v.name);
  const what = `${v.service}, ${dayLabel(v.startsAt)}.`;
  const t = (title: string, next: string) => ({ title: `${title} · ${v.businessName}`, body: `${what} ${next}` });
  if (v.state === "accepted") return t(`${who} will take it`, `Tap to ask ${v.customer}.`);
  if (v.state === "declined") return t(`${who} can't take it`, "Tap to choose someone else.");
  if (v.state === "moved") return t(`${v.customer} is happy with ${who}`, `It's ${who}'s job now.`);
  if (v.state === "refused") return t(`${v.customer} wants to stay with you`, "It's still on your calendar.");
  return null;
}

/* ------------------------------------------------------------ Things to do */

/** Quiet this long is worth a nudge: a day, or 3 hours when the job is within 2 days. */
const quiet = (at: string | undefined, startsAt: string, now: Date) =>
  !!at && now.getTime() - Date.parse(at) >= (Date.parse(startsAt) - now.getTime() < 2 * 86_400_000 ? 3 : 24) * 3_600_000;

export const passHref = (bookingId: string) => `/app/bookings/pass/${bookingId}`;

export function passJobs(passes: JobPass[], now: Date): TeamNudge[] {
  const out: (TeamNudge & { rank: number; at: string })[] = [];
  for (const p of passes) {
    const who = first(p.name);
    const them = first(p.firstName);
    const day = dayLabel(p.startsAt);
    const job = `${them}'s ${low(p.service)} on ${day}`;
    const add = (rank: number, k: string, title: string, detail: string) => out.push({ rank, at: p.startsAt, id: `pass-${k}:${p.id}`, href: passHref(p.bookingId), title, detail });
    if (p.state === "declined") add(0, "no", `${who} can't take the job`, `${job}. Choose someone else.`);
    else if (p.state === "refused") add(0, "stay", `${them} wants to stay with you`, `${job}. Keep it, or suggest someone else.`);
    else if (p.state === "accepted") add(0, "yes", `${who} will take the job`, `Now ask ${them} if it's okay. ${job}.`);
    else if (p.state === "asked" && quiet(p.askedAt, p.startsAt, now)) add(2, "quiet", `${who} hasn't answered`, `${job}. Ask again, or choose someone else.`);
    else if (p.state === "customer" && quiet(p.customerAskedAt, p.startsAt, now)) add(2, "wait", `${them} hasn't answered`, `About ${who} doing the ${low(p.service)} on ${day}. Ask again.`);
    else if (p.state === "moved" && !p.settledAt && p.owedKobo > 0) add(1, "send", `Send ${who} ${n(p.owedKobo)}`, `From what ${them} paid you. Then mark it.`);
    else if (p.state === "moved" && !p.settledAt && p.owedKobo < 0 && Date.parse(p.startsAt) <= now.getTime()) add(1, "get", `${who} owes you ${n(-p.owedKobo)}`, `Your share of ${job}.`);
  }
  return out.sort((a, b) => a.rank - b.rank || a.at.localeCompare(b.at)).map(({ id, title, detail, href }) => ({ id, title, detail, href }));
}

/** Money in that has to be sent on: never the owner's to keep. */
export function passOwed(passes: JobPass[]): { kobo: number; people: number; href?: string } {
  const list = passes.filter((p) => p.state === "moved" && !p.settledAt && p.owedKobo > 0);
  return { kobo: list.reduce((k, p) => k + p.owedKobo, 0), people: new Set(list.map((p) => p.memberId)).size, href: list.length === 1 ? passHref(list[0].bookingId) : undefined };
}
