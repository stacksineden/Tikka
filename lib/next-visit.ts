// "Book their next visit" (the second visit, phase 1, 13 Dec 2026): when to suggest it. Pure rules,
// shared by the counter screen and Today. Phase 2 adds each service's own gap and the customer's
// own habit after 3+ visits; until then a gap by what the service sounds like, else by trade.

import { todayKey } from "./bookings";
import { templateCategory } from "./templates";

/** Service words → days until they're usually due back (the agreed trade defaults). */
const BY_WORDS: [RegExp, number][] = [
  [/\b(bridal|wedding|bride|event|owambe|traditional)\b/i, 0],
  [/\b(barb|haircut|lineup|line-up|shave|fade)/i, 14],
  [/\blash(es)? (fill|refill|touch)/i, 18],
  [/\b(nail|manicure|pedicure|gel|acrylic|biab)/i, 21],
  [/\b(braid|knotless|cornrow|twist|locs?|faux)/i, 42],
  [/\b(wig|install|frontal|closure)/i, 28],
  [/\b(lash|brow)/i, 21],
  [/\b(makeup|make-up|glam|beat)/i, 28],
  [/\b(facial|massage|spa|wax)/i, 28],
  [/\b(photo|shoot|portrait|session)/i, 90],
];

/**
 * Days until the next visit for this service. 0 means don't suggest one (bridal and events happen
 * once). Photography businesses wait 90 days; everyone else 28 unless the service says otherwise.
 */
export function nextVisitGapDays(serviceName: string | undefined, businessCategory: string): number {
  const name = serviceName?.trim() ?? "";
  if (name) for (const [re, days] of BY_WORDS) if (re.test(name)) return days;
  return templateCategory(businessCategory) === "photography" ? 90 : 28;
}

/** The suggested day (YYYY-MM-DD, WAT), or null when no next visit fits. */
export function nextVisitDay(now: Date, serviceName: string | undefined, businessCategory: string): string | null {
  const days = nextVisitGapDays(serviceName, businessCategory);
  if (!days) return null;
  return todayKey(new Date(now.getTime() + days * 86_400_000));
}

/** "in 4 weeks", "in 3 months": the suggestion in words. */
export function gapWords(days: number): string {
  if (days >= 60) return `in ${Math.round(days / 30)} months`;
  if (days % 7 === 0 || days >= 14) return `in ${Math.round(days / 7)} weeks`;
  return `in ${days} days`;
}
