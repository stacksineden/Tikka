import "server-only";

import { getBusinessReviews } from "./data";
import { postReviews, postServices, quoteText, servicePrice } from "./ready-posts";
import { freeWeek } from "./spark";
import { getSparkFacts } from "./spark-data";
import type { StatusInput } from "./status-calendar";
import type { Business, SessionUser } from "./types";

/**
 * What the status calendar plans from (lib/status-calendar.ts): the business's services, its best
 * review and (when asked: it reads the bookings)
 * this week's free times. Owners only.
 */
export async function statusInput(user: SessionUser, b: Business, now: Date, opts: { free?: boolean } = {}): Promise<StatusInput> {
  const [reviews, facts] = await Promise.all([
    getBusinessReviews(user.id, { ownerView: true }).catch(() => []),
    opts.free ? getSparkFacts(user, b, now).catch(() => null) : Promise.resolve(null),
  ]);
  const best = postReviews(reviews)[0];
  return {
    now,
    link: `usetikka.com/${b.slug}`,
    services: postServices(b).flatMap((s) => (s.id ? [{ id: s.id, name: s.name, price: servicePrice(s) }] : [])),
    review: best ? { id: best.id, name: best.name, text: quoteText(best.text ?? "") } : undefined,
    // Before photos come from the phone (Ready posts), so any business can post one.
    canPair: true,
    free: facts ? freeWeek(facts) : [],
  };
}
