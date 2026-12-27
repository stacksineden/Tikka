"use server";

import { revalidatePath } from "next/cache";
import { phoneKey } from "@/lib/clients";
import { markOf } from "@/lib/follow-up";
import { markFollowUp, saveAftercare, saveBackOffer, saveRebookDays } from "@/lib/follow-up-data";
import { getOwnerUser } from "@/lib/session";

// Follow up (lib/follow-up.ts): Send and Done record the row so it leaves the list. Owners only.

const KINDS = new Set(["started", "claimed", "expiring", "aftercare", "unused", "next_visit", "due", "friend", "review", "back", "birthday"]);

export async function markFollowUpAction(input: { phone: string; kind: string; ref: string; skipped?: boolean; undo?: boolean }): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  const phone = phoneKey(input.phone);
  if (!user || !phone || !KINDS.has(input.kind) || !input.ref || input.ref.length > 80) return { ok: false };
  // "unused" is kept as a "claimed" mark with its own ref (markOf), so the database needs nothing new.
  const m = markOf(input.kind, input.ref);
  if (m.ref.length > 80) return { ok: false };
  const ok = await markFollowUp(user, { phone, kind: m.kind, ref: m.ref, skipped: !!input.skipped }, !!input.undo);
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

/** Aftercare tips for one service, in the owner's words; null: back to Tikka's; "": none for it. */
export async function saveAftercareAction(service: string, tips: string | null): Promise<{ ok: boolean; error?: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Only the owner can change this." };
  const r = await saveAftercare(user, String(service ?? "").slice(0, 120), tips === null ? null : String(tips).slice(0, 600));
  if (r === "needs_plus") return { ok: false, error: "Aftercare is part of Tikka Plus." };
  if (r !== "saved") return { ok: false, error: "Keep the tips under 500 characters." };
  revalidatePath("/app", "layout");
  return { ok: true };
}
