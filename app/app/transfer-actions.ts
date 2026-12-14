"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getBusiness, isDbId } from "@/lib/data";
import { sendBookingAlert } from "@/lib/push";
import { getOwnerUser } from "@/lib/session";
import { dbAnswerTransfer } from "@/lib/transfers-db";
import { EVENTS } from "@/lib/analytics";
import { trackServer } from "@/lib/analytics-server";

// Got it / Not received on a transfer a customer says they sent (docs/DIRECT_TRANSFERS.md). Owners
// only: the database checks it again.

export type TransferAnswer = { ok: true; kind: string; short?: boolean } | { ok: false; error: string };

export async function answerTransferAction(kind: "booking" | "link", id: string, received: boolean, kobo: number | null): Promise<TransferAnswer> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b || !isDbId(b.id)) return { ok: false, error: "Only the owner can confirm payments." };
  if (kind !== "booking" && kind !== "link") return { ok: false, error: "We couldn't find that payment." };
  if (kobo !== null && (!Number.isInteger(kobo) || kobo < 100)) return { ok: false, error: "Type the amount you got, like 6000." };
  const r = await dbAnswerTransfer(kind, id, received, kobo);
  revalidatePath("/app/check-payments");
  revalidatePath("/app");
  revalidatePath("/app/money");
  revalidatePath("/app/money/links");
  revalidatePath("/app/bookings");
  if (r.kind === "received") {
    if (kind === "booking") after(() => sendBookingAlert(id));
    const businessId = b.id;
    after(() => trackServer(businessId, EVENTS.depositReceived, { via: "transfer", kind }));
    return { ok: true, kind: r.kind, short: r.short };
  }
  if (r.kind === "not_received" || r.kind === "already") return { ok: true, kind: r.kind };
  if (r.kind === "taken") return { ok: false, error: "Someone else booked that time after this hold ran out. Message them to pick another time, or to send their money back." };
  if (r.kind === "bad_amount") return { ok: false, error: "Type the amount you got, like 6000." };
  return { ok: false, error: "That didn't save. Try again." };
}
