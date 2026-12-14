// Tikka Plus (decided 27 Nov 2026; supabase/migrations/20261224140000_tikka_plus.sql): ₦10,000 a
// month, paid month by month. Pure helpers shared by the pages; the database decides for real.

import type { Business } from "./types";

/** Has Plus right now: no "Made with Tikka" on their page, Featured in search, 60 new photos a month, drops. */
export function hasPlus(b: Pick<Business, "plusUntil">, now = new Date()): boolean {
  return !!b.plusUntil && new Date(b.plusUntil).getTime() > now.getTime();
}

/** Days left, rounded up (for "Plus ends in 3 days"). */
export function plusDaysLeft(until: string | undefined, now = new Date()): number {
  if (!until) return 0;
  return Math.max(0, Math.ceil((new Date(until).getTime() - now.getTime()) / 86_400_000));
}

/** What Plus adds, in owners' words (the pricing page, the Plus page). */
export const PLUS_FEATURES = [
  "A drop every month to bring in new customers, with the results in naira",
  "If a drop brings fewer than 5 customers, your next one is free",
  "A loyalty card on their phone: visits fill it, and rewards bring them back",
  "Bring a friend: each customer shares their own link, the friend gets a reward on their first visit, and your customer gets a thank-you",
  "Bring them back: who hasn't come in lately, this month's birthdays, and who claimed but never came, each one tap to WhatsApp",
  "We put your business at the top when people search",
  "Room for 60 new photos and videos of your work every month",
  "No \u201cMade with Tikka\u201d on your page, and your own web address if you want one",
  "Help from Tikka's founder on WhatsApp",
] as const;
