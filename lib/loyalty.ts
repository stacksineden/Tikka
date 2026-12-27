// The loyalty card (Tikka Plus; supabase/migrations/20261231210000_loyalty.sql, prototype
// design/prototypes/loyalty.html). Pure, so the owner's screens, Take payment, the card page and the
// tests agree. Amounts are kobo.
//
// - The customer's WhatsApp number is their card: everyone in the client book has one.
// - Visits fill it: one stamp per WAT day with money in from a visit (at least the owner's minimum),
//   counted from the client book's history (a visit where a reward was used always counts).
// - Up to two rewards a card: halfway (optional) and full. A reward is for the visit that reaches its
//   circle, so it's "ready" once the visit before it is stamped; it waits 90 days.
// - A full card starts again by itself. A gap of more than 12 months between visits starts a new
//   card (stamps last 12 months).
// - A friend they bring who's new to the business, and comes in and pays, earns them a thank-you of
//   its own (not a stamp). One per friend, at most 3 waiting, each for 90 days.
// - When Plus ends, visits after it don't count; rewards already waiting can still be used.

import { watParts } from "./bookings";
import type { Client, ClientVisit } from "./clients";
import { naira } from "./format";

export type LoyaltyReward =
  | { kind: "service"; serviceId: string; name: string; priceKobo: number }
  | { kind: "amount"; kobo: number }
  | { kind: "percent"; percent: number }
  /** In the owner's own words ("Free photoshoot", "Free meal"); given at the visit, nothing off the bill. */
  | { kind: "own"; text: string };

export interface LoyaltyProgram {
  on: boolean;
  size: number;
  half: LoyaltyReward | null;
  full: LoyaltyReward;
  friend: LoyaltyReward | null;
  minKobo: number;
  countPast: boolean;
  startedAt: string;
  countFrom: string;
}

/** half / full: the loyalty card; friend: the thank-you for a friend they brought; welcome: a brought friend's own reward (Bring a friend); birthday: once a year, card is the birthday's year (lib/birthdays.ts). */
export type LoyaltySlot = "half" | "full" | "friend" | "welcome" | "birthday";

export interface LoyaltyUse {
  phone: string;
  slot: LoyaltySlot;
  card?: number;
  referralId?: string;
  label: string;
  valueKobo: number;
  at: string;
}

export interface LoyaltyReferral {
  id: string;
  referrer: string;
  friend: string;
  friendName: string;
  at: string;
}

/** A reward waiting to be used at Take payment. */
export interface ReadyReward {
  slot: LoyaltySlot;
  /** half / full: which card it belongs to. */
  card?: number;
  /** friend: the friend it thanks them for. */
  referralId?: string;
  friendName?: string;
  reward: LoyaltyReward;
  label: string;
  /** Usable until (90 days from when it became ready). */
  until: string;
}

export interface LoyaltyState {
  /** Which card they're on (1, 2, …) and how many visits are on it. */
  card: number;
  onCard: number;
  size: number;
  halfAt: number | null;
  /** The halfway reward on this card: used, passed (not used before it ran out or before the card started), or still ahead/ready. */
  halfUsed: boolean;
  /** Every visit that counted, ever (the "Regular · 14 visits" line). */
  total: number;
  /** Friends they brought who came in. */
  friends: number;
  ready: ReadyReward[];
  /** Friends who booked through their link and haven't come in yet. */
  invited: string[];
  /** The visits on this card, newest first: day and what it was. */
  visits: { at: string; title: string }[];
}

export const LOYALTY_SIZES = [4, 5, 6, 8, 10] as const;
export const REWARD_DAYS = 90;
export const FRIEND_WAITING_MAX = 3;
const DAY = 86_400_000;
const STAMP_GAP_DAYS = 365;

/** The halfway circle: 3 of 6, 3 of 5, 4 of 8, 5 of 10. */
export const halfAt = (size: number) => Math.ceil(size / 2);

/** "Free pedicure", "₦2,000 off any service", "20% off any service": money off always says what it's off. */
export function rewardLabel(r: LoyaltyReward): string {
  if (r.kind === "service") return freeService(r.name);
  if (r.kind === "own") return r.text.trim();
  return `${rewardShort(r)} any service`;
}

const freeService = (name: string) => `Free ${name.trim().charAt(0).toLowerCase()}${name.trim().slice(1)}`;

/** The short form for small spaces (under a circle on the card): "Free pedicure", "₦2,000 off", "20% off". */
export function rewardShort(r: LoyaltyReward): string {
  if (r.kind === "service") return freeService(r.name);
  if (r.kind === "own") return r.text.trim();
  if (r.kind === "amount") return `${naira(r.kobo / 100)} off`;
  return `${r.percent}% off`;
}

/** What a reward takes off a bill of this size (never more than the bill). */
export function rewardValue(r: LoyaltyReward, billKobo: number): number {
  const bill = Math.max(0, Math.round(billKobo));
  if (r.kind === "service") return Math.min(r.priceKobo, bill);
  if (r.kind === "amount") return Math.min(r.kobo, bill);
  if (r.kind === "own") return 0;
  return Math.min(bill, Math.round((bill * r.percent) / 100 / 100) * 100);
}

/** All the rewards ticked at once: in order, each on what's left. */
export function rewardsOff(rewards: LoyaltyReward[], billKobo: number): number {
  let left = Math.max(0, Math.round(billKobo));
  let off = 0;
  for (const r of rewards) {
    const v = rewardValue(r, left);
    off += v;
    left -= v;
  }
  return off;
}

const COUNTS: ClientVisit["status"][] = ["came", "paid", "used"];

/** The visits that count, one per WAT day, oldest first. */
export function countedVisits(history: ClientVisit[], program: Pick<LoyaltyProgram, "minKobo" | "countFrom">, opts: { now: Date; usedDays?: Set<string>; stopAt?: string }): { at: string; day: string; title: string }[] {
  // Counting starts on the day (WAT) of countFrom, not its minute: a past visit saved at noon on
  // that day still counts (Debby's 10 Jun visit missed a card counting from 10 Jun, 10pm).
  const fromDay = watParts(program.countFrom).day;
  const stop = opts.stopAt ? new Date(opts.stopAt).getTime() : Infinity;
  const min = Math.max(1, program.minKobo);
  const byDay = new Map<string, { at: string; day: string; title: string }>();
  for (const h of history) {
    const t = new Date(h.at).getTime();
    // A payment link paid towards a booking is money for that visit, not a visit of its own.
    if (h.towards) continue;
    if (!COUNTS.includes(h.status) || t > opts.now.getTime() || watParts(h.at).day < fromDay || t > stop) continue;
    // Only a paid-in-full visit stamps: nothing still owed (decided 6 Dec 2026). Paying the rest later stamps it on the visit's day.
    if (h.owedKobo > 0 || h.settled === false) continue;
    const day = watParts(h.at).day;
    // A past visit the owner added without an amount stamps when the card has no minimum spend.
    const noAmountNeeded = h.kind === "past" && program.minKobo <= 0;
    // A visit from a prepaid package was paid for when they bought it.
    if (h.paidKobo < min && !noAmountNeeded && h.pkg !== "visit" && !opts.usedDays?.has(day)) continue;
    const seen = byDay.get(day);
    if (!seen || h.at < seen.at) byDay.set(day, { at: h.at, day, title: seen ? seen.title : h.title });
  }
  return [...byDay.values()].sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Thank-yous for friends a customer brought (Bring a friend): earned when the friend's first paid visit
 * counts, after they were brought; at most 3 waiting at any moment; each for 90 days; once each.
 */
export function friendThanksFor(input: {
  phone: string | undefined;
  thanks: LoyaltyReward | null;
  uses: LoyaltyUse[];
  referrals: LoyaltyReferral[];
  friendVisits: Record<string, string | undefined>;
  now: Date;
  stopAt?: string;
}): { ready: ReadyReward[]; friends: number; invited: string[] } {
  const { phone, now } = input;
  const mine = input.uses.filter((u) => u.phone === phone);
  const mineRefs = input.referrals.filter((r) => r.referrer === phone);
  const earned = mineRefs
    .map((r) => ({ r, at: input.friendVisits[r.friend] }))
    .filter((x): x is { r: LoyaltyReferral; at: string } => !!x.at && x.at >= x.r.at && (!input.stopAt || x.at <= input.stopAt))
    .sort((a, b) => a.at.localeCompare(b.at));
  const friendUse = (id: string) => mine.find((u) => u.slot === "friend" && u.referralId === id);
  const kept: { r: LoyaltyReferral; at: string }[] = [];
  for (const e of earned) {
    const t = new Date(e.at).getTime();
    const waiting = kept.filter((k) => {
      const u = friendUse(k.r.id);
      return (!u || new Date(u.at).getTime() > t) && new Date(k.at).getTime() + REWARD_DAYS * DAY > t;
    }).length;
    if (waiting < FRIEND_WAITING_MAX) kept.push(e);
  }
  const ready: ReadyReward[] = [];
  if (input.thanks) {
    for (const k of kept) {
      const until = new Date(k.at).getTime() + REWARD_DAYS * DAY;
      if (friendUse(k.r.id) || until <= now.getTime()) continue;
      ready.push({ slot: "friend", referralId: k.r.id, friendName: k.r.friendName, reward: input.thanks, label: rewardLabel(input.thanks), until: new Date(until).toISOString() });
    }
  }
  return { ready, friends: earned.length, invited: mineRefs.filter((r) => !input.friendVisits[r.friend]).map((r) => r.friendName) };
}

export function loyaltyFor(input: {
  client: Pick<Client, "phone" | "history">;
  program: LoyaltyProgram;
  uses: LoyaltyUse[];
  referrals: LoyaltyReferral[];
  /** The first counted visit of each friend's number, after they were brought (from their own client record). */
  friendVisits: Record<string, string | undefined>;
  now: Date;
  /** When Plus ended (visits after it don't count). */
  stopAt?: string;
}): LoyaltyState {
  const { program, now } = input;
  const phone = input.client.phone;
  const mine = input.uses.filter((u) => u.phone === phone);
  const usedDays = new Set(mine.map((u) => watParts(u.at).day));
  const visits = countedVisits(input.client.history, program, { now, usedDays, stopAt: input.stopAt });
  const size = program.size;
  const half = program.half ? halfAt(size) : null;
  const started = new Date(program.startedAt).getTime();
  const used = (slot: LoyaltySlot, card: number) => mine.some((u) => u.slot === slot && u.card === card);

  type Pending = { slot: "half" | "full"; card: number; since: number; raw: number };
  const pending: Pending[] = [];
  let card = 1;
  let on = 0;
  let last: number | null = null;
  let onCardVisits: { at: string; title: string }[] = [];
  for (const v of visits) {
    const t = new Date(v.at).getTime();
    if (last !== null && t - last > STAMP_GAP_DAYS * DAY && on > 0) {
      card++;
      on = 0;
      onCardVisits = [];
    }
    // A circle they passed before the card was turned on still gives its reward, ready from the start
    // for 90 days (decided 10 Dec 2026: regulars like Debby keep the photoshoot their visits earned).
    on++;
    onCardVisits.push({ at: v.at, title: v.title });
    if (half !== null && on === half - 1) pending.push({ slot: "half", card, since: Math.max(t, started), raw: t });
    if (on === size - 1) pending.push({ slot: "full", card, since: Math.max(t, started), raw: t });
    if (on === size) {
      card++;
      on = 0;
      onCardVisits = [];
    }
    last = t;
  }
  // A stamp gap: a card left alone for 12 months starts again (shown at zero).
  if (last !== null && now.getTime() - last > STAMP_GAP_DAYS * DAY && on > 0) {
    card++;
    on = 0;
    onCardVisits = [];
  }

  const ready: ReadyReward[] = [];
  for (const p of pending) {
    const reward = p.slot === "half" ? program.half : program.full;
    if (!reward || used(p.slot, p.card)) continue;
    const until = p.since + REWARD_DAYS * DAY;
    if (until <= now.getTime()) continue;
    ready.push({ slot: p.slot, card: p.card, reward, label: rewardLabel(reward), until: new Date(until).toISOString() });
  }

  const fr = friendThanksFor({ phone, thanks: program.friend, uses: input.uses, referrals: input.referrals, friendVisits: input.friendVisits, now, stopAt: input.stopAt });
  ready.push(...fr.ready);
  const earned = { length: fr.friends };
  const invited = fr.invited;

  return {
    card,
    onCard: on,
    size,
    halfAt: half,
    halfUsed: half !== null && (used("half", card) || (on >= half && !ready.some((r) => r.slot === "half" && r.card === card))),
    total: visits.length,
    friends: earned.length,
    ready,
    invited,
    visits: onCardVisits.reverse(),
  };
}

/** The card's main line: "2 visits to a free pedicure", "Next visit: free nail art". */
/** A reward as it reads after "you get": "a free photoshoot", "₦2,000 off any service". */
export function rewardGets(label: string): string {
  const t = label.trim();
  if (/^free /i.test(t)) return `a free ${t.slice(5)}`;
  return /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/** The next reward and how many visits away: the halfway one first, if it's still ahead. */
function nextReward(s: LoyaltyState, program: Pick<LoyaltyProgram, "half" | "full">): { left: number; label: string } {
  const at = program.half && s.halfAt !== null && s.onCard < s.halfAt && !s.halfUsed ? s.halfAt : s.size;
  const r = at === s.size ? program.full : program.half!;
  return { left: Math.max(1, at - s.onCard), label: rewardLabel(r) };
}

/** "Next visit: a free photoshoot" or "4 more visits to a free photoshoot". */
export function nextLine(s: LoyaltyState, program: Pick<LoyaltyProgram, "half" | "full">): string {
  const n = nextReward(s, program);
  if (n.left <= 1) return `Next visit: ${rewardGets(n.label)}`;
  return `${n.left} more visits to ${rewardGets(n.label)}`;
}

/**
 * What the customer's own card says, by how far along they are (the second visit, phase 4): early on
 * it counts what's done ("2 stamps done already"), near the end what's left ("Only 2 more visits").
 * Owners' screens keep nextLine().
 */
export function cardLine(s: LoyaltyState, program: Pick<LoyaltyProgram, "half" | "full">): string {
  const n = nextReward(s, program);
  const gets = rewardGets(n.label);
  if (n.left <= 1) return `Just 1 more visit to ${gets}!`;
  if (n.left === 2) return `Only 2 more visits to ${gets}`;
  if (s.onCard >= 1 && s.onCard < n.left) return `${s.onCard} ${s.onCard === 1 ? "stamp" : "stamps"} done already. ${n.left} more visits to ${gets}`;
  return `${n.left} more visits to ${gets}`;
}

/** Card sizes that suit most businesses: a customer who comes every 4 to 6 weeks fills them inside the year. */
export const SUGGESTED_SIZES: readonly number[] = [4, 5, 6];

/**
 * Never step down (Haisley & Loewenstein): the halfway reward should be worth less than the full card.
 * Compares what can be compared (₦ with ₦, a priced service by its price, % with %); "own words"
 * rewards can't be, so no warning. `typicalKobo` prices a % reward (the business's middle price).
 */
export function halfStepsDown(half: LoyaltyReward | null, full: LoyaltyReward | null, typicalKobo = 0): boolean {
  if (!half || !full || half.kind === "own" || full.kind === "own") return false;
  if (half.kind === "percent" && full.kind === "percent") return half.percent >= full.percent;
  const worth = (r: LoyaltyReward) => (r.kind === "service" ? r.priceKobo : r.kind === "amount" ? r.kobo : r.kind === "percent" && typicalKobo > 0 ? Math.round((typicalKobo * r.percent) / 100) : null);
  const h = worth(half);
  const f = worth(full);
  return h !== null && f !== null && h >= f;
}

/** "3 stamps out of 6": plainer than "3 of 6". */
export function stampsText(s: Pick<LoyaltyState, "onCard" | "size">): string {
  return `${s.onCard} ${s.onCard === 1 ? "stamp" : "stamps"} out of ${s.size}`;
}

/** What the owner's confirmation says after Take payment: "Loyalty card: 3 stamps out of 6. A free photoshoot in 3 more visits." */
export function stampLine(s: LoyaltyState, program: Pick<LoyaltyProgram, "half" | "full">): string {
  if (s.onCard === 0 && s.total > 0) return `Loyalty card: card ${s.card - 1} is full. A new one starts.`;
  const n = nextReward(s, program);
  const gets = rewardGets(n.label);
  const cap = gets.charAt(0).toUpperCase() + gets.slice(1);
  return `Loyalty card: ${stampsText(s)}. ${n.left <= 1 ? `${cap} on their next visit.` : `${cap} in ${n.left} more visits.`}`;
}

/** What the card page shows (stored behind the card's token; never the number). */
export interface CardState {
  first_name: string;
  card: number;
  on_card: number;
  total: number;
  friends: number;
  half_used: boolean;
  ready: { slot: LoyaltySlot; label: string; until: string; friend?: string }[];
  invited: string[];
  visits: { at: string; title: string }[];
  since?: string;
}

export function cardState(name: string, s: LoyaltyState, since?: string): CardState {
  return {
    first_name: name.trim().split(/\s+/)[0]?.slice(0, 30) || "Customer",
    card: s.card,
    on_card: s.onCard,
    total: s.total,
    friends: s.friends,
    half_used: s.halfUsed,
    ready: s.ready.map((r) => ({ slot: r.slot, label: r.label, until: r.until, ...(r.friendName ? { friend: r.friendName.split(/\s+/)[0] } : {}) })),
    invited: s.invited.map((n) => n.split(/\s+/)[0]).slice(0, 5),
    visits: s.visits.slice(0, 10).map((v) => ({ at: v.at, title: v.title.slice(0, 60) })),
    since,
  };
}

/** The message the owner sends from their own WhatsApp: the card and how close they are. */
/**
 * The message the owner sends with the card, from their own WhatsApp. Clear before they open the
 * link: why they're getting it, that every visit is stamped, how many are on it already, what's
 * next and the big reward at the end.
 */
export function cardMessage(input: { name: string; business: string; state: LoyaltyState; program: Pick<LoyaltyProgram, "half" | "full" | "friend">; url: string; first?: boolean }): string {
  const first = input.name.trim().split(/\s+/)[0] || "there";
  const s = input.state;
  const p = input.program;
  const big = rewardGets(rewardLabel(p.full));
  const lines: string[] = [
    input.first
      ? `Hi ${first}! You've been so good to us at ${input.business}, so we made you a loyalty card.`
      : `Hi ${first}! Thank you for always coming to ${input.business}. Here's your loyalty card.`,
  ];
  const ready = s.ready.filter((r) => r.slot !== "friend");
  const friends = s.ready.filter((r) => r.slot === "friend");
  const visited = `You've visited us ${s.onCard === 1 ? "once" : `${s.onCard} times`} in the past 12 months, so ${s.onCard} ${s.onCard === 1 ? "stamp is" : "stamps are"} already on your card.`;
  if (s.onCard > 0) lines.push(input.first ? `Every visit gets a stamp. ${visited}` : visited);
  else if (s.total > 0) lines.push(`You filled your last card, so a new one has started. Every visit gets a stamp.`);
  else lines.push(`Every visit gets a stamp.`);
  if (ready.length) {
    const gets = ready.map((r) => rewardGets(r.label).replace(/^an? /, "")).join(" and ");
    const until = ready.map((r) => r.until).sort()[0];
    const by = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" }).format(new Date(until));
    lines.push(`Your ${gets} ${ready.length === 1 ? "is" : "are"} waiting for you. Come in any time from now to get it. It lasts until ${by}.`);
    // And what the next visits bring, when the full card is still ahead.
    if (!ready.some((r) => r.slot === "full") && s.onCard > 0 && s.onCard < s.size) {
      const left = s.size - s.onCard;
      lines.push(`${left} more ${left === 1 ? "visit" : "visits"} and you also get ${big}.`);
    }
  } else {
    const n = nextReward(s, p);
    const halfNext = n.label !== rewardLabel(p.full);
    const soon = n.left <= 1 ? `Your next visit gets you ${rewardGets(n.label)}` : `${n.left} more visits and you get ${rewardGets(n.label)}`;
    lines.push(halfNext ? `${soon}, and after ${s.size} visits, ${big}!` : `${soon}!`);
  }
  if (friends.length) lines.push(`Thank you for sending ${friends.map((r) => r.friendName ?? "a friend").join(" and ")}! You have ${friends.length === 1 ? rewardGets(friends[0].label) : `${friends.length} thank-yous`} waiting too.`);
  else if (p.friend) lines.push(`Bring a friend who's new to us and you get ${rewardGets(rewardLabel(p.friend))}.`);
  lines.push(`See your card: ${input.url}`);
  return lines.join("\n\n");
}

/** The friend's link: the business page with the card's token, so a booking from it is theirs. */
export const friendLink = (site: string, slug: string, token: string) => `${site}/${slug}?ref=${encodeURIComponent(token)}`;

/** Customers close to a reward (1 or 2 visits away), closest first: "Tell your regulars" and "Close to a reward". */
export function closeToReward<T extends { state: LoyaltyState }>(rows: T[]): T[] {
  return rows
    .filter((r) => r.state.total > 0)
    .map((r) => ({ r, away: awayFromReward(r.state) }))
    .sort((a, b) => a.away - b.away || b.r.state.total - a.r.state.total)
    .map((x) => x.r);
}

export function awayFromReward(s: LoyaltyState): number {
  if (s.ready.length) return 0;
  const half = s.halfAt !== null && s.onCard < s.halfAt && !s.halfUsed ? s.halfAt : null;
  return (half ?? s.size) - s.onCard;
}
