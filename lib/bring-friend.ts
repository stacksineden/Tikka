// Bring a friend (the second visit, phase 3, 13 Dec 2026; Tikka Plus): a customer who came in shares
// their own link; a friend who's new to the business books through it and gets a reward for sure (the
// welcome), and the customer gets a thank-you once the friend comes in and pays (friendThanksFor() in
// lib/loyalty.ts). Its own switch and page (/app/friends), apart from the loyalty card. Pure.
// Business-first words: no "Tikka", no "referral", no "drop".

import { type LoyaltyReferral, type LoyaltyReward, type LoyaltyUse, type ReadyReward, REWARD_DAYS, rewardLabel } from "./loyalty";
import { templateCategory, type TemplateCategory } from "./templates";

export interface FriendProgram {
  on: boolean;
  /** What the friend gets on their first visit (null only for a thank-you carried over from the loyalty card, until the owner adds one). */
  welcome: LoyaltyReward | null;
  /** What the customer gets when their friend comes in and pays. */
  thanks: LoyaltyReward;
  startedAt: string;
}

const DAY = 86_400_000;

/** Ready-made rewards per trade: a sure thing for the friend, a bigger thank-you for the customer. Never a percentage. */
const DEFAULTS: Partial<Record<TemplateCategory, { welcome: LoyaltyReward; thanks: LoyaltyReward }>> = {
  beauty_hair: { welcome: { kind: "amount", kobo: 200_000 }, thanks: { kind: "own", text: "Free ₦3,000 add-on" } },
  photography: { welcome: { kind: "own", text: "2 extra edited photos" }, thanks: { kind: "own", text: "5 extra edited photos" } },
  spa_wellness: { welcome: { kind: "amount", kobo: 200_000 }, thanks: { kind: "own", text: "Free head massage" } },
  fitness: { welcome: { kind: "own", text: "Free first class" }, thanks: { kind: "own", text: "Free class" } },
  fashion: { welcome: { kind: "amount", kobo: 200_000 }, thanks: { kind: "own", text: "Free alteration" } },
};
export function friendDefaults(category: string): { welcome: LoyaltyReward; thanks: LoyaltyReward } {
  return DEFAULTS[templateCategory(category)] ?? { welcome: { kind: "amount", kobo: 200_000 }, thanks: { kind: "amount", kobo: 300_000 } };
}

/** Live: switched on with a welcome, and Tikka Plus (the demo always has it). Rewards already earned stay usable after. */
export function friendLive(p: FriendProgram | null, plus: boolean): boolean {
  return !!p && p.on && !!p.welcome && plus;
}

/** "a free lash fill", "₦2,000 off any service": for the middle of a sentence. */
export const rewardWords = (r: LoyaltyReward) => rewardLabel(r).replace(/^Free /, "a free ");
/** For the friend: "₦2,000 off your first visit", "a free head massage on your first visit" ("their" when telling someone else). */
export function welcomeWords(r: LoyaltyReward, whose: "your" | "their" = "your"): string {
  if (r.kind === "amount") return rewardLabel(r).replace(/ any service$/, ` ${whose} first visit`);
  if (r.kind === "percent") return `${r.percent}% off ${whose} first visit`;
  return `${rewardWords(r)} on ${whose} first visit`;
}

/** The brought friend's own reward, ready from when they were brought, for 90 days, once. */
export function welcomeFor(input: { phone: string | undefined; welcome: LoyaltyReward | null; uses: LoyaltyUse[]; referrals: LoyaltyReferral[]; now: Date }): ReadyReward[] {
  const r = input.referrals.find((x) => x.friend === input.phone);
  if (!r || !input.welcome) return [];
  const until = new Date(r.at).getTime() + REWARD_DAYS * DAY;
  if (until <= input.now.getTime() || input.uses.some((u) => u.slot === "welcome" && u.referralId === r.id)) return [];
  return [{ slot: "welcome", referralId: r.id, reward: input.welcome, label: rewardLabel(input.welcome), until: new Date(until).toISOString() }];
}

/** Their own link to the business page. */
export const friendUrl = (site: string, slug: string, token: string) => `${site}/${slug}?ref=${encodeURIComponent(token)}`;

/** The owner sends a customer their link, from the owner's own WhatsApp. */
export function linkMessage(a: { name: string; business: string; welcome: LoyaltyReward; thanks: LoyaltyReward; url: string }): string {
  const first = a.name.trim().split(/\s+/)[0] || "there";
  return `Hi ${first}, thank you for coming to ${a.business}! If a friend would love it here too, send them this link. They get ${welcomeWords(a.welcome, "their")}, and when they come in, you get ${rewardWords(a.thanks)}. ${a.url}`;
}

/** What the customer forwards to a friend (from the card, pass or receipt). */
export function shareText(a: { business: string; welcome: LoyaltyReward; url: string }): string {
  return `I go to ${a.business} and I think you'd love it. Book with my link and you get ${welcomeWords(a.welcome)}: ${a.url}`;
}
