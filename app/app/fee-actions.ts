"use server";

import { revalidatePath } from "next/cache";
import { dbSetFeePayer } from "@/lib/customer-fee-db";
import { getBusiness, isDbId } from "@/lib/data";
import type { FeePayer } from "@/lib/fees";
import { getOwnerUser } from "@/lib/session";

// Who pays the fee on payment links and online deposits (lib/fees.ts): the owner's choice. The
// database checks the owner again; links and bookings already made keep their own rule.

export async function setFeePayerAction(payer: FeePayer): Promise<{ ok: boolean; feePayer?: FeePayer }> {
  if (payer !== "customer" && payer !== "business") return { ok: false };
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b || !isDbId(b.id)) return { ok: false };
  const r = await dbSetFeePayer(b.id, payer);
  if (!r) return { ok: false };
  revalidatePath("/app/settings/get-paid");
  revalidatePath("/app/bookings");
  revalidatePath("/app/money");
  return { ok: true, feePayer: r.feePayer };
}
