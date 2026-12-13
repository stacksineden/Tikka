"use server";

import { revalidatePath } from "next/cache";
import { phoneKey } from "@/lib/clients";
import { markFollowUp, saveBackOffer, saveRebookDays } from "@/lib/follow-up-data";
import { getOwnerUser } from "@/lib/session";

// Follow up (lib/follow-up.ts): Send and Done record the row so it leaves the list. Owners only.

const KINDS = new Set(["claimed", "expiring", "next_visit", "due", "friend", "review", "back"]);

export async function markFollowUpAction(input: { phone: string; kind: string; ref: string; skipped?: boolean; undo?: boolean }): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  const phone = phoneKey(input.phone);
  if (!user || !phone || !KINDS.has(input.kind) || !input.ref || input.ref.length > 80) return { ok: false };
  const ok = await markFollowUp(user, { phone, kind: input.kind, ref: input.ref, skipped: !!input.skipped }, !!input.undo);
  if (ok) revalidatePath("/app", "layout");
  return { ok };
}

export async function saveBackOfferAction(offer: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can change this." };
  const ok = await saveBackOffer(user, String(offer ?? "").slice(0, 80));
  if (!ok) return { ok: false, error: "Use 3 to 60 characters, like: a free ₦3,000 add-on" };
  revalidatePath("/app/follow-up");
  return { ok: true };
}

export async function saveRebookDaysAction(serviceId: string, days: number | null): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false };
  const ok = await saveRebookDays(user, serviceId, days);
  if (ok) revalidatePath("/app/follow-up");
  return { ok };
}
