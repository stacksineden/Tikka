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
// Ordinary repeat visits, Follow up (free for everyone) and walk-ins are never claimed. Money is what
// the owner recorded for those visits (Take payment, What did they spend?), never an estimate.

import { watParts } from "./bookings";
import { phoneKey, type Client, type ClientVisit } from "./clients";
import type { LoyaltyReferral, LoyaltyUse } from "./loyalty";
import { naira } from "./format";

const DAY = 86_400_000;
/** A friend recorded by the owner ("Who sent them?") can be marked up to 2 hours after they came in. */
const REFERRAL_SLACK = 2 * 60 * 60 * 1000;

export type PlusValueKind = "friend" | "drop" | "loyalty";

export interface PlusValueGroup {
  kind: PlusValueKind;
  /** Different customers. */
  people: number;
  visits: number;
  /** What the owner recorded for those visits. */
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

export function plusValue(input: { clients: Client[]; uses: LoyaltyUse[]; referrals: LoyaltyReferral[]; since: Date; now: Date }): PlusValue {
  const from = input.since.getTime();
  const to = input.now.getTime();
  const inMonth = (at: string) => {
    const t = new Date(at).getTime();
    return t >= from && t <= to;
  };

  // Each customer's visits they came in for, by number.
  const visitsBy = new Map<string, ClientVisit[]>();
  for (const c of input.clients) {
    const p = phoneKey(c.phone);
    if (!p) continue;
    const list = c.history.filter(cameIn).sort((a, b) => a.at.localeCompare(b.at));
    if (list.length) visitsBy.set(p, [...(visitsBy.get(p) ?? []), ...list]);
  }
  const dayOf = (at: string) => watParts(at).day;

  // One claim per customer's day: the first kind that applies wins.
  const taken = new Map<string, { kind: PlusValueKind; phone: string; spentKobo: number }>();
  const take = (kind: PlusValueKind, phone: string, v: ClientVisit) => {
    if (!inMonth(v.at)) return;
    const key = `${phone}|${dayOf(v.at)}`;
    if (taken.has(key)) return;
    // Two visits the same day (a booking and a sale): the day's money together.
    const spent = (visitsBy.get(phone) ?? []).filter((x) => dayOf(x.at) === dayOf(v.at)).reduce((s, x) => s + x.paidKobo, 0);
    taken.set(key, { kind, phone, spentKobo: spent });
  };
  const visitOn = (phone: string, at: string) => (visitsBy.get(phone) ?? []).find((v) => dayOf(v.at) === dayOf(at));

  // 1. Bring a friend.
  for (const r of input.referrals) {
    const friend = phoneKey(r.friend);
    if (!friend) continue;
    const after = new Date(r.at).getTime() - REFERRAL_SLACK;
    const first = (visitsBy.get(friend) ?? []).find((v) => new Date(v.at).getTime() >= after);
    if (first) take("friend", friend, first);
  }
  for (const u of input.uses) {
    if (u.slot !== "friend" && u.slot !== "welcome") continue;
    const p = phoneKey(u.phone);
    const v = p ? visitOn(p, u.at) : undefined;
    if (p && v) take("friend", p, v);
  }

  // 2. Drops.
  for (const [phone, list] of visitsBy) for (const v of list) if (usedTikka(v)) take("drop", phone, v);

  // 3. The loyalty card.
  for (const u of input.uses) {
    if (u.slot !== "half" && u.slot !== "full") continue;
    const p = phoneKey(u.phone);
    const v = p ? visitOn(p, u.at) : undefined;
    if (p && v) take("loyalty", p, v);
  }

  const order: PlusValueKind[] = ["friend", "drop", "loyalty"];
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
  };
}

const people = (n: number) => `${n} ${n === 1 ? "customer" : "customers"}`;

/** One group in owners' words: "3 customers came in with a Tikka from your drop". */
export function groupLine(g: PlusValueGroup): string {
  if (g.kind === "friend") return `${people(g.people)} came in through Bring a friend`;
  if (g.kind === "drop") return `${people(g.people)} came in with a Tikka from your drop`;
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
export function timesLine(v: PlusValue, priceKobo: number | undefined): string | null {
  if (!priceKobo || v.spentKobo < 2 * priceKobo) return null;
  const x = Math.floor(v.spentKobo / priceKobo);
  return `That's ${x} times what a month of Tikka Plus costs.`;
}
