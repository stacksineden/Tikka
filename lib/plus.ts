// Tikka Plus (decided 27 Nov 2026; supabase/migrations/20261224140000_tikka_plus.sql): paid month by
// month or 3 months at a time, never renewing by itself. From 21 Dec 2026 ₦25,000 a month or ₦65,000
// for 3 months (docs/PLAN_2027.md, 20261231550000_plus_2027.sql); the price is the plus_prices row.
// Pure helpers shared by the pages; the database decides for real.

import type { Business } from "./types";

/** Has Plus right now: no "Made with Tikka" on their page, Featured in search, 60 new photos a month, drops. */
export function hasPlus(b: Pick<Business, "plusUntil">, now = new Date()): boolean {
  return !!b.plusUntil && new Date(b.plusUntil).getTime() > now.getTime();
}

/** The Tikka Plus guarantee (docs/PLUS_PHASES.md, 22 Dec 2026). Tikka admin honours it by hand with a gifted month. */
export const PLUS_GUARANTEE =
  "The Tikka Plus guarantee: if Tikka Plus doesn't bring in or save you \u20a625,000 in your first month, your next month is free. Message us and we'll look at it with you.";

/**
 * What Tikka Plus unlocks (docs/PLUS_PHASES.md): Spark's full list, Follow up, Money's business
 * manager, more than 1 staff member, page-visit sources. Demo businesses (ids that aren't uuids) show
 * everything.
 */
export function plusUnlocked(b: Pick<Business, "id" | "plusUntil">, now = new Date()): boolean {
  return !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id) || hasPlus(b, now);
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
  "Spark's full list every day: everyone worth a message, with the messages written, and Send all",
  "Follow up: aftercare tips the morning after a visit, who's due back, who hasn't been in for a while, and who to ask for a review",
  "Ready posts for your WhatsApp status and Instagram: your services and prices, free times this week, reviews and before and afters, in your own colours",
  "A loyalty card and Bring a friend, so customers come back and bring others",
  "Prepaid packages: customers pay once for many visits, before they come, and buy them on your page",
  "As many drops as you like to bring in new customers, one at a time, with the results in naira",
  "Money as a business manager: what you really kept, how it compares, the report for your accountant, and alerts at 8pm and on Sunday",
  "Your best days and quiet days, and which services pay best for your time, with Spark finding people for the quiet ones",
  "A business statement: up to 12 months of every payment and cost, day by day, to give your accountant, a bank or a lender",
  "Your whole team: see who's doing each booking and who's free, and each person sees their own day",
  "Team pay: what each person has earned from the jobs they did, added up for you",
  "Where your page visitors come from",
  "Room for 60 new photos and videos of your work every month",
  "On the 3-month plan: your own web address, with no \u201cMade with Tikka\u201d",
  "Help from Tikka's founder on WhatsApp",
] as const;

/** The done-for-you setup (docs/PLAN_2027.md): ₦25,000 once, sold on WhatsApp through a Paystack
 * payment page, with the first 30 days of Tikka Plus. Not a database price: nothing in Tikka charges it. */
export const SETUP_PRICE_KOBO = 2_500_000;
