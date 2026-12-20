"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getBusiness, isDbId } from "@/lib/data";
import { sendBookingAlert } from "@/lib/push";
import { getOwnerUser } from "@/lib/session";
import { dbAnswerTransfer, dbBookPartPaid, dbTransferRefundDone } from "@/lib/transfers-db";
import { EVENTS } from "@/lib/analytics";
import { trackServer } from "@/lib/analytics-server";

// Got it / Not received on a transfer a customer says they sent (docs/DIRECT_TRANSFERS.md). Owners
// only: the database checks it again.

/** part: less than the deposit came in, the time waits for the rest (leftKobo) until `until`. backKobo: paid over the price. */
export type TransferAnswer = { ok: true; kind: string; short?: boolean; leftKobo?: number; until?: string; backKobo?: number } | { ok: false; error: string };

function refresh() {
  revalidatePath("/app/check-payments");
  revalidatePath("/app");
  revalidatePath("/app/money");
  revalidatePath("/app/money/links");
  revalidatePath("/app/bookings");
}

export async function answerTransferAction(kind: "booking" | "link", id: string, received: boolean, kobo: number | null): Promise<TransferAnswer> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b || !isDbId(b.id)) return { ok: false, error: "Only the owner can confirm payments." };
  if (kind !== "booking" && kind !== "link") return { ok: false, error: "We couldn't find that payment." };
  if (kobo !== null && (!Number.isInteger(kobo) || kobo < 100)) return { ok: false, error: "Type the amount you got, like 6000." };
  const r = await dbAnswerTransfer(kind, id, received, kobo);
  refresh();
  if (r.kind === "received") {
    if (kind === "booking") after(() => sendBookingAlert(id));
    const businessId = b.id;
    after(() => trackServer(businessId, EVENTS.depositReceived, { via: "transfer", kind }));
    return { ok: true, kind: r.kind, short: r.short, backKobo: r.backKobo, leftKobo: r.leftKobo };
  }
  if (r.kind === "part") return { ok: true, kind: "part", leftKobo: r.leftKobo, until: r.until };
  if (r.kind === "not_received" || r.kind === "already") return { ok: true, kind: r.kind };
  if (r.kind === "taken") return { ok: true, kind: "taken" };
  if (r.kind === "bad_amount") return { ok: false, error: "Type the amount you got, like 6000." };
  // One deposit per booking (20261231640000_one_deposit_link.sql): a second link is closed, never counted.
  if (r.kind === "booking_paid") return { ok: false, error: "This booking's deposit is already paid with another link, so nothing was added. Check your bank app: if they paid twice, send the extra back." };
  if (r.kind === "cancelled") return { ok: false, error: "This payment link was closed, so nothing was added. If it was for a booking, its deposit is already counted." };
  return { ok: false, error: "That didn't save. Try again." };
}

/** Book them anyway: a part-paid booking is booked with what came in; the rest is paid on the day. */
export async function bookPartPaidAction(id: string): Promise<TransferAnswer> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b || !isDbId(b.id)) return { ok: false, error: "Only the owner can book this." };
  const r = await dbBookPartPaid(id);
  refresh();
  if (r.kind === "received") {
    after(() => sendBookingAlert(id));
    return { ok: true, kind: "received", backKobo: r.backKobo };
  }
  if (r.kind === "already") return { ok: true, kind: "already" };
  if (r.kind === "taken") return { ok: false, error: "Someone else booked that time after the wait ran out. Message them to pick another time, or send their money back." };
  return { ok: false, error: "That didn't save. Try again." };
}

/** "I've sent it back": the owner returned a part payment, or what was paid over the price. */
export async function refundDoneAction(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b || !isDbId(b.id)) return { ok: false, error: "Only the owner can do this." };
  const r = await dbTransferRefundDone(id);
  refresh();
  return r === "done" || r === "already" ? { ok: true } : { ok: false, error: "That didn't save. Try again." };
}
