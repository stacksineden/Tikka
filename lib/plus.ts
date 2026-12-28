// Tikka Plus (decided 27 Nov 2026; supabase/migrations/20261224140000_tikka_plus.sql): paid month by
// month or 3 months at a time, never renewing by itself. From 21 Dec 2026 ₦25,000 a month or ₦65,000
// for 3 months (docs/PLAN_2027.md, 20261231550000_plus_2027.sql); the price is the plus_prices row.
// Pure helpers shared by the pages; the database decides for real.

import { BEST_DAYS, LIMITED_OFFERS, PREPAID_VISITS, TEAM_PAY, YOUR_CIRCLE } from "./features";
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

/** The two plans in one line, and the guarantee as it reads next to the price (26 Dec 2026). */
export const PLUS_PROMISE = "Free gets you booked. Tikka Plus keeps you booked.";
export const PLUS_GUARANTEE_SHORT = "Make \u20a625,000 back in your first month, or your next month is free.";

/**
 * What Tikka Plus adds, short enough to read at a glance (the pricing page, the Tikka Plus page,
 * partners). The founder's list, 26 Dec 2026: features in a few words, never explained; the rest is in
 * PLUS_COMPARE. The assistant is "Smart", not "AI", until real AI answers in it: people pay on this line.
 */
/** Hidden features (lib/features.ts) leave both lists by themselves, and come back with their switch. */
export const PLUS_FEATURES: string[] = [
  "Smart business assistant",
  "Client follow-up that brings people back",
  ...(LIMITED_OFFERS ? ["Limited offers that bring new clients"] : []),
  "Loyalty card",
  "Bring a friend rewards",
  ...(PREPAID_VISITS ? ["Prepaid visits"] : []),
  "Booking page insights: see where your visitors come from",
  "Photo and video delivery to clients",
  "Profit, expenses and business reports",
  TEAM_PAY ? "Staff schedules and pay" : "Staff schedules",
  ...(YOUR_CIRCLE ? ["Vendor circle: team up on jobs or pass them on"] : []),
];

/** Included, not included, or a few words saying how much. */
export type PlanCell = boolean | string;

/** Compare Free and Tikka Plus: [what, Free, Tikka Plus]. Keep it true to docs/PLUS_PHASES.md. */
type PlanRow = [string, PlanCell, PlanCell];
const only = (on: boolean, row: PlanRow): PlanRow[] => (on ? [row] : []);
export const PLUS_COMPARE: { title: string; rows: PlanRow[] }[] = [
  {
    title: "Bookings",
    rows: [
      ["Booking website", true, true],
      ["Online bookings and deposits", true, true],
      ["No-show protection", true, true],
      ["Quotes and instalments", true, true],
      ["Instalment reminders", false, true],
      ["Your own web address", false, "3-month plan"],
    ],
  },
  {
    title: "More clients",
    rows: [
      ["Client list and reviews", true, true],
      ["Smart business assistant", "Top 3 jobs a day", "Everything"],
      ["Client follow\u2011up", "In your top 3", "Everyone"],
      ...only(LIMITED_OFFERS, ["Limited offers", false, "Unlimited"]),
      ["Loyalty card", false, true],
      ["Bring a friend rewards", false, true],
      ...only(PREPAID_VISITS, ["Prepaid visits", false, true]),
      ["Birthday rewards", true, true],
      ["Birthday reminders", false, true],
      ["Booking page insights", "This week\u2019s visits", "Visits and where from"],
    ],
  },
  {
    title: "Your work",
    rows: [
      ["Photos and videos on your page", "20", "60 new a month"],
      ["Photo and video delivery", false, true],
    ],
  },
  {
    title: "Money",
    rows: [
      ["Money in, spent and owed", true, true],
      ["Profit and monthly reports", false, true],
      ["Statement for your accountant", false, true],
      ...only(BEST_DAYS, ["Best days and services", false, true]),
    ],
  },
  {
    title: "Team",
    rows: [
      ["Staff members", "1", "Unlimited"],
      [TEAM_PAY ? "Staff schedules and pay" : "Staff schedules", false, true],
      ...only(YOUR_CIRCLE, ["Vendor circle", false, true]),
    ],
  },
];

/** The done-for-you setup (docs/PLAN_2027.md): ₦25,000 once, sold on WhatsApp through a Paystack
 * payment page, with the first 30 days of Tikka Plus. Not a database price: nothing in Tikka charges it. */
export const SETUP_PRICE_KOBO = 2_500_000;
