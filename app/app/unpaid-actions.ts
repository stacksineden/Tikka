"use server";

import { revalidatePath } from "next/cache";
import { getBusiness, isDbId } from "@/lib/data";
import { dbDismissUnpaidHold } from "@/lib/payment-tries";
import { getOwnerUser } from "@/lib/session";

/** "Done" on Didn't finish paying: hides that customer's unpaid holds (owner only, checked again in SQL). */
export async function dismissUnpaidAction(bookingId: string): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  if (!user || !isDbId(bookingId)) return { ok: false };
  const b = await getBusiness(user);
  if (!b || !isDbId(b.id)) return { ok: false };
  const ok = await dbDismissUnpaidHold(b.id, bookingId);
  if (ok) {
    revalidatePath("/app");
    revalidatePath("/app/bookings");
  }
  return { ok };
}
