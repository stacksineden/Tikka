import type { Client, ClientVisit } from "./clients";
import type { Review } from "./types";

// Your year on Tikka (22 Dec 2026, docs/PLUS_PHASES.md): free for every business. Worked out from the
// client book each time, never stored. A visit counts when they came (came, used or paid), on its day
// in WAT; visits the owner added from before Tikka ("Add a past visit") and payments towards another
// visit aren't visits. Money is what was recorded for this year's visits (deposits, payments at the
// counter, payment links), the same money the client book shows.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface YearReview {
  year: number;
  /** People who came in at least once this year. */
  customers: number;
  /** Of them, people whose first visit ever was this year. */
  newCustomers: number;
  visits: number;
  /** People who came in 3 or more times this year. */
  regulars: number;
  moneyKobo: number;
  /** Visits in each month, January first. */
  months: number[];
  busiestMonth?: { name: string; visits: number };
  topService?: { name: string; times: number };
  tikkasUsed: number;
  reviews: { count: number; average: number };
}

const CAME: ClientVisit["status"][] = ["came", "used", "paid"];

/** The WAT calendar year and month (0-11) of an instant. */
function watYearMonth(iso: string): [number, number] {
  const d = new Date(new Date(iso).getTime() + 3600_000);
  return [d.getUTCFullYear(), d.getUTCMonth()];
}

/** A visit that counts: they came, it isn't a past visit or a payment towards another visit, and it's not in the future. */
export function counts(v: ClientVisit, now: Date): boolean {
  return CAME.includes(v.status) && v.kind !== "past" && !v.towards && new Date(v.at).getTime() <= now.getTime();
}

/** Which year to show: January still looks back at the year just gone; the rest of the year shows the year so far. */
export function reviewYear(now: Date): number {
  const [y, m] = watYearMonth(now.toISOString());
  return m === 0 ? y - 1 : y;
}

export function yearReview(clients: Client[], reviews: Review[], year: number, now: Date): YearReview {
  const inYear = (iso: string) => watYearMonth(iso)[0] === year;
  const months = Array<number>(12).fill(0);
  const services = new Map<string, number>();
  let customers = 0;
  let newCustomers = 0;
  let visits = 0;
  let regulars = 0;
  let moneyKobo = 0;
  let tikkasUsed = 0;

  for (const c of clients) {
    let mine = 0;
    let first: string | undefined;
    for (const v of c.history) {
      // Their first ever visit, past visits included: someone who came before Tikka isn't new.
      if (CAME.includes(v.status) && !v.towards && (!first || v.at < first)) first = v.at;
      if (!inYear(v.at) || new Date(v.at).getTime() > now.getTime()) continue;
      if (v.towards && v.kind !== "past") moneyKobo += v.paidKobo;
      if (!counts(v, now)) continue;
      mine++;
      months[watYearMonth(v.at)[1]]++;
      moneyKobo += v.paidKobo;
      if (v.kind === "tikka" || v.tikka?.used) tikkasUsed++;
      const name = v.title.trim();
      if (name && v.kind !== "tikka") services.set(name, (services.get(name) ?? 0) + 1);
    }
    if (mine === 0) continue;
    customers++;
    visits += mine;
    if (mine >= 3) regulars++;
    if (first && inYear(first)) newCustomers++;
  }

  const best = months.reduce((b, n, i) => (n > months[b] ? i : b), 0);
  const top = [...services.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const mineReviews = reviews.filter((r) => r.status !== "hidden" && inYear(r.at));
  const average = mineReviews.length ? Math.round((mineReviews.reduce((n, r) => n + r.rating, 0) / mineReviews.length) * 10) / 10 : 0;

  return {
    year,
    customers,
    newCustomers,
    visits,
    regulars,
    moneyKobo,
    months,
    busiestMonth: months[best] > 0 ? { name: MONTHS[best], visits: months[best] } : undefined,
    topService: top ? { name: top[0], times: top[1] } : undefined,
    tikkasUsed,
    reviews: { count: mineReviews.length, average },
  };
}

/** Whether Today shows the "Your year" card: from 15 December to the end of January (WAT). */
export function yearCardSeason(now: Date): boolean {
  const d = new Date(now.getTime() + 3600_000);
  const m = d.getUTCMonth();
  return (m === 11 && d.getUTCDate() >= 15) || m === 0;
}
