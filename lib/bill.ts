// A booking's money in one line (simpler money, step 2, 28 Nov 2026): what it costs, what's paid and
// what's left, worked out the same way for Calendar and Today. Before it's marked paid, from the
// booking (its price and deposit); after, from its sale (what was collected at the visit) plus the
// deposit. Pure, so both screens and the tests agree.

import { naira } from "./format";
import { owedOf, paidOf, type Sale } from "./ledger";

export interface Bill {
  /** What it costs; null when the booking has no price yet. */
  totalKobo: number | null;
  paidKobo: number;
  leftKobo: number;
  /** Marked paid: the sale it was settled with (its total is changed under Still owed). */
  saleId?: string;
}

export function bookingBill(
  b: { priceKobo?: number | null; depositPaidKobo?: number | null; depositCounts?: boolean | null },
  sale?: Pick<Sale, "id" | "totalKobo" | "payments"> | null,
): Bill {
  const deposit = b.depositPaidKobo ?? 0;
  const counts = b.depositCounts !== false;
  if (sale) {
    const paidAtVisit = paidOf(sale as Sale);
    return {
      totalKobo: sale.totalKobo + (counts ? deposit : 0),
      paidKobo: paidAtVisit + (counts ? deposit : 0),
      leftKobo: Math.max(0, owedOf(sale as Sale)),
      saleId: sale.id,
    };
  }
  const price = b.priceKobo != null && b.priceKobo > 0 ? b.priceKobo : null;
  if (price === null) return { totalKobo: null, paidKobo: deposit, leftKobo: 0 };
  return { totalKobo: price, paidKobo: deposit, leftKobo: Math.max(0, counts ? price - deposit : price) };
}

const n = (kobo: number) => naira(kobo / 100);

/** "₦16,000 · ₦10,000 paid · ₦6,000 left", "Paid in full · ₦16,000", "No price yet", in owners' words. */
export function billLine(bill: Bill): string {
  if (bill.totalKobo === null) return bill.paidKobo ? `${n(bill.paidKobo)} paid · no price yet` : "No price yet";
  if (bill.leftKobo <= 0 && bill.paidKobo > 0) return `Paid in full · ${n(bill.paidKobo)}`;
  if (bill.leftKobo <= 0) return n(bill.totalKobo);
  if (bill.paidKobo > 0) return `${n(bill.totalKobo)} · ${n(bill.paidKobo)} paid · ${n(bill.leftKobo)} left`;
  return `${n(bill.totalKobo)} · nothing paid yet`;
}
