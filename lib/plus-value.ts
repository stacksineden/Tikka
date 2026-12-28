// "What Tikka Plus brought you this month" (15 Dec 2026): Tikka Plus is paid month by month with no
// auto-renew, so each month the owner needs to see what it did for them. Pure, worked out from the
// client book and the loyalty data each time; nothing is stored.
//
// It only counts visits Tikka Plus can honestly take credit for, each visit once (a customer's day),
// in this order:
//   1. Bring a friend: a friend's first visit after they were sent, and a customer's visit to use their
//      thank-you for a friend.
//   2. Drops: a visit where a Tikka was used (drops run with Tikka Plus).
//   3. The loyalty card: a visit where a halfway or full-card reward was used.
//   4. Prepaid packages: the money for each one, the day it was paid (its visits bring no new money).
//   5. Follow up (Tikka Plus since 22 Dec 2026, counted since 23 Dec): the first visit within 30 days of
//      a message the owner sent from it, only when they paid and hadn't already booked before the message.
// Ordinary repeat visits and walk-ins are never claimed. Money is what the owner recorded for those
// visits (Take payment, What did they spend?), never an estimate. Every visit counted is also a row
// (who, when, the action that brought it, how much), and the rows add up to the total.

import { watParts } from "./bookings";
import { phoneKey, type Client, type ClientVisit } from "./clients";
import type { LoyaltyReferral, LoyaltyUse } from "./loyalty";
import type { FollowUpMark } from "./follow-up";
import { naira, shortDate } from "./format";

const DAY = 86_400_000;
/** A friend recorded by the owner ("Who sent them?") can be marked up to 2 hours after they came in. */
const REFERRAL_SLACK = 2 * 60 * 60 * 1000;
/** A visit this long after a Follow up message still counts as brought by it. */
export const FOLLOW_UP_DAYS = 30;
/** Messages that bring someone in. Not "review" and "card" (they don't ask for a visit) or "started" (free for everyone). */
const BRINGS_BACK = new Set(["claimed", "expiring", "aftercare", "friend", "next_visit", "due", "back"]);

export type PlusValueKind = "friend" | "drop" | "loyalty" | "package" | "follow_up";

export interface PlusValueGroup {
  kind: PlusValueKind;
  /** Different customers. */
  people: number;
  visits: number;
  /** What the owner recorded for those visits. */
  spentKobo: number;
}

/** One visit Tikka Plus brought in. For the owner's own screens only: it names the customer. */
export interface PlusValueRow {
  kind: PlusValueKind;
  at: string;
  name: string;
  /** The action that brought them: "Used a Tikka from your drop: Free lashes". */
  how: string;
  spentKobo: number;
}

export interface PlusValue {
  /** The start of this month of Tikka Plus (ISO). */
  since: string;
  /** Only groups with at least one visit, in the order above. */
  groups: PlusValueGroup[];
  people: number;
  visits: number;
  spentKobo: number;
  /** Every visit counted, newest first; adds up to spentKobo. */
  rows: PlusValueRow[];
}

/**
 * The start of the current 30-day month of Tikka Plus, counting back from when it ends (mirrors
 * private.plus_month_start()). Null when Tikka Plus isn't on.
 */
export function plusMonthStart(until: string | undefined, now: Date): Date | null {
  if (!until) return null;
  const end = new Date(until).getTime();
  if (!(end > now.getTime())) return null;
  return new Date(end - 30 * DAY * Math.ceil((end - now.getTime()) / (30 * DAY)));
}

/** They came in on this visit (not booked, missed, cancelled, a payment towards another visit, or added by hand). */
const cameIn = (h: ClientVisit) => h.kind !== "past" && !h.towards && (h.status === "came" || h.status === "paid" || h.status === "used");
const usedTikka = (h: ClientVisit) => (h.kind === "tikka" && h.status === "used") || !!h.tikka?.used;

export function plusValue(input: {
  clients: Client[];
  uses: LoyaltyUse[];
  referrals: LoyaltyReferral[];
  /** Follow up's messages, and when Tikka Plus began: messages sent before it aren't its doing. */
  marks?: FollowUpMark[];
  plusFrom?: Date;
  since: Date;
  now: Date;
}): PlusValue {
  const from = input.since.getTime();
  const to = input.now.getTime();
  const inMonth = (at: string) => {
    const t = new Date(at).getTime();
    return t >= from && t <= to;
  };

  // Each customer's visits they came in for, by number.
  const visitsBy = new Map<string, ClientVisit[]>();
  const nameBy = new Map<string, string>();
  for (const c of input.clients) {
    const p = phoneKey(c.phone);
    if (!p) continue;
    if (!nameBy.get(p)) nameBy.set(p, c.name);
    const list = c.history.filter(cameIn).sort((a, b) => a.at.localeCompare(b.at));
    if (list.length) visitsBy.set(p, [...(visitsBy.get(p) ?? []), ...list]);
  }
  const dayOf = (at: string) => watParts(at).day;

  // One claim per customer's day: the first kind that applies wins.
  const taken = new Map<string, PlusValueRow & { phone: string }>();
  const spentOn = (phone: string, day: string) => (visitsBy.get(phone) ?? []).filter((x) => dayOf(x.at) === day).reduce((s, x) => s + x.paidKobo, 0);
  const take = (kind: PlusValueKind, phone: string, v: ClientVisit, how: string) => {
    if (!inMonth(v.at)) return;
    const key = `${phone}|${dayOf(v.at)}`;
    if (taken.has(key)) return;
    // Two visits the same day (a booking and a sale): the day's money together.
    taken.set(key, { kind, phone, at: v.at, name: nameBy.get(phone) || "A client", how, spentKobo: spentOn(phone, dayOf(v.at)) });
  };
  const visitOn = (phone: string, at: string) => (visitsBy.get(phone) ?? []).find((v) => dayOf(v.at) === dayOf(at));

  // 1. Bring a friend.
  for (const r of input.referrals) {
    const friend = phoneKey(r.friend);
    if (!friend) continue;
    const after = new Date(r.at).getTime() - REFERRAL_SLACK;
    const first = (visitsBy.get(friend) ?? []).find((v) => new Date(v.at).getTime() >= after);
    const sender = nameBy.get(phoneKey(r.referrer) ?? "");
    if (first) take("friend", friend, first, sender ? `${sender} sent them with Bring a friend` : "Sent by a friend with Bring a friend");
  }
  for (const u of input.uses) {
    if (u.slot !== "friend" && u.slot !== "welcome") continue;
    const p = phoneKey(u.phone);
    const v = p ? visitOn(p, u.at) : undefined;
    if (p && v) take("friend", p, v, u.slot === "welcome" ? `Used their Bring a friend welcome: ${u.label}` : `Used their thank-you for sending a friend: ${u.label}`);
  }

  // 2. Drops.
  for (const [phone, list] of visitsBy) for (const v of list) if (usedTikka(v)) take("drop", phone, v, `Used a Tikka from your offer: ${v.tikka?.reward ?? v.title.replace(/^Tikka: /, "")}`);

  // 3. The loyalty card.
  for (const u of input.uses) {
    if (u.slot !== "half" && u.slot !== "full") continue;
    const p = phoneKey(u.phone);
    const v = p ? visitOn(p, u.at) : undefined;
    if (p && v) take("loyalty", p, v, `Used their loyalty card reward: ${u.label}`);
  }

  // 4. Prepaid packages: only Tikka Plus sells them. The payment, on its own day; never also a visit.
  for (const c of input.clients) {
    const phone = phoneKey(c.phone);
    for (const h of c.history)
      if (phone && h.pkg === "bought" && h.paidKobo > 0 && inMonth(h.at))
        taken.set(`${phone}|package|${h.saleId ?? h.at}`, { kind: "package", phone, at: h.at, name: c.name || "A client", how: `Bought prepaid visits: ${h.title}`, spentKobo: h.paidKobo });
  }

  // 5. Follow up: the first visit after a message, within 30 days, paid, and not booked before the message.
  for (const m of input.marks ?? []) {
    if (m.skipped || !BRINGS_BACK.has(m.kind)) continue;
    const p = phoneKey(m.phone);
    const sent = new Date(m.at).getTime();
    if (!p || (input.plusFrom && sent < input.plusFrom.getTime())) continue;
    const list = visitsBy.get(p) ?? [];
    const first = list.find((v) => new Date(v.at).getTime() > sent);
    if (!first || new Date(first.at).getTime() > sent + FOLLOW_UP_DAYS * DAY) continue;
    const day = dayOf(first.at);
    if (list.some((v) => dayOf(v.at) === day && v.bookedAt && new Date(v.bookedAt).getTime() <= sent)) continue;
    if (spentOn(p, day) > 0) take("follow_up", p, first, `You messaged them on ${shortDate(m.at)}`);
  }

  const order: PlusValueKind[] = ["friend", "drop", "loyalty", "package", "follow_up"];
  const groups: PlusValueGroup[] = [];
  for (const kind of order) {
    const rows = [...taken.values()].filter((t) => t.kind === kind);
    if (!rows.length) continue;
    groups.push({ kind, people: new Set(rows.map((r) => r.phone)).size, visits: rows.length, spentKobo: rows.reduce((s, r) => s + r.spentKobo, 0) });
  }
  const all = [...taken.values()];
  return {
    since: input.since.toISOString(),
    groups,
    people: new Set(all.map((r) => r.phone)).size,
    visits: all.length,
    spentKobo: all.reduce((s, r) => s + r.spentKobo, 0),
    rows: all.sort((a, b) => b.at.localeCompare(a.at)).map(({ kind, at, name, how, spentKobo }) => ({ kind, at, name, how, spentKobo })),
  };
}

const people = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

/** One group in owners' words: "3 customers came in with a Tikka from your drop". */
export function groupLine(g: PlusValueGroup): string {
  if (g.kind === "friend") return `${people(g.people)} came in through Bring a friend`;
  if (g.kind === "drop") return `${people(g.people)} came in with a Tikka from your offer`;
  if (g.kind === "package") return `${people(g.people)} paid upfront for prepaid visits`;
  if (g.kind === "follow_up") return `${people(g.people)} came in after your message`;
  return `${people(g.people)} came back for their loyalty card reward`;
}

/**
 * The headline in two parts: the amount (when any was recorded) and who it came from.
 * "₦112,000" / "spent by 9 customers Tikka Plus brought in"; with no amounts, "9 customers" / "Tikka Plus brought in".
 */
export function headline(v: PlusValue): { big: string; small: string } {
  if (!v.visits) return { big: "Nothing yet", small: "this month of Tikka Plus" };
  if (v.spentKobo > 0) return { big: naira(v.spentKobo / 100), small: `spent by ${people(v.people)} Tikka Plus brought in` };
  return { big: people(v.people), small: "Tikka Plus brought in" };
}

/** "That's 4 times what Tikka Plus costs." Only when it's at least twice the price. */
export function timesLine(v: PlusValue, priceKobo: number | undefined, planName = "Tikka Plus"): string | null {
  if (!priceKobo || v.spentKobo < 2 * priceKobo) return null;
  const x = Math.floor(v.spentKobo / priceKobo);
  return `That's ${x} times what a month of ${planName} costs.`;
}
