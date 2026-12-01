// No-show protection (1 Dec 2026, supabase/migrations/20261228100000_no_show_full.sql): a customer
// who has missed bookings at a business pays the full price upfront to book there again. Pure, so
// the demo store and the screens follow the same rule as private.no_shows() / pays_in_full().

export interface NoShowRule {
  /** "Anyone who has missed bookings pays in full to book again." On by default. */
  on: boolean;
  /** How many missed bookings it takes (1 to 5, 2 by default). */
  limit: number;
}

/** One customer's missed bookings, for their page (owners only). */
export interface NoShowStatus {
  count: number;
  rule: NoShowRule;
  paysInFull: boolean;
  forgivenAt?: string;
}

export const DEFAULT_NO_SHOW_RULE: NoShowRule = { on: true, limit: 2 };
export const NO_SHOW_LIMITS = [1, 2, 3, 4, 5] as const;
/** Only missed bookings in the last 12 months count. */
export const NO_SHOW_MONTHS = 12;

/** Missed bookings that count: 'no_show' in the last 12 months, after the owner last forgave them. */
export function countNoShows(
  bookings: { phone?: string; status: string; startsAt: string }[],
  phone: string | undefined,
  now: Date,
  forgivenAt?: string,
): number {
  if (!phone) return 0;
  const since = new Date(now);
  since.setUTCMonth(since.getUTCMonth() - NO_SHOW_MONTHS);
  const from = Math.max(since.getTime(), forgivenAt ? new Date(forgivenAt).getTime() : -Infinity);
  return bookings.filter((b) => b.phone === phone && b.status === "no_show" && new Date(b.startsAt).getTime() > from).length;
}

export function paysInFull(rule: NoShowRule | undefined, count: number): boolean {
  const r = rule ?? DEFAULT_NO_SHOW_RULE;
  return r.on && count >= r.limit;
}

/** "Anyone who has missed 2 bookings pays in full to book again." */
export function noShowRuleText(limit: number): string {
  return `Anyone who has missed ${limit === 1 ? "a booking" : `${limit} bookings`} pays in full to book again`;
}

/** What the customer reads before Pay. `full`: the whole price; else capped at the business's maximum. */
export function noShowNotice(full: boolean): string {
  return full ? "You've missed bookings here before, so this one is paid in full." : "You've missed bookings here before, so you pay more of it now.";
}
