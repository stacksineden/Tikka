// Tikka Plus (decided 27 Nov 2026; supabase/migrations/20261224140000_tikka_plus.sql): paid month by
// month or 3 months at a time, never renewing by itself. From 21 Dec 2026 ₦25,000 a month or ₦65,000
// for 3 months (docs/PLAN_2027.md, 20261231550000_plus_2027.sql); the price is the plus_prices row.
// Pure helpers shared by the pages; the database decides for real.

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

/**
 * What Plus adds, in owners' words (the pricing page, the Plus page). Bring a friend and the top of
 * search still come with Plus but aren't pitched (frozen 17 Dec 2026, docs/PLAN_2027.md).
 */
export const PLUS_FEATURES = [
  "A loyalty card on their phone: visits fill it, and rewards bring them back",
  "Bring them back: who hasn't come in lately, this month's birthdays, and who claimed but never came, each one tap to WhatsApp",
  "A drop every month to bring in new customers, with the results in naira. If one brings fewer than 5 customers, your next one is free",
  "Room for 60 new photos and videos of your work every month",
  "No \u201cMade with Tikka\u201d on your page, and your own web address if you want one",
  "Help from Tikka's founder on WhatsApp",
  "Spark, your assistant, as soon as it's ready",
] as const;

/** The done-for-you setup (docs/PLAN_2027.md): ₦25,000 once, sold on WhatsApp through a Paystack
 * payment page, with the first 30 days of Tikka Plus. Not a database price: nothing in Tikka charges it. */
export const SETUP_PRICE_KOBO = 2_500_000;
