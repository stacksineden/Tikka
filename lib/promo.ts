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

/** The greeting on business pages (components/business/Season.tsx): the season with a countdown to
 *  2027 ("christmas"), then Happy New Year through 2 January (WAT), then nothing. */
export const GREETING = { christmas: CHRISTMAS.from, newYear: "2027-01-01T00:00:00+01:00", until: "2027-01-03T00:00:00+01:00" } as const;

export function greetingAt(now = new Date()): "christmas" | "newyear" | null {
  if (!inWindow({ from: GREETING.christmas, until: GREETING.until }, now)) return null;
  return now.getTime() < new Date(GREETING.newYear).getTime() ? "christmas" : "newyear";
}

/** Days, hours, minutes and seconds left until a moment, or null once it has come. */
export function countdownTo(at: string, now: number): [number, number, number, number] | null {
  const s = Math.ceil((new Date(at).getTime() - now) / 1000);
  if (s <= 0) return null;
  return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
}

/** The inline script that marks the page before it paints: the season (the hat and the homepage's
 *  lights) and the greeting on business pages. Everything shows by CSS. */
export const SEASON_SCRIPT = `(function(){var n=Date.now();if(n>=${new Date(GREETING.christmas).getTime()}&&n<${new Date(GREETING.until).getTime()})document.documentElement.dataset.greet=n<${new Date(GREETING.newYear).getTime()}?"christmas":"newyear";if(n>=${new Date(CHRISTMAS.from).getTime()}&&n<${new Date(CHRISTMAS.until).getTime()})document.documentElement.dataset.season="christmas";try{var s=sessionStorage;if(s.getItem("tikka.lit"))document.documentElement.dataset.lit="1";else if(location.pathname==="/"||location.pathname==="/business"){s.setItem("tikka.lit","1");setTimeout(function(){document.documentElement.dataset.lit="1"},4000)}}catch(e){}})();`;
