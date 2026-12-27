import "server-only";

import { createHash } from "node:crypto";
import { adminClient } from "./supabase/admin";

// Limits on the public endpoints, counted in the database (rate_hit) so they hold across servers.
// Per visitor (the tk_vid cookie) and per IP address, both hashed before they're stored. IP limits
// are generous because many people on the same mobile network share one address. If the counter
// itself fails, the request goes through: a hiccup must never block a real claim.

type Rule = { max: number; seconds: number };

/** [per visitor, per IP] for each endpoint. */
export const LIMITS = {
  claim: [{ max: 20, seconds: 600 }, { max: 300, seconds: 600 }],
  // Claiming on the page with a typed number (lib/claim-mode.ts), where the number isn't proven:
  // 3 tries an hour per person and 40 per connection, and a day cap on top so the hour doesn't
  // simply refill (6 a day per person, 300 per connection). The connection limits stay generous
  // because Nigerian mobile networks put many unrelated people behind one address (CGNAT).
  claim_page: [{ max: 3, seconds: 3600 }, { max: 40, seconds: 3600 }],
  claim_page_day: [{ max: 6, seconds: 86_400 }, { max: 300, seconds: 86_400 }],
  // On top of those: page claims whose robot check didn't pass (it failed, or couldn't run in an
  // in-app browser or an older phone). They still go through, just fewer per person and connection.
  claim_page_unchecked: [{ max: 2, seconds: 3600 }, { max: 30, seconds: 3600 }],
  notify: [{ max: 10, seconds: 3600 }, { max: 150, seconds: 3600 }],
  report: [{ max: 5, seconds: 86_400 }, { max: 60, seconds: 86_400 }],
  events: [{ max: 300, seconds: 600 }, { max: 5000, seconds: 600 }],
  visit: [{ max: 30, seconds: 600 }, { max: 300, seconds: 600 }],
  // A business page's visit beacon (one visit per visitor per day is kept anyway).
  page_view: [{ max: 60, seconds: 600 }, { max: 3000, seconds: 600 }],
  // The card page checking for "used" at the counter (page-claim mode): every few seconds, per card.
  card_status: [{ max: 150, seconds: 600 }, { max: 3000, seconds: 600 }],
  // Booking a time on a business page (docs/BOOKINGS.md): typed numbers, like page claims. The
  // database also caps 3 upcoming bookings per number per business.
  book: [{ max: 6, seconds: 3600 }, { max: 60, seconds: 3600 }],
  book_day: [{ max: 12, seconds: 86_400 }, { max: 400, seconds: 86_400 }],
  // The booking sheet's price once the number is typed (it says whether that number pays in full
  // after missed bookings): a few per booking, so generous, but not a way to look numbers up.
  book_price: [{ max: 40, seconds: 3600 }, { max: 600, seconds: 3600 }],
  // The details step of a booking, kept in case they don't finish: typed numbers, like bookings.
  booking_start: [{ max: 12, seconds: 3600 }, { max: 120, seconds: 3600 }],
  // Joining a full day's waitlist (docs/DB_MOVE.md step 3): typed numbers, like bookings.
  waitlist: [{ max: 6, seconds: 3600 }, { max: 60, seconds: 3600 }],
  // Get paid: checking an account name at Paystack (per owner, per connection).
  resolve_account: [{ max: 15, seconds: 3600 }, { max: 60, seconds: 3600 }],
  // "I've sent it" on a pass or payment link: each tap can ping the owner, so a few per link.
  transfer_sent: [{ max: 6, seconds: 3600 }, { max: 120, seconds: 3600 }],
  // Copying the account number or amount on a transfer: recorded once, so a few per page is plenty.
  transfer_copied: [{ max: 10, seconds: 3600 }, { max: 200, seconds: 3600 }],
  // Accepting a quote (lib/quotes.ts): it holds the date while the bride pays, so a few per quote.
  quote_accept: [{ max: 10, seconds: 3600 }, { max: 120, seconds: 3600 }],
  // Asking for a quote from the business page (lib/quote-requests.ts).
  quote_request: [{ max: 6, seconds: 3600 }, { max: 60, seconds: 3600 }],
  // I'm in / I can't make it on a team job (lib/circle.ts): each answer can ping the owner.
  team_answer: [{ max: 10, seconds: 3600 }, { max: 120, seconds: 3600 }],
  // Joining someone's circle from their link (lib/circle.ts). A group on one Wi-Fi can join together.
  circle_join: [{ max: 6, seconds: 3600 }, { max: 60, seconds: 3600 }],
  // Adding a birthday from a business's link (lib/birthdays.ts), or from a booking pass.
  booking_offers: [{ max: 10, seconds: 3600 }, { max: 200, seconds: 3600 }],
  birthday_join: [{ max: 6, seconds: 3600 }, { max: 120, seconds: 3600 }],
  // A picture of the look, sent while booking (lib/looks-data.ts).
  // A budget typed on a service, and sending it to the owner (lib/price-offers.ts).
  price_offer: [{ max: 20, seconds: 3600 }, { max: 200, seconds: 3600 }],
  look: [{ max: 10, seconds: 3600 }, { max: 200, seconds: 3600 }],
  // Buying a prepaid package on the business page (lib/packages.ts).
  package_buy: [{ max: 6, seconds: 3600 }, { max: 60, seconds: 3600 }],
  // Starting a checkout on a pay link.
  pay: [{ max: 10, seconds: 3600 }, { max: 120, seconds: 3600 }],
  enquiry: [{ max: 5, seconds: 3600 }, { max: 40, seconds: 3600 }],
  early_access: [{ max: 10, seconds: 3600 }, { max: 100, seconds: 3600 }],
} satisfies Record<string, [Rule, Rule]>;

export type Limited = keyof typeof LIMITS;

/** The caller's address as Vercel passes it (the first in x-forwarded-for). */
export function clientIp(request: Request | { headers: Headers }): string | null {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || request.headers.get("x-real-ip") || null;
}

function hashed(value: string): string {
  const salt = process.env.SUPABASE_SECRET_KEY ?? "";
  return createHash("sha256").update(`tikka-rate:${salt}:${value}`).digest("base64url").slice(0, 22);
}

/** True when this caller has gone over the endpoint's limit (and the request should get a 429). */
export async function tooMany(request: Request | { headers: Headers }, endpoint: Limited, visitorId?: string | null): Promise<boolean> {
  const [perVisitor, perIp] = LIMITS[endpoint];
  const ip = clientIp(request);
  const checks: [string, Rule][] = [];
  if (visitorId) checks.push([`${endpoint}:v:${hashed(visitorId)}`, perVisitor]);
  if (ip) checks.push([`${endpoint}:ip:${hashed(ip)}`, perIp]);
  if (!checks.length) return false;
  try {
    const admin = adminClient();
    const results = await Promise.all(checks.map(([key, r]) => admin.rpc("rate_hit", { p_key: key, p_max: r.max, p_window_seconds: r.seconds })));
    return results.some((r) => r.data === false);
  } catch {
    return false;
  }
}
