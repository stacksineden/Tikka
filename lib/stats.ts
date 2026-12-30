// Platform-wide numbers for the landing page (PRD B1). Pure: given the raw rows, works out the
// real figures (demo businesses never count) and which blocks are allowed to show. Real
// visitors never see a number that isn't real.

import type { Tier } from "./types";

export interface RecentClaim {
  id: string;
  city: string;
  tier: Tier;
  businessName: string;
  at: string;
}

export interface PlatformStats {
  tikkasClaimed: number;
  businesses: number;
  /** Real live drops. The stats bar and the marketplace strip both use this count. */
  dropsLive: number;
  /** Sum of bill amounts entered at redemption, in naira. */
  recordedSales: number;
  /** Real claims in the last 24 hours, newest first, for the ticker. No names. */
  recent: RecentClaim[];
  /** Which blocks may show (thresholds below). */
  show: { bar: boolean; ticker: boolean; strip: boolean };
  asOf: string;
}

export type StatKey = "tikkasClaimed" | "businesses" | "dropsLive" | "recordedSales";
export const STAT_KEYS: StatKey[] = ["tikkasClaimed", "businesses", "dropsLive", "recordedSales"];

export const STAT_LABEL: Record<StatKey, string> = {
  tikkasClaimed: "Tikkas claimed",
  businesses: "Businesses on Tikka",
  dropsLive: "Limited offers live now",
  recordedSales: "Recorded sales for businesses",
};

/** Each block shows only above its threshold, and is hidden entirely otherwise. */
export const THRESHOLDS = {
  barBusinesses: 20,
  barLiveDrops: 10,
  tickerClaims24h: 1,
  stripLiveDrops: 6,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface StatsInput {
  businesses: { id: string; isDemo?: boolean; name: string; city: string }[];
  drops: { id: string; businessId: string; status: string }[];
  claims: { id: string; dropId: string; tier: Tier; claimedAt: string; redeemedAt?: string; billKobo?: number }[];
}

/** The real figures: demo businesses, their drops and their claims never count. */
export function platformStats(input: StatsInput, now: Date): PlatformStats {
  const real = new Map(input.businesses.filter((b) => !b.isDemo).map((b) => [b.id, b]));
  const drops = input.drops.filter((d) => real.has(d.businessId));
  const dropOwner = new Map(drops.map((d) => [d.id, d.businessId]));
  const claims = input.claims.filter((c) => dropOwner.has(c.dropId));
  const live = drops.filter((d) => d.status === "live").length;
  const recent = claims
    .filter((c) => now.getTime() - new Date(c.claimedAt).getTime() < DAY_MS)
    .sort((a, b) => b.claimedAt.localeCompare(a.claimedAt))
    .slice(0, 12)
    .map((c) => {
      const b = real.get(dropOwner.get(c.dropId)!)!;
      return { id: c.id, city: b.city, tier: c.tier, businessName: b.name, at: c.claimedAt };
    });
  return statsFromTotals(
    { tikkasClaimed: claims.length, businesses: real.size, dropsLive: live, recordedSales: claims.reduce((x, c) => x + (c.redeemedAt && c.billKobo ? c.billKobo : 0), 0) / 100, recent },
    now,
  );
}

/** Totals (from the database's platform_stats(), or worked out above) plus which blocks may show. */
export function statsFromTotals(t: Omit<PlatformStats, "show" | "asOf">, now: Date): PlatformStats {
  return {
    ...t,
    show: {
      bar: t.businesses >= THRESHOLDS.barBusinesses && t.dropsLive >= THRESHOLDS.barLiveDrops,
      ticker: t.recent.length >= THRESHOLDS.tickerClaims24h,
      strip: t.dropsLive >= THRESHOLDS.stripLiveDrops,
    },
    asOf: now.toISOString(),
  };
}

/**
 * The homepage's live totals, "so far on Tikka" (supabase/migrations/20261231220000_homepage_totals_add_up.sql).
 * Every payment is counted once, as drop money or as other money, so the two add up to the total.
 */
export interface HomeTotals {
  /** Everything businesses took in on Tikka, in kobo: dropKobo + otherKobo. */
  totalKobo: number;
  /** What drops brought in, in kobo: counter bills for used Tikkas, payment links for a Tikka, bookings made with one. */
  dropKobo: number;
  /** Every other deposit, payment on a booking or sale, and payment link, in kobo. */
  otherKobo: number;
  bookings: number;
  /** People who came in at least once, one per client per business. */
  clients: number;
}

/** The numbers to show, in order (the total first); a zero is left out so the strip never shows "0". */
export function homeTotalItems(t: HomeTotals): { key: keyof HomeTotals; value: string; label: string }[] {
  const naira = (k: number) => "₦" + Math.round(k / 100).toLocaleString("en-NG");
  const items: { key: keyof HomeTotals; value: string; label: string }[] = [
    { key: "totalKobo", value: naira(t.totalKobo), label: "Taken in by businesses on Tikka" },
    { key: "dropKobo", value: naira(t.dropKobo), label: "Brought in by offers" },
    { key: "otherKobo", value: naira(t.otherKobo), label: "From bookings and payment links" },
    { key: "bookings", value: t.bookings.toLocaleString("en-NG"), label: "Bookings made" },
    { key: "clients", value: t.clients.toLocaleString("en-NG"), label: "Clients who came in" },
  ];
  return items.filter((x) => t[x.key] > 0);
}
