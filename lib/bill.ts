// A booking's money in one line (simpler money, step 2, 28 Nov 2026): what it costs, what's paid and
// what's left, worked out the same way for Calendar and Today. Before it's marked paid, from the
// booking (its price and deposit); after, from its sale (what was collected at the visit) plus the
// deposit. Pure, so both screens and the tests agree.

import { naira } from "./format";
import { owedOf, paidOf, type Sale } from "./ledger";
import { paymentsOf, type LaterPayment } from "./quote-parts";

export interface Bill {
  /** What it costs; null when the booking has no price yet. */
  totalKobo: number | null;
  paidKobo: number;
  leftKobo: number;
  /** Marked paid: the sale it was settled with (its total is changed under Still owed). */
  saleId?: string;
  /** That sale's own numbers, without the deposit: what Take payment works on (like People who owe you). */
  sale?: { totalKobo: number; paidKobo: number; item: string };
  /** A visit from their prepaid package covers it, or settled it (lib/packages.ts): only extras are left to pay. */
  package?: boolean;
  /** Covered by their free reward: nothing to collect (set_booking_free()). */
  free?: boolean;
}

/**
 * The owner said their free reward covers the whole visit (26 Dec 2026): it carries a Tikka, costs ₦0 and
 * is paid in full. An extra, a new total or a deposit makes it a normal bill again.
 */
export function freeWithTikka(b: { claimId?: string | null; priceKobo?: number | null; paidInFull?: boolean | null }): boolean {
  return !!b.claimId && !!b.paidInFull && b.priceKobo === 0;
}

/** "₦5,000 off any makeup", "20% off braids": it comes off the price by itself, so it's never asked about. */
export function moneyOffReward(reward: string): boolean {
  return /(₦\s?[\d,.]+k?|\d+\s?%)\s*off\b/i.test(reward);
}

export function bookingBill(
  b: { priceKobo?: number | null; depositPaidKobo?: number | null; depositCounts?: boolean | null; paidInFull?: boolean | null; claimId?: string | null },
  sale?: Pick<Sale, "id" | "totalKobo" | "payments" | "packageUse"> & { item?: string } | null,
): Bill {
  const deposit = b.depositPaidKobo ?? 0;
  const counts = b.depositCounts !== false;
  if (freeWithTikka(b) && (!sale || sale.totalKobo === 0)) return { totalKobo: 0, paidKobo: 0, leftKobo: 0, free: true, ...(sale ? { saleId: sale.id, sale: { totalKobo: 0, paidKobo: 0, item: sale.item ?? "" } } : {}) };
  if (sale) {
    const paidAtVisit = paidOf(sale as Sale);
    return {
      totalKobo: sale.totalKobo + (counts ? deposit : 0),
      paidKobo: paidAtVisit + (counts ? deposit : 0),
      leftKobo: Math.max(0, owedOf(sale as Sale)),
      saleId: sale.id,
      sale: { totalKobo: sale.totalKobo, paidKobo: paidAtVisit, item: sale.item ?? "" },
      ...(sale.packageUse ? { package: true } : {}),
    };
  }
  const price = b.priceKobo != null && b.priceKobo > 0 ? b.priceKobo : null;
  // A job passed from another business and already paid to them in full (lib/pass-job.ts).
  if (price === null && b.paidInFull && b.priceKobo === 0) return { totalKobo: 0, paidKobo: deposit, leftKobo: 0 };
  if (price === null) return { totalKobo: null, paidKobo: deposit, leftKobo: 0 };
  return { totalKobo: price, paidKobo: deposit, leftKobo: Math.max(0, counts ? price - deposit : price) };
}

const n = (kobo: number) => naira(kobo / 100);

/** "₦16,000 · ₦10,000 paid · ₦6,000 left", "Paid in full · ₦16,000", "No price yet", in owners' words. */
export function billLine(bill: Bill): string {
  if (bill.package) return bill.leftKobo > 0 ? `Prepaid visit · ${n(bill.leftKobo)} left for extras` : bill.paidKobo > 0 ? `Prepaid visit · ${n(bill.paidKobo)} paid for extras` : "Prepaid visit, already paid";
  if (bill.free) return "Free with their reward · nothing to pay";
  if (bill.totalKobo === null) return bill.paidKobo ? `${n(bill.paidKobo)} paid · no price yet` : "No price yet";
  if (bill.totalKobo === 0 && bill.paidKobo === 0) return "Nothing to collect";
  if (bill.leftKobo <= 0 && bill.paidKobo > 0) return `Paid in full · ${n(bill.paidKobo)}`;
  if (bill.leftKobo <= 0) return n(bill.totalKobo);
  if (bill.paidKobo > 0) return `${n(bill.totalKobo)} · ${n(bill.paidKobo)} paid · ${n(bill.leftKobo)} left`;
  return `${n(bill.totalKobo)} · nothing paid yet`;
}

/** How money came in: the sale's methods, plus "online" for a deposit paid through the booking sheet. */
export type TakenHow = "cash" | "transfer" | "card" | "pay_link" | "online";

export const TAKEN_LABEL: Record<TakenHow, string> = { cash: "Cash", transfer: "Transfer", card: "Card", pay_link: "Payment link", online: "Online deposit" };

/**
 * What came in on a day, by how: every payment on a sale made that day, and every booking deposit
 * paid that day (whatever day the booking is for). A deposit paid by pay link counts once, on the
 * booking (the ledger leaves its own sale out).
 */
export function takenOn(
  isDay: (iso: string) => boolean,
  sales: Pick<Sale, "payments">[],
  bookings: { depositPaidKobo?: number | null; depositPaidAt?: string | null; depositMethod?: string | null; laterPayments?: LaterPayment[] | null; createdAt: string; status?: string }[],
): { totalKobo: number; by: Partial<Record<TakenHow, number>> } {
  const by: Partial<Record<TakenHow, number>> = {};
  const add = (how: TakenHow, kobo: number) => (by[how] = (by[how] ?? 0) + kobo);
  for (const s of sales) for (const p of s.payments) if (isDay(p.at)) add(p.method, p.kobo);
  for (const b of bookings) {
    if (!b.depositPaidKobo || b.status === "held") continue;
    for (const p of paymentsOf(b)) {
      if (!isDay(p.at)) continue;
      add(p.method === "cash" || p.method === "transfer" || p.method === "card" || p.method === "pay_link" ? p.method : "online", p.kobo);
    }
  }
  return { totalKobo: Object.values(by).reduce((n, k) => n + (k ?? 0), 0), by };
}

/**
 * The price list "Add to bill" offers: each service at its price (the first option's for services
 * with options), leaving out ones without a price. "Something else" covers the rest.
 */
export function billServices(services: { name: string; price?: number | null; options?: { price: number }[] }[]): { label: string; naira: number }[] {
  return services.map((s) => ({ label: s.name, naira: s.options?.[0]?.price ?? s.price ?? 0 })).filter((s) => s.naira > 0);
}

/**
 * Nothing left to pay before the visit (16 Dec 2026): marked paid in full, or a deposit that counts and
 * covers the price. Arrived then finishes the visit straight away (lib/finish-visit.ts).
 */
export function paidUpByDeposit(b: { priceKobo?: number | null; depositPaidKobo?: number | null; depositCounts?: boolean | null; paidInFull?: boolean | null }): boolean {
  if (b.paidInFull) return true;
  const price = b.priceKobo ?? 0;
  return price > 0 && b.depositCounts !== false && (b.depositPaidKobo ?? 0) >= price;
}

/* ------------------------------------------------- a payment that belongs to a booking (21 Dec 2026) */

// Maril kay, 21 Dec 2026: Lois had a booking with ₦10,000 left; the owner typed "Balance" into Add to
// bill (the price went up) and sent a new payment link (a second "walk-in" row). These keep a balance
// on its booking: Add to bill spots payment words, a new payment link asks about today's open booking,
// and Today offers to put a stray same-day sale on that booking.

/** Words that mean "they paid", not "they had something extra": Add to bill sends these to Take payment. */
const PAYMENT_WORDS = /\b(bal|bala|balac|balan|balanc|balance|bal\.|deposit|deposits|paid|payment|payments|pay|transfer|cash|remaining|rest)\b/i;

export function looksLikePayment(text: string): boolean {
  return PAYMENT_WORDS.test(text.trim());
}

/** A booking that's still open for money: what a payment for this person today belongs to. */
export interface OpenBooking {
  bookingId: string;
  name: string;
  service: string;
  startsAt: string;
  leftKobo: number;
}

/**
 * Their booking on this day (WAT), booked or here, not marked paid yet, with money left on its price.
 * The earliest if there are two. `hasSale` says a booking was marked paid already.
 */
export function openBookingFor(
  phone: string | undefined,
  bookings: { id: string; phone?: string; firstName: string; service: string; startsAt: string; status: string; priceKobo?: number | null; depositPaidKobo?: number | null; depositCounts?: boolean | null }[],
  hasSale: (bookingId: string) => boolean,
  sameDay: (iso: string) => boolean,
): OpenBooking | null {
  if (!phone) return null;
  const open = bookings
    .filter((b) => b.phone === phone && (b.status === "booked" || b.status === "arrived") && sameDay(b.startsAt) && !hasSale(b.id))
    .map((b) => ({ b, bill: bookingBill(b) }))
    .filter(({ bill }) => bill.totalKobo !== null && bill.leftKobo > 0)
    .sort((x, y) => x.b.startsAt.localeCompare(y.b.startsAt));
  const hit = open[0];
  return hit ? { bookingId: hit.b.id, name: hit.b.firstName, service: hit.b.service, startsAt: hit.b.startsAt, leftKobo: hit.bill.leftKobo } : null;
}
