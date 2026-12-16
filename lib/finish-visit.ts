import "server-only";

// One visit, one bill (16 Dec 2026). A booking they came to is finished once it has its bill (a sale):
// that's what makes it "done" on Today, gives it a receipt and refreshes the loyalty card. A booking
// whose deposit already covered the whole price used to stop at "Came in" when the owner tapped Arrived
// (Calendar, or They're here on Today) without pressing Finish: it fell off Today the next day with no
// receipt (Aisha at Maril kay, 15 Dec). Now Arrived finishes it straight away, with nothing to collect.

import { paidUpByDeposit } from "./bill";
import { getBookings } from "./bookings-data";
import { getBusiness } from "./data";
import { getLedger, recordSale } from "./ledger-data";
import { afterVisit } from "./loyalty-data";
import type { SessionUser } from "./types";

/**
 * Gives a booking its bill when it came in and nothing is left to pay; returns the bill's id (also
 * when it already had one), or null when money is still to be taken (Today's Take payment does that).
 * Owners only: staff mark Arrived but never touch money.
 */
export async function finishIfPaid(user: SessionUser, bookingId: string): Promise<{ saleId: string; loyalty?: string } | null> {
  if (user.role !== "owner") return null;
  const now = new Date();
  const [bookings, ledger] = await Promise.all([getBookings(user, new Date(now.getTime() - 400 * 86_400_000), new Date(now.getTime() + 2 * 86_400_000)), getLedger(user)]);
  const b = bookings.find((x) => x.id === bookingId);
  if (!b || b.status !== "arrived") return null;
  const had = ledger.sales.find((s) => s.bookingId === bookingId);
  if (had) return { saleId: had.id };
  if (!paidUpByDeposit(b)) return null;
  const item = b.detail ? `${b.service}, ${b.detail.toLowerCase()}` : b.service;
  const saleId = await recordSale(user, { bookingId, name: b.firstName, item, totalNaira: 0, paidNaira: 0, method: "cash", phone: b.phone }, now);
  if (!saleId) return null;
  const biz = await getBusiness(user);
  const loyalty = biz ? await afterVisit(user, biz, b.phone).catch(() => undefined) : undefined;
  return { saleId, loyalty };
}

/** Undo on an Arrived booking: a bill made only to finish it (nothing on it, nothing paid) goes again. */
export async function unfinishIfEmpty(user: SessionUser, bookingId: string, remove: (saleId: string) => Promise<unknown>): Promise<void> {
  if (user.role !== "owner") return;
  const sale = (await getLedger(user)).sales.find((s) => s.bookingId === bookingId);
  if (sale && sale.totalKobo === 0 && sale.payments.length === 0) await remove(sale.id);
}
