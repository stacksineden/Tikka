// The three plans (decided 28 Dec 2026; supabase/migrations/20261231995000_three_plans.sql): Free,
// Tikka Plus and Tikka Pro, paid a month at a time (Pro also 3 months), never renewing by itself. Plus
// and Pro have the same tools: Pro has more space and the whole team. hasPlus() is true on both, so
// everything that asks "do they have the tools?" stays as it was. Prices are the plus_prices rows.
// Pure helpers shared by the pages; the database decides for real.

import { BEST_DAYS, LIMITED_OFFERS, PREPAID_VISITS, TEAM_PAY, YOUR_CIRCLE } from "./features";
import type { Business } from "./types";

/** Has Plus right now: no "Made with Tikka" on their page, Featured in search, 60 new photos a month, drops. */
export function hasPlus(b: Pick<Business, "plusUntil">, now = new Date()): boolean {
  return !!b.plusUntil && new Date(b.plusUntil).getTime() > now.getTime();
}

export type Plan = "free" | "plus" | "pro";
export const PLAN_NAMES: Record<Plan, string> = { free: "Free", plus: "Tikka Plus", pro: "Tikka Pro" };

/** What each plan holds. Free has no space for clients' files and no Spark (founder, 28 Dec 2026). The database decides for real (private.space_limit(), invite_staff()). */
export const SPACE_BYTES: Record<Plan, number> = { free: 0, plus: 50_000_000_000, pro: 200_000_000_000 };
/** Messages a month to Spark's AI, agreed 28 Dec 2026. Not built yet: always shown with "Coming soon". */
export const SPARK_MESSAGES: Record<Plan, number> = { free: 0, plus: 150, pro: 600 };

export function planOf(b: Pick<Business, "plusUntil" | "proUntil">, now = new Date()): Plan {
  if (!hasPlus(b, now)) return "free";
  return b.proUntil && new Date(b.proUntil).getTime() > now.getTime() ? "pro" : "plus";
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
  "Get clients\u2019 photos and videos off your phone: 50 GB",
  "Profit, expenses and business reports",
  ...(TEAM_PAY ? ["Staff pay"] : []),
  ...(YOUR_CIRCLE ? ["Vendor circle: team up on jobs or pass them on"] : []),
];

/** What Tikka Pro adds to Tikka Plus: the same tools, more room. */
export const PRO_FEATURES: string[] = [
  "Get clients\u2019 photos and videos off your phone: 200 GB",
  "Your whole team, each with their own sign-in",
  "Schedules for everyone who works with you",
  "Your own web address when you pay for 3 months",
];

/** "150 Spark messages a month", always next to "Coming soon". */
export const sparkLine = (plan: Plan) => `Spark, your AI assistant: ${SPARK_MESSAGES[plan]} messages a month`;

/** Included, not included, "soon", or a few words saying how much. */
export type PlanCell = boolean | string;

/** Compare the plans: [what, Free, Tikka Plus, Tikka Pro]. Keep it true to the migration above. */
type PlanRow = { what: string; cells: [PlanCell, PlanCell, PlanCell]; soon?: boolean };
/** Most rows are the same on Plus and Pro, so the last one is only given when it differs. */
const row = ([what, free, plus, pro = plus]: [string, PlanCell, PlanCell, PlanCell?]): PlanRow => ({ what, cells: [free, plus, pro] });
const only = (on: boolean, r: [string, PlanCell, PlanCell, PlanCell?]): PlanRow[] => (on ? [row(r)] : []);
export const PLUS_COMPARE: { title: string; rows: PlanRow[] }[] = [
  {
    title: "Bookings",
    rows: [
      row(["Booking website", true, true]),
      row(["Online bookings and deposits", true, true]),
      row(["No-show protection", true, true]),
      row(["Quotes and instalments", true, true]),
      row(["Instalment reminders", false, true]),
      row(["Your own web address", false, false, "With 3 months"]),
    ],
  },
  {
    title: "More clients",
    rows: [
      row(["Client list and reviews", true, true]),
      row(["Today\u2019s to\u2011do list", "Top 3 a day", "Everything"]),
      row(["Smart business assistant", false, true]),
      row(["Client follow\u2011up", false, true]),
      ...only(LIMITED_OFFERS, ["Limited offers", false, "Unlimited"]),
      row(["Loyalty card", false, true]),
      row(["Bring a friend rewards", false, true]),
      ...only(PREPAID_VISITS, ["Prepaid visits", false, true]),
      row(["Birthday rewards", true, true]),
      row(["Birthday reminders", false, true]),
      row(["Booking page insights", "This week\u2019s visits", "Visits and where from"]),
    ],
  },
  {
    title: "Your work",
    rows: [
      row(["Photos and videos on your page", "20", "60 new a month"]),
      row(["Gallery for clients\u2019 photos and videos", false, true]),
      row(["Space for clients\u2019 files", false, "50 GB", "200 GB"]),
      row(["If your plan ends, files are kept for", false, "30 days"]),
    ],
  },
  {
    title: "Money",
    rows: [
      row(["Money in, spent and owed", true, true]),
      row(["Profit and monthly reports", false, true]),
      row(["Statement for your accountant", false, true]),
      ...only(BEST_DAYS, ["Best days and services", false, true]),
    ],
  },
  {
    title: "Team",
    rows: [
      row(["Staff who can sign in", "1", "1", "No limit"]),
      row(["Staff schedules", false, "You + 1", "Everyone"]),
      ...only(TEAM_PAY, ["Staff pay", false, true]),
      ...only(YOUR_CIRCLE, ["Vendor circle", false, true]),
    ],
  },
  {
    title: "Spark, your AI assistant",
    rows: [{ what: "Messages a month", cells: [false, String(SPARK_MESSAGES.plus), String(SPARK_MESSAGES.pro)], soon: true }],
  },
];

/** The done-for-you setup (docs/PLAN_2027.md): ₦25,000 once, sold on WhatsApp through a Paystack
 * payment page, with the first 30 days of Tikka Plus. Not a database price: nothing in Tikka charges it. */
export const SETUP_PRICE_KOBO = 2_500_000;
