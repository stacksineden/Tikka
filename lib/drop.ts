// The drop builder's rules (PRD B5, TECH_PLAN §4). Pure: shared by the builder, the server
// actions and the tests.

import { apportion } from "./deck";
import { count, naira, percent, shortDate } from "./format";
import { parseReward, sharesFor, type BounceBack, type DropTemplate, type Goal, type TemplateCategory } from "./templates";
import type { Finish, RewardType, Tier } from "./types";

export type MixId = "generous" | "balanced" | "mostly_thank_you" | "custom";
export type Eligibility = "once_per_drop" | "once_per_period" | "new_only";

export const MIXES: { id: Exclude<MixId, "custom">; label: string; pct: [number, number, number] }[] = [
  { id: "generous", label: "Generous", pct: [5, 25, 70] },
  // The large-drop shares; smaller drops get more Rare and Legendary (mixPct, sharesFor in lib/templates.ts).
  { id: "balanced", label: "Balanced", pct: [2, 10, 88] },
  { id: "mostly_thank_you", label: "Mostly thank-you", pct: [1, 4, 95] },
];

export const TIERS: Tier[] = ["legendary", "rare", "thank_you"];

export const REWARD_TYPES: { type: RewardType; label: string }[] = [
  { type: "percent_off", label: "% off" },
  { type: "naira_off", label: "₦ off" },
  { type: "free_item", label: "Free item" },
  { type: "perk", label: "Perk" },
  { type: "action", label: "Action card" },
];

export const THANK_YOU_SUGGESTIONS = ["Priority booking", "Free consultation", "Early access to our next drop"];

export interface DraftReward {
  id: string;
  tier: Tier;
  type: RewardType;
  /** % for percent_off, ₦ for naira_off. */
  value: number | null;
  /** "any service" for % / ₦ off; the item for free_item; the perk; the reward after an action. */
  what: string;
  /** Action cards only: what to do, e.g. "Follow @glowstudio on Instagram". */
  action: string;
  terms: string;
  count: number;
  /** ₦, when the reward needs a minimum spend. */
  minSpend: number | null;
  /** Needs a purchase (a minimum spend, or a free extra with a paid service). */
  requiresPurchase: boolean;
  /** Builder only: exactly what the owner typed in "What they get", spaces and all. */
  text?: string;
}

/** "Each Tikka lasts". */
export type Days = 7 | 14 | 30;
export const DAY_CHOICES: Days[] = [7, 14, 30];
/** "Open for": how long the drop runs. */
export type RunDays = 3 | 5 | 7;
export const RUN_CHOICES: RunDays[] = [3, 5, 7];
/** The nearest "Open for" choice that covers this many days; older, longer drops become 7. */
export function runDaysFor(days: number): RunDays {
  return RUN_CHOICES.find((d) => days <= d) ?? 7;
}

/**
 * Few places and a short time to claim (decided 24 Dec 2026): a drop is only worth hurrying for when
 * it's really limited. 50 is for big salons, under More options. Drops already out keep their size.
 */
export const PLACE_CHOICES = [10, 20, 30] as const;
export const DEFAULT_PLACES = 20;
export const MAX_PLACES = 50;
/** Days to leave between two drops. A suggestion, never a block. */
export const DROP_BREAK_DAYS = 14;
/** Drops published from here on can't be extended or topped up: "until Sunday" and "20 places" stay true. */
export const FIXED_ONCE_LIVE_FROM = "2026-12-25T00:00:00+01:00";

export function fixedOnceLive(d: { publishedAt?: string }): boolean {
  return !!d.publishedAt && Date.parse(d.publishedAt) >= Date.parse(FIXED_ONCE_LIVE_FROM);
}

/** The smallest number of places on offer that covers this many people. */
function placesFor(n: number): number {
  return PLACE_CHOICES.find((c) => n <= c) ?? MAX_PLACES;
}

export type AudienceBand = "under_300" | "300_1000" | "1000_5000" | "over_5000";
/**
 * The old audience answer (chips), kept for drafts saved before the number box and for the
 * `drops.audience_band` column (bandFor() files a number into one).
 */
export const AUDIENCE: { id: AudienceBand; label: string; suggest: number }[] = [
  { id: "under_300", label: "Under 300", suggest: 100 },
  { id: "300_1000", label: "300–1,000", suggest: 300 },
  { id: "1000_5000", label: "1,000–5,000", suggest: 500 },
  { id: "over_5000", label: "More than 5,000", suggest: 1000 },
];

export interface DraftBounceBack extends BounceBack {
  on: boolean;
}

export interface DropDraft {
  id?: string;
  goal: Goal;
  /** The ready-made offer it started from; none for "Make my own". */
  templateId?: string;
  name: string;
  total: number;
  startMode: "now" | "later";
  /** Local WAT date-time, "2026-10-21T09:00" (what <input type="datetime-local"> gives). */
  startsAt: string;
  endsAt: string;
  mix: MixId;
  rewards: DraftReward[];
  finish: Finish;
  eligibility: Eligibility;
  periodDays: number;
  newReservedPct: number;
  showOnMarketplace: boolean;
  marketplaceCap: number | null;
  /** "Open for": the end date follows the start. */
  durationDays: RunDays;
  /** "Each Tikka lasts": days after it's claimed, even past the drop's end. */
  validityDays: Days;
  /** Quiet-day drops: codes only work on these days (1 = Monday … 7 = Sunday). */
  validWeekdays: number[] | null;
  bounceBack: DraftBounceBack;
  /** "Check WhatsApp at the counter" (page-claim mode): on unless the owner turns it off. */
  counterCheck?: boolean;
  audienceBand: AudienceBand | null;
  /** "About how many people see your posts or status?" (the number box; saved in the draft). */
  audienceViews?: number | null;
  /** Drop-check warnings still showing at publish (set by the server). */
  ignoredWarnings: string[];
  copiedFrom?: string;
  /** One reward drops: what the card is called ("Bridal VIP"); empty means "Welcome" (docs/REWARD_CARD.md). */
  cardName?: string;
}

/** maxTotal is the most Tikkas in one drop without talking to Tikka (the paid level's max_cards, 1,000). */
/** reward and terms are what fits on the card's stub: two lines of reward, one line of terms. */
export const LIMITS = { name: 40, minTotal: 10, maxTotal: 1_000, maxDays: 30, reward: 44, terms: 60 } as const;

/* ------------------------------------------------------------- dates */

/** A WAT wall-clock string to an ISO instant ("…+01:00"). */
export function watToIso(local: string): string {
  return `${local}:00+01:00`;
}

/** An instant to the WAT wall-clock string a datetime-local input wants. */
export function isoToWat(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

function addDays(now: Date, days: number, hour: number): string {
  const wat = isoToWat(now.toISOString()).slice(0, 10);
  const d = new Date(`${wat}T00:00:00+01:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return `${isoToWat(d.toISOString()).slice(0, 10)}T${String(hour).padStart(2, "0")}:00`;
}

/* ----------------------------------------------------------- rewards */

let seq = 0;
export function newReward(tier: Tier, p: Partial<DraftReward> = {}): DraftReward {
  seq += 1;
  return {
    id: `r${Date.now().toString(36)}${seq}`,
    tier,
    type: tier === "thank_you" ? "perk" : tier === "legendary" ? "free_item" : "percent_off",
    value: tier === "rare" ? 20 : null,
    what: tier === "rare" ? "any service" : "",
    action: "",
    terms: "",
    count: 0,
    minSpend: null,
    requiresPurchase: tier === "rare",
    ...p,
  };
}

/** How the reward reads on the card and in "What's in this drop": "₦3,000 off any service over ₦10,000".
 *  The minimum spend is left out when the terms already say it ("With any service over ₦15,000"). */
export function rewardLabel(r: Pick<DraftReward, "type" | "value" | "what"> & { minSpend?: number | null; terms?: string }): string {
  const base = baseLabel(r);
  return r.minSpend && !/ over ₦/.test(base) && !/₦/.test(r.terms ?? "") ? `${base} over ${naira(r.minSpend)}` : base;
}

/** "10% off your next visit", "₦2,000 off your next visit over ₦8,000". */
export function bounceBackLabel(b: Pick<DraftBounceBack, "type" | "value" | "what" | "minSpend">): string {
  return rewardLabel(b);
}

/** "Free pedicure with any service": a free extra that still needs a paid service. */
export const WITH_PURCHASE = /\b(with any|with a|on any|when you book|over ₦|price of)\b/i;
/** Terms that ask for money ("When you pay ₦20,000", "With any paid service") make it need a purchase too. */
const TERMS_PURCHASE = /₦|\b(with any|with a|on any|when you (book|pay|spend|buy)|paid|price of)\b/i;

/** After an edit: does this reward still need a purchase? */
export function purchaseFor(r: Pick<DraftReward, "type" | "what" | "minSpend"> & { terms?: string }): boolean {
  return !!r.minSpend || r.type === "percent_off" || r.type === "naira_off" || WITH_PURCHASE.test(r.what) || TERMS_PURCHASE.test(r.terms ?? "");
}

/** The condition under a reward, as the owner types or picks it. Its words count too ("When you pay
 *  for makeup", "With any paid service"), so "needs a purchase" is worked out again each time. */
export function withTerms(r: DraftReward, terms: string): DraftReward {
  const next = { ...r, terms };
  return r.type === "action" ? next : { ...next, requiresPurchase: purchaseFor(next) };
}

/** "What they get" as the owner types it: "20% off any service", "₦5,000 off makeup", "Free lashes",
 *  "Priority booking". The words decide the type; the card shows them as typed. */
export function rewardFromText(r: DraftReward, text: string): DraftReward {
  const typed = text.replace(/\s+/g, " ").replace(/^ /, "").slice(0, LIMITS.reward);
  const words = typed.trim();
  const next: DraftReward =
    r.type === "action"
      ? { ...r, what: words, text: typed }
      : (() => {
          const p = parseReward(words);
          return { ...r, type: p.type, value: p.value, what: p.what, minSpend: p.minSpend, text: typed };
        })();
  return { ...next, requiresPurchase: purchaseFor(next) };
}

/** What the "What they get" field shows: what they typed, unless the reward was changed some other way. */
export function rewardText(r: DraftReward): string {
  if (r.text !== undefined && rewardLabel(rewardFromText(r, r.text)) === rewardLabel(r)) return r.text;
  return r.what.trim() || r.value ? rewardLabel(r) : "";
}

/** A ready-made reward written with its condition ("Free deep-conditioning treatment with any
 *  service") becomes the reward and its terms, so the card shows each in its own place. */
const CONDITION = /\s+((?:with any|with a|with your|on any|on your|when you)\b.*)$/i;
export function splitCondition(r: Pick<DraftReward, "type" | "what">): { what: string; terms: string } {
  const m = r.type === "free_item" || r.type === "perk" ? r.what.match(CONDITION) : null;
  if (!m || m.index === undefined) return { what: r.what, terms: "" };
  return { what: r.what.slice(0, m.index), terms: m[1].charAt(0).toUpperCase() + m[1].slice(1) };
}

/** % and ₦ off, and minimum spends, always need a purchase. */
export function needsPurchase(r: Pick<DraftReward, "type" | "minSpend" | "requiresPurchase"> & { terms?: string }): boolean {
  return r.requiresPurchase || !!r.minSpend || r.type === "percent_off" || r.type === "naira_off" || TERMS_PURCHASE.test(r.terms ?? "");
}

function baseLabel(r: Pick<DraftReward, "type" | "value" | "what">): string {
  const what = r.what.trim();
  switch (r.type) {
    case "percent_off":
      return `${r.value ?? "…"}% off ${what || "any service"}`;
    case "naira_off":
      return `${r.value ? naira(r.value) : "₦…"} off ${what || "any service"}`;
    case "free_item":
      return what ? (/^free\b/i.test(what) ? what : `Free ${what.charAt(0).toLowerCase()}${what.slice(1)}`) : "Free …";
    case "perk":
    case "action":
      return what || "…";
  }
}

export function tierCount(d: Pick<DropDraft, "rewards">, tier: Tier): number {
  return d.rewards.filter((r) => r.tier === tier).reduce((a, r) => a + r.count, 0);
}

/** Thank-you takes whatever legendary and rare leave. */
export function withThankYouFilled(d: DropDraft): DropDraft {
  const rest = Math.max(0, d.total - tierCount(d, "legendary") - tierCount(d, "rare"));
  let filled = false;
  const rewards = d.rewards.map((r) => {
    if (r.tier !== "thank_you") return r;
    if (filled) return { ...r, count: 0 };
    filled = true;
    return { ...r, count: rest };
  });
  return { ...d, rewards };
}

/** Tier counts for a quick-start mix; legendary and rare get at least 1 when the total allows. */
export function mixCounts(total: number, pct: [number, number, number]): [number, number, number] {
  let legendary = Math.round((total * pct[0]) / 100);
  let rare = Math.round((total * pct[1]) / 100);
  if (total >= 3) {
    legendary = Math.max(1, legendary);
    rare = Math.max(1, rare);
  }
  return [legendary, rare, Math.max(0, total - legendary - rare)];
}

/** Sets a tier's total, split across its rewards in their current proportions. */
export function setTierCount(d: DropDraft, tier: Tier, n: number): DropDraft {
  const inTier = d.rewards.filter((r) => r.tier === tier);
  if (inTier.length === 0) return d;
  const weights = inTier.map((r) => r.count);
  const split = apportion(n, weights.some((w) => w > 0) ? weights : inTier.map(() => 1));
  let i = 0;
  return { ...d, rewards: d.rewards.map((r) => (r.tier === tier ? { ...r, count: split[i++] } : r)) };
}

/** A mix's percentages for a drop of this size: "Balanced" follows the size (sharesFor), the others are fixed. */
export function mixPct(mix: Exclude<MixId, "custom">, total: number): [number, number, number] {
  if (mix === "balanced") return sharesFor(total);
  return MIXES.find((x) => x.id === mix)!.pct;
}

export function applyMix(d: DropDraft, mix: MixId): DropDraft {
  const m = MIXES.find((x) => x.id === mix);
  if (!m) return { ...d, mix };
  const [legendary, rare] = mixCounts(d.total, mixPct(m.id, d.total));
  return withThankYouFilled(setTierCount(setTierCount({ ...d, mix }, "legendary", legendary), "rare", rare));
}

/** When the total changes: keep the mix's percentages, or keep custom counts and refill thank-you. */
export function setTotal(d: DropDraft, total: number): DropDraft {
  const next = { ...d, total };
  return d.mix === "custom" ? withThankYouFilled(next) : applyMix(next, d.mix);
}

/** "600 Tikkas · 10 legendary (1.7%) · 50 rare (8.3%) · 540 thank-you (90%)" */
export function summary(d: DropDraft): string {
  const t = d.total;
  const part = (tier: Tier, label: string) => {
    const n = tierCount(d, tier);
    return `${count(n)} ${label} (${percent(n, t, 1)})`;
  };
  return [`${count(t)} Tikkas`, part("legendary", "legendary"), part("rare", "rare"), part("thank_you", "thank-you")].join(" · ");
}

/** "What's in this drop", legendary first, empty rewards left out. */
export function dropItems(d: DropDraft) {
  return TIERS.flatMap((tier) =>
    d.rewards.filter((r) => r.tier === tier && r.count > 0).map((r) => ({ tier, count: r.count, reward: rewardLabel(r) })),
  );
}

/* --------------------------------------------------------- the draft */

/**
 * The next-visit reward a new drop starts with: a free extra, never a percentage (research, 13 Dec
 * 2026: "10% off" on a ₦25,000 service is too small to bring anyone back, and a free extra feels
 * more generous than money off). The owner can type anything else.
 */
export const NEXT_VISIT_DEFAULTS: Partial<Record<TemplateCategory, string>> = {
  beauty_hair: "Free ₦3,000 add-on with your next visit",
  photography: "2 extra edited photos with your next shoot",
  spa_wellness: "Free head massage with your next treatment",
  fitness: "Free class for a friend with your next plan",
  fashion: "Free alterations on your next purchase",
  health_clinics: "Free blood pressure check with your next visit",
  education: "Free extra lesson with your next month",
};

function nextVisitFrom(text: string): DraftBounceBack {
  const r = parseReward(text);
  return { on: true, type: r.type, value: r.value, what: r.what, minSpend: r.minSpend, validityDays: 30 };
}

export const DEFAULT_BOUNCE_BACK: DraftBounceBack = nextVisitFrom("Free ₦3,000 add-on with your next visit");

/** The next-visit reward for a business's template category. */
export function defaultBounceBack(category?: TemplateCategory): DraftBounceBack {
  const text = category && NEXT_VISIT_DEFAULTS[category];
  return text ? nextVisitFrom(text) : { ...DEFAULT_BOUNCE_BACK };
}

export function blankDraft(now: Date, category?: TemplateCategory): DropDraft {
  const base: DropDraft = {
    goal: "new_customers",
    name: "",
    total: DEFAULT_PLACES,
    startMode: "now",
    startsAt: addDays(now, 1, 9),
    endsAt: addDays(now, 3, 21),
    mix: "balanced",
    rewards: [newReward("legendary"), newReward("rare"), newReward("thank_you", { what: "Priority booking" })],
    finish: "foil",
    eligibility: "new_only",
    periodDays: 30,
    newReservedPct: 70,
    showOnMarketplace: true,
    marketplaceCap: null,
    durationDays: 3,
    validityDays: 14,
    validWeekdays: null,
    bounceBack: defaultBounceBack(category),
    audienceBand: null,
    ignoredWarnings: [],
  };
  return applyMix(base, "balanced");
}

/** Categories where people plan a visit ahead (hair, events, clinics), so 7 days is often too short. */
const PLAN_AHEAD = new Set(["Beauty", "Photography", "Wellness", "Fashion", "Events", "Health"]);

/**
 * The builder's nudge when an owner picks 7 days in a category where people book ahead: a short
 * Tikka loses the customer whose hair isn't ready yet. Null otherwise.
 */
export function shortValidityHint(category: string, validityDays: number): string | null {
  return validityDays === 7 && PLAN_AHEAD.has(category) ? "Most clients book a week or two ahead. 14 days gives them time to come." : null;
}

/**
 * The size the builder suggests from how many people see the owner's posts: half of them,
 * rounded to the nearest 10, at least 20 and at most 1,000 (docs/REVENUE_PLAN.md item 3). A drop
 * that runs low ("12 of 40 left") gets people moving; "194 of 200 left" looks dead.
 */
export function suggestDropSize(views: number | null | undefined): number | null {
  if (!views || !Number.isFinite(views) || views <= 0) return null;
  return Math.min(LIMITS.maxTotal, Math.max(20, Math.round(views / 2 / 10) * 10));
}

/** Files the number into the old audience band, for the drops.audience_band column. */
export function bandFor(views: number | null | undefined): AudienceBand | null {
  if (!views || views <= 0) return null;
  return views < 300 ? "under_300" : views <= 1000 ? "300_1000" : views <= 5000 ? "1000_5000" : "over_5000";
}

/** The share kept for new customers that each goal starts with. */
export function reservedPctFor(goal: Goal): number {
  return goal === "new_customers" ? 70 : 0;
}

/**
 * Who can claim follows the goal: new customers only for "Get new customers". The share kept for
 * new customers does too: 70% for "Get new customers", none for the others, so past customers
 * aren't told "sold out" on a drop meant for them. Picking the same goal again keeps the owner's
 * own share from More options.
 */
export function withGoal(d: DropDraft, goal: Goal): DropDraft {
  return {
    ...d,
    goal,
    eligibility: goal === "new_customers" ? "new_only" : d.eligibility === "new_only" ? "once_per_drop" : d.eligibility,
    newReservedPct: goal === d.goal ? d.newReservedPct : reservedPctFor(goal),
    validWeekdays: goal === "quiet_days" ? (d.validWeekdays ?? [1, 2, 3]) : null,
  };
}

/** A ready-made offer: its rewards at 2/10/88 of the drop, its bounce-back, days and how long each Tikka lasts. */
export function draftFromTemplate(d: DropDraft, t: DropTemplate): DropDraft {
  const rewards = t.rewards.map((r) =>
    newReward(r.tier, { type: r.type, value: r.value, ...splitCondition(r), minSpend: r.minSpend, requiresPurchase: r.requiresPurchase }),
  );
  const next: DropDraft = {
    ...withGoal(d, t.goal),
    templateId: t.id,
    name: !d.name.trim() || d.templateId ? t.name : d.name,
    rewards,
    validityDays: 14,
    validWeekdays: t.goal === "quiet_days" ? t.validWeekdays : null,
    bounceBack: t.bounceBack ? { ...t.bounceBack, on: true } : { ...DEFAULT_BOUNCE_BACK },
  };
  return applyMix(next, "balanced");
}

/** "Make my own": the full tier editor, starting from a plain mix. */
export function ownOffer(d: DropDraft): DropDraft {
  const base = blankDraft(new Date());
  return applyMix({ ...d, templateId: undefined, rewards: base.rewards }, "balanced");
}

/** The end follows the start and "Drop runs for". */
export function withDuration(d: DropDraft, days: RunDays, now: Date): DropDraft {
  const start = d.startMode === "now" ? isoToWat(now.toISOString()) : d.startsAt;
  const startDate = new Date(watToIso(start || isoToWat(now.toISOString())));
  return { ...d, durationDays: days, endsAt: addDays(startDate, days, 21) };
}

/**
 * A draft from before the limits, or a copy of a bigger, longer drop, brought within them. Its own
 * numbers stay when they already fit.
 */
export function withinLimits(d: DropDraft, now: Date): DropDraft {
  const sized = d.total > MAX_PLACES ? setTotal(d, DEFAULT_PLACES) : d;
  const capped = sized.marketplaceCap && sized.marketplaceCap > sized.total ? { ...sized, marketplaceCap: null } : sized;
  const days = runDaysFor(capped.durationDays);
  return days === capped.durationDays ? capped : withDuration(capped, days, now);
}

/**
 * The last drop ended (or ends) less than two weeks before this one opens: the day to suggest
 * instead. Null when there's enough of a break.
 */
export function dropBreak(lastEndsAt: string | null | undefined, d: Pick<DropDraft, "startMode" | "startsAt">, now: Date): { startsAt: string; iso: string } | null {
  const last = lastEndsAt ? new Date(lastEndsAt) : null;
  if (!last || Number.isNaN(last.getTime())) return null;
  const start = d.startMode === "now" ? now : new Date(watToIso(d.startsAt));
  if (Number.isNaN(start.getTime()) || start.getTime() >= last.getTime() + (DROP_BREAK_DAYS - 1) * 86_400_000) return null;
  const startsAt = addDays(last, DROP_BREAK_DAYS, 9);
  return new Date(watToIso(startsAt)) > now ? { startsAt, iso: watToIso(startsAt) } : null;
}

/** "Run it again": same rewards and rules, fresh name and dates. */
export function copyDraft(from: DropDraft, now: Date, fromId: string): DropDraft {
  const fresh = blankDraft(now);
  return withinLimits({
    ...from,
    id: undefined,
    name: `${from.name} (again)`.slice(0, LIMITS.name),
    startMode: "now",
    startsAt: fresh.startsAt,
    endsAt: addDays(now, from.durationDays ?? 3, 21),
    rewards: from.rewards.map((r) => newReward(r.tier, { ...r, id: undefined })),
    ignoredWarnings: [],
    copiedFrom: fromId,
  }, now);
}

/* ---------------------------------------------------- builder steps */

/** The builder's screens. A ready-made offer shows its three cards on one screen ("cards");
 *  "Make my own" writes each tier on its own screen. */
export type Screen = "goal" | "offer" | "cards" | Tier | "when" | "review";

export function flowFor(own: boolean, one = false): Screen[] {
  if (own) return one ? ["goal", "offer", "thank_you", "when", "review"] : ["goal", "offer", "legendary", "rare", "thank_you", "when", "review"];
  return ["goal", "offer", "cards", "when", "review"];
}

/* ------------------------------------------------- one reward or mixed */

// "Mixed rewards" (Legendary, Rare and Thank-you) or "One reward" (everyone gets the same, sure thing;
// the second visit, phase 4, 14 Dec 2026). A sure offer works better for big-ticket services, where a
// few special cards can't carry the drop. One reward is simply a drop with only thank-you cards: the
// deck, the claim and the counter need nothing new. Never called a surprise or a wild card.

/** Every card is the same: no Legendary or Rare in it. */
export function isOneReward(d: Pick<DropDraft, "rewards">): boolean {
  return d.rewards.length > 0 && d.rewards.every((r) => r.tier === "thank_you");
}

/** Keeps the thank-you reward (the one most people come in for) and gives it to everyone. */
export function toOneReward(d: DropDraft): DropDraft {
  const keep = d.rewards.filter((r) => r.tier === "thank_you").slice(0, 1);
  return withThankYouFilled({ ...d, mix: "custom", rewards: keep.length ? keep : [newReward("thank_you", {})] });
}

/* ------------------------------------------------------ the card's name */
// The Print (docs/REWARD_CARD.md, built 20 Dec 2026): a one-reward card says its name where the tier
// used to be. Mirrors drops.card_name's check and private.card_name() (20261231650000_card_name.sql).

export const CARD_NAME_MAX = 20;
export const CARD_NAME_DEFAULT = "Welcome";
const CARD_NAME_BANNED = /(legendary|rare|\bwin|winner|luck|jackpot|odds|\bbet\b|stake|lottery|raffle|prize)/i;

/** Spaces squeezed, at most 20 characters; empty means the default. */
export function cleanCardName(name: string | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").slice(0, CARD_NAME_MAX);
}

/** What's wrong with the name, in the owner's words, or null. */
export function cardNameProblem(name: string | undefined): string | null {
  const n = cleanCardName(name);
  if (!n) return null;
  if (n.length < 2) return "Use at least 2 letters, or leave it empty for “Welcome”.";
  if (CARD_NAME_BANNED.test(n)) return "Pick other words. The card can't use tier names or words about chance.";
  return null;
}

/** The name the card shows: one-reward drops only (else the tier shows), the owner's or "Welcome". */
export function cardNameOf(d: { rewards: { tier: string }[]; cardName?: string }): string | undefined {
  if (!d.rewards.length || d.rewards.some((r) => r.tier !== "thank_you")) return undefined;
  const n = cleanCardName(d.cardName);
  return n && !cardNameProblem(n) ? n : CARD_NAME_DEFAULT;
}

/** Ideas under the name box, by trade. */
export function cardNameIdeas(category: string): string[] {
  const c = category.toLowerCase();
  const first = /makeup|beauty|gele|bridal|lash/.test(c) ? ["Bridal VIP"] : /photo|video|studio/.test(c) ? ["Studio VIP"] : [];
  return [...first, "Founding client", "VIP guest", "Friends & family"];
}

/** The price at which One reward is suggested: the business's middle priced service at ₦100,000 or more. */
export const ONE_REWARD_FROM_NAIRA = 100_000;
export function suggestOneReward(services: { price?: number | null; priceKind?: string }[]): boolean {
  const prices = services
    .filter((s) => s.priceKind !== "ask" && typeof s.price === "number" && s.price > 0)
    .map((s) => s.price as number)
    .sort((a, b) => a - b);
  if (!prices.length) return false;
  return prices[Math.floor((prices.length - 1) / 2)] >= ONE_REWARD_FROM_NAIRA;
}

/* -------------------------------------------------------- validation */

export type Errors = Partial<Record<string, string>>;

export function validateStep1(d: DropDraft, now: Date): Errors {
  const e: Errors = {};
  if (!d.name.trim()) e.name = "Name your drop, e.g. December Glow.";
  else if (d.name.trim().length > LIMITS.name) e.name = `Keep it under ${LIMITS.name} characters.`;
  if (!Number.isInteger(d.total) || d.total < LIMITS.minTotal) e.total = `A drop needs at least ${LIMITS.minTotal} Tikkas.`;
  else if (d.total > MAX_PLACES) e.total = `A drop can have up to ${MAX_PLACES} Tikkas. Fewer places get people moving.`;

  const start = d.startMode === "now" ? now : new Date(watToIso(d.startsAt));
  if (d.startMode === "later") {
    if (!d.startsAt || Number.isNaN(start.getTime())) e.startsAt = "Pick when it opens.";
    else if (start.getTime() < now.getTime() + 5 * 60_000) e.startsAt = "Pick a time in the future, or start now.";
  }
  const end = new Date(watToIso(d.endsAt));
  if (!d.endsAt || Number.isNaN(end.getTime())) e.endsAt = "Pick when it ends.";
  else if (end.getTime() < start.getTime() + 60 * 60_000) e.endsAt = "End it at least an hour after it opens.";
  // It closes at 9pm on the last day, so 7 days can be a little over 7 × 24 hours.
  else if (end.getTime() > start.getTime() + 8 * 86_400_000) e.endsAt = "A drop can be open for up to 7 days. Pick 3, 5 or 7.";
  return e;
}

export function validateStep2(d: DropDraft): Errors {
  const e: Errors = {};
  const taken = tierCount(d, "legendary") + tierCount(d, "rare");
  if (taken > d.total) e.counts = `Legendary and rare add up to ${count(taken)}, more than the ${count(d.total)} Tikkas in the drop.`;
  for (const r of d.rewards) {
    if (r.count < 0 || !Number.isInteger(r.count)) e[`count-${r.id}`] = "Use a whole number.";
    if (r.count === 0 && r.tier !== "thank_you") continue;
    if (r.tier === "thank_you" && r.count === 0) continue;
    const key = `reward-${r.id}`;
    if (r.type === "percent_off" && (!r.value || r.value < 1 || r.value > 100)) e[key] = "Enter a percentage from 1 to 100.";
    else if (r.type === "naira_off" && (!r.value || r.value < 100)) e[key] = "Enter an amount in naira, at least ₦100.";
    else if ((r.type === "free_item" || r.type === "perk") && !r.what.trim())
      e[key] = r.tier === "thank_you" ? (isOneReward(d) ? "Say what everyone gets." : "Name the small benefit everyone else gets.") : "Say what they get.";
    else if (r.type === "action" && (!r.action.trim() || !r.what.trim())) e[key] = "Say what they do, and what they get for it.";
    else if (rewardLabel(r).length > LIMITS.reward) e[key] = `Keep it to ${LIMITS.reward} characters so it fits on the card.`;
    if (r.terms.length > LIMITS.terms) e[`terms-${r.id}`] = `Keep it to ${LIMITS.terms} characters so it fits on the card.`;
  }
  return e;
}

export function validateStep3(d: DropDraft): Errors {
  const e: Errors = {};
  if (d.goal === "quiet_days" && !d.validWeekdays?.length) e.validWeekdays = "Pick at least one day people can use it.";
  if (!DAY_CHOICES.includes(d.validityDays)) e.validityDays = "Pick 7, 14 or 30 days.";
  if (d.bounceBack.on) {
    const b = d.bounceBack;
    if (b.type === "percent_off" && (!b.value || b.value < 1 || b.value > 100)) e.bounceBack = "Enter a percentage from 1 to 100.";
    else if (b.type === "naira_off" && (!b.value || b.value < 100)) e.bounceBack = "Enter an amount in naira, at least ₦100.";
    else if (!b.what.trim()) e.bounceBack = "Say what they get on their next visit.";
  }
  if (d.eligibility === "once_per_period" && (!Number.isInteger(d.periodDays) || d.periodDays < 1 || d.periodDays > 365))
    e.periodDays = "Pick between 1 and 365 days.";
  if (d.newReservedPct < 0 || d.newReservedPct > 100) e.newReservedPct = "Use 0 to 100%.";
  if (d.marketplaceCap !== null && (d.marketplaceCap < 1 || d.marketplaceCap > d.total))
    e.marketplaceCap = `Use a number from 1 to ${count(d.total)}, or turn the limit off.`;
  return e;
}

export function validateDraft(d: DropDraft, now: Date): Errors {
  const named = cardNameOf(d) ? cardNameProblem(d.cardName) : null;
  return { ...validateStep1(d, now), ...validateStep2(d), ...validateStep3(d), ...(named ? { cardName: named } : {}) };
}

/* ------------------------------------------------------- size advice */

export interface PastDrop {
  name: string;
  total: number;
  claimed: number;
}

/** "September Reset ran out (20 of 20 claimed). Try 30." Always one of the sizes on offer. */
export function sizeAdvice(last: PastDrop | undefined): { text: string; suggest: number } | null {
  if (!last || last.total === 0) return null;
  const claimed = `(${count(last.claimed)} of ${count(last.total)} claimed)`;
  if (last.claimed / last.total >= 0.9) {
    const suggest = placesFor(last.claimed + 1);
    const how = last.claimed >= last.total ? "ran out" : "nearly ran out";
    return { suggest, text: `${last.name} ${how} ${claimed}. Try ${count(suggest)}.` };
  }
  const suggest = Math.min(30, placesFor(last.claimed));
  return { suggest, text: `Your last drop, ${last.name}, didn't fill ${claimed}. Try ${count(suggest)}.` };
}

export const FINISHES: { id: Finish; label: string; note: string }[] = [
  { id: "matte", label: "Matte", note: "Clean and calm" },
  { id: "foil", label: "Foil", note: "A light that sweeps across" },
  { id: "holo", label: "Holo", note: "Rainbow shimmer · free in the pilot" },
];

export const ELIGIBILITY: { id: Eligibility; label: string; note: string }[] = [
  { id: "once_per_drop", label: "Once per drop", note: "One Tikka per WhatsApp number" },
  { id: "once_per_period", label: "Once every few days", note: "Stops the same people claiming every drop" },
  { id: "new_only", label: "New customers only", note: "People already on your list can't claim" },
];

/* ------------------------------------------------- one live, one next */

export interface PublishedWindow {
  id: string;
  status: "draft" | "scheduled" | "live" | "sold_out" | "ended";
  startsAt: string;
  endsAt: string;
}

/**
 * One live drop at a time, plus at most one scheduled next drop (PRD B5). Returns a plain reason
 * when the new drop doesn't fit, or null. `startsAt` is the new drop's start (now for "start now").
 */
export function publishWindowProblem(existing: PublishedWindow[], candidate: { id?: string; startsAt: string }, now: Date): string | null {
  const others = existing.filter((d) => d.id !== candidate.id);
  const running = others.filter((d) => d.status === "live" || d.status === "sold_out");
  const scheduled = others.filter((d) => d.status === "scheduled");
  const startsNow = new Date(candidate.startsAt) <= now;
  const live = running[0];
  if (scheduled.length > 0) {
    return live
      ? `You already have a live drop and one scheduled for ${shortDate(scheduled[0].startsAt)}. Save this as a draft and publish it once that one opens.`
      : `You already have a drop scheduled for ${shortDate(scheduled[0].startsAt)}. Publish this one after that drop starts.`;
  }
  if (startsNow && live) {
    return `You already have a live drop until ${shortDate(live.endsAt)}. Schedule this one to start after it ends, or end the live one first.`;
  }
  if (live && new Date(candidate.startsAt) < new Date(live.endsAt)) {
    return `Your live drop runs until ${shortDate(live.endsAt)}. Start this one on or after that day.`;
  }
  return null;
}

/**
 * Card look's "Back to your drop" (from the first drop's "Make your card yours"): only a saved draft
 * in the builder, so the link can't be pointed anywhere else.
 */
export function dropReturn(back: string | string[] | undefined): string | null {
  return typeof back === "string" && /^\/app\/drops\/new\?draft=[\w-]{1,64}(&step=review)?$/.test(back) ? back : null;
}

/** The first drop's nudge: shown until the business has a drop out, and only on a plain-colour card. */
export function showsCardNudge(drops: { status: string }[], background: { type: string }): boolean {
  return background.type === "color" && drops.every((d) => d.status === "draft");
}
