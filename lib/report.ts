// The drop report (PRD B6, TECH_PLAN §12 get_drop_report): what a drop brought in, by its goal.
// Pure maths over the drop's redeemed Tikkas. Sales are "recorded" (what staff typed at the
// counter), never "earned"; reward costs are "estimated".

import { count, naira } from "./format";
import type { Goal } from "./templates";
import type { RewardType } from "./types";
import { validDaysLabel } from "./visit";

export interface ReportClaim {
  kind: "drop" | "bounce_back";
  redeemed: boolean;
  /** Bill typed at the counter, in kobo. */
  billKobo?: number;
  /** As marked at the counter. */
  customerStatus?: "new" | "returning";
  reward: { type: RewardType; value: number | null; costKobo?: number | null };
}

/** What the drop cost in Tikka fees: a payment, or one of the ways to publish without paying. */
export type DropFee = { kind: "paid"; amountKobo: number } | { kind: "free" | "pack" | "earned" | "gift" | "plus" };

/** More from the database: money from bookings made with the drop's Tikkas, and "Share my Tikka" taps. */
export interface ReportExtra {
  bookingKobo?: number;
  bookings?: number;
  shares?: number;
}

export interface DropReport {
  headline: string;
  customers: number;
  newCustomers: number;
  returningCustomers: number;
  recordedSalesKobo: number;
  /** Paid online for the drop's Tikkas (pay links from Leads), live only. */
  paidOnlineKobo?: number;
  /** Paid on bookings made with the drop's Tikkas (deposits and what was paid at the visit). */
  bookingKobo: number;
  /** Bookings made with the drop's Tikkas (not cancelled). */
  bookings: number;
  /** "Share my Tikka" taps (one per person per day). */
  shares: number;
  /** "You gave ₦35,000 in gifts, they spent ₦208,000": once anyone came in. */
  gaveLine: string | null;
  estimatedRewardCostKobo: number;
  /** Free items with no cost entered, left out of the estimate. */
  freeItemsWithoutCost: number;
  feeKobo: number;
  feeLabel: string;
  /** (estimated reward cost + fee) ÷ customers; per new customer for new-customer drops. */
  costPerCustomerKobo: number | null;
  costPerLabel: "per customer" | "per new customer";
  /** Customers who paid something on top of their reward. */
  spentBeyondReward: number;
  /** Next-visit Tikkas redeemed. */
  cameBack: number;
}

/** The business's estimated cost of one redeemed reward. */
export function rewardCost(r: ReportClaim["reward"], billKobo = 0): { kobo: number; known: boolean } {
  switch (r.type) {
    case "percent_off":
      return { kobo: Math.round((billKobo * (r.value ?? 0)) / 100), known: true };
    case "naira_off":
      return { kobo: (r.value ?? 0) * 100, known: true };
    case "free_item":
      return r.costKobo != null ? { kobo: r.costKobo, known: true } : { kobo: 0, known: false };
    default:
      return { kobo: 0, known: true };
  }
}

const FEE_LABEL: Record<Exclude<DropFee["kind"], "paid">, string> = {
  free: "Free drop",
  pack: "Season pack",
  earned: "Free (the drop you earned)",
  gift: "Free (a drop from Tikka)",
  plus: "With Tikka Plus",
};

export function dropReport(drop: { goal?: Goal; validWeekdays?: number[] | null }, claims: ReportClaim[], fee: DropFee, paidOnlineKobo = 0, extra: ReportExtra = {}): DropReport {
  const bookingKobo = extra.bookingKobo ?? 0;
  const used = claims.filter((c) => c.kind === "drop" && c.redeemed);
  const customers = used.length;
  const newCustomers = used.filter((c) => c.customerStatus !== "returning").length;
  const sales = used.reduce((x, c) => x + (c.billKobo ?? 0), 0);
  let cost = 0;
  let unknown = 0;
  for (const c of used) {
    const r = rewardCost(c.reward, c.billKobo);
    cost += r.kobo;
    if (!r.known) unknown++;
  }
  const feeKobo = fee.kind === "paid" ? fee.amountKobo : 0;
  const perNew = drop.goal === "new_customers";
  const base = perNew ? newCustomers : customers;
  // What it brought in: what staff typed at the counter, what was paid online for its Tikkas, and
  // what was paid on bookings made with them.
  const brought = sales + paidOnlineKobo + bookingKobo;
  const recorded = `${naira(brought / 100)} recorded`;
  const headline =
    drop.goal === "bring_back"
      ? `${count(customers)} customer${customers === 1 ? "" : "s"} came back · ${recorded}`
      : drop.goal === "quiet_days"
        ? `${count(customers)} customer${customers === 1 ? "" : "s"} on ${drop.validWeekdays?.length ? validDaysLabel(drop.validWeekdays).replace(/^Valid | only$/g, "") : "your quiet days"} · ${recorded}`
        : `${count(newCustomers)} new customer${newCustomers === 1 ? "" : "s"} · ${recorded}`;
  return {
    headline,
    customers,
    newCustomers,
    returningCustomers: customers - newCustomers,
    recordedSalesKobo: sales,
    paidOnlineKobo,
    bookingKobo,
    bookings: extra.bookings ?? 0,
    shares: extra.shares ?? 0,
    gaveLine: customers > 0 ? `You gave ${naira(cost / 100)} in gifts, they spent ${naira(brought / 100)}` : null,
    estimatedRewardCostKobo: cost,
    freeItemsWithoutCost: unknown,
    feeKobo,
    feeLabel: fee.kind === "paid" ? naira(fee.amountKobo / 100) : FEE_LABEL[fee.kind],
    costPerCustomerKobo: base > 0 ? Math.round((cost + feeKobo) / base) : null,
    costPerLabel: perNew ? "per new customer" : "per customer",
    spentBeyondReward: used.filter((c) => (c.billKobo ?? 0) > 0).length,
    cameBack: claims.filter((c) => c.kind === "bounce_back" && c.redeemed).length,
  };
}

/**
 * "4 of 10 came back again" (the second visit, phase 4): of the people who came in with this drop's
 * Tikka, how many have come in again on a later day (WAT), in any way: a booking they came to, a sale,
 * a next-visit Tikka or a past visit the owner added. Worked out from the client book each time.
 */
export function cameBackAgain(
  leads: { phone: string; dropId: string; redeemedAt?: string }[],
  clients: { phone?: string; history: { at: string; status: string }[] }[],
  dropId: string,
): { came: number; of: number } {
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(iso));
  const first = new Map<string, string>();
  for (const l of leads) {
    if (l.dropId !== dropId || !l.redeemedAt) continue;
    const was = first.get(l.phone);
    if (!was || l.redeemedAt < was) first.set(l.phone, l.redeemedAt);
  }
  const byPhone = new Map(clients.filter((c) => c.phone).map((c) => [c.phone!, c]));
  let came = 0;
  for (const [phone, at] of first) {
    const used = day(at);
    const c = byPhone.get(phone);
    if (c?.history.some((v) => (v.status === "came" || v.status === "used" || v.status === "paid") && day(v.at) > used)) came++;
  }
  return { came, of: first.size };
}
