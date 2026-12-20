// Sales Tikka runs for a while (supabase/migrations/20261231260000_christmas_sale.sql): the Plus
// price on sale, once per business, and Tikka Studio's discount. The database prices every payment;
// this file only shows it. Pure, shared by server and browser.

export interface PlusSale {
  id: string;
  label: string;
  priceKobo: number;
  /** The usual month's price (for "was ₦10,000"). */
  fullKobo: number | null;
  endsAt: string;
}

/** The Christmas season: the Santa hat on Tikka's logo and the sale pop-ups (10 Dec 2026 – 3 Jan 2027 WAT). */
export const CHRISTMAS = { from: "2026-12-10T00:00:00+01:00", until: "2027-01-04T00:00:00+01:00" } as const;

/**
 * Tikka Studio's Christmas offer (honoured when Tikka quotes; enquiries in the window are marked).
 * Ends with the Christmas sale on 21 Dec 2026 (docs/PLAN_2027.md); the Santa hat stays until 4 Jan.
 */
export const STUDIO_SALE = { percent: 50, endsAt: "2026-12-21T00:00:00+01:00" } as const;

export function inWindow(w: { from?: string; until: string }, now = new Date()): boolean {
  const t = now.getTime();
  return (!w.from || t >= new Date(w.from).getTime()) && t < new Date(w.until).getTime();
}

export function saleLive(sale: Pick<PlusSale, "endsAt"> | null | undefined, now = new Date()): boolean {
  return !!sale && now.getTime() < new Date(sale.endsAt).getTime();
}

/** "3 January": the last day of a sale that ends at midnight WAT. */
export function lastDayLabel(endsAt: string): string {
  const last = new Date(new Date(endsAt).getTime() - 1);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" }).format(last);
}

/** The inline script that marks the page as Christmas before it paints (the hat shows by CSS). */
export const SEASON_SCRIPT = `(function(){var n=Date.now();if(n>=${new Date(CHRISTMAS.from).getTime()}&&n<${new Date(CHRISTMAS.until).getTime()})document.documentElement.dataset.season="christmas";})();`;
