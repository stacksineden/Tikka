import "server-only";
import { cacheLife } from "next/cache";
import { dbClientsCameIn, dbPlatformTotals } from "./claim-db";
import type { HomeTotals } from "./stats";

/**
 * The homepage's live totals (real businesses only, from platform_stats()). Cached for about a
 * minute so a busy homepage doesn't ask the database on every visit. Null when the database can't
 * be reached: the strip is then left out.
 */
export async function getHomeTotals(): Promise<HomeTotals | null> {
  "use cache";
  cacheLife("minutes");
  const [t, clients] = await Promise.all([dbPlatformTotals().catch(() => null), dbClientsCameIn().catch(() => 0)]);
  if (!t) return null;
  return {
    totalKobo: Number(t.total_kobo ?? 0),
    dropKobo: Number(t.drop_kobo ?? 0),
    otherKobo: Number(t.other_kobo ?? 0),
    bookings: Number(t.bookings ?? 0),
    clients,
  };
}
