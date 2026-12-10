"use server";

// The loyalty card (Tikka Plus; lib/loyalty.ts, lib/loyalty-data.ts). Owners only: the database
// checks again for real businesses.

import { revalidatePath } from "next/cache";
import { getBusiness } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";
import { phoneKey } from "@/lib/clients";
import { cardMessage, type LoyaltyReward } from "@/lib/loyalty";
import { loyaltyForPhone, saveProgram, setLoyaltyOn, tokenFor, markCardSent } from "@/lib/loyalty-data";

const WHY: Record<string, string> = {
  plus: "The loyalty card comes with Tikka Plus.",
  bad_size: "Pick how many visits are on a card.",
  bad_min: "Check the minimum spend.",
  bad_reward: "Check the rewards: a priced service from your list, ₦100 or more off, 5% to 100% off, or your own words (like Free photoshoot).",
  error: "That didn't save. Try again.",
};

function cleanReward(r: unknown): LoyaltyReward | null {
  const x = r as Partial<LoyaltyReward> & { serviceId?: string; kobo?: number; percent?: number; text?: string } | null;
  if (!x || typeof x !== "object") return null;
  if (x.kind === "service" && typeof x.serviceId === "string") return { kind: "service", serviceId: x.serviceId, name: "", priceKobo: 0 };
  if (x.kind === "amount" && Number.isFinite(Number(x.kobo))) return { kind: "amount", kobo: Math.round(Number(x.kobo)) };
  if (x.kind === "percent" && Number.isFinite(Number(x.percent))) return { kind: "percent", percent: Math.round(Number(x.percent)) };
  if (x.kind === "own" && typeof x.text === "string") return { kind: "own", text: x.text.slice(0, 40) };
  return null;
}

export async function saveLoyaltyAction(input: { size: number; half: unknown; full: unknown; friend: unknown; minNaira: number; countPast: boolean }): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b) return { ok: false, error: WHY.error };
  const full = cleanReward(input.full);
  if (!full) return { ok: false, error: "Say what they get when the card is full." };
  const min = Math.round(Number(input.minNaira) || 0);
  if (min < 0 || min > 10_000_000) return { ok: false, error: WHY.bad_min };
  const r = await saveProgram(user, b, { size: Math.round(Number(input.size)), half: cleanReward(input.half), full, friend: cleanReward(input.friend), minKobo: min * 100, countPast: input.countPast !== false });
  if (r !== "saved") return { ok: false, error: WHY[r] ?? WHY.error };
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function setLoyaltyOnAction(on: boolean): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false };
  const ok = await setLoyaltyOn(user, on === true);
  if (ok) revalidatePath("/app", "layout");
  return { ok };
}

/** "Send their card": the card's link and a message for the owner's own WhatsApp. */
export async function sendCardAction(phone: string): Promise<{ ok: true; url: string; message: string; phone: string; sentAt: string | null } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  const key = phoneKey(phone);
  if (!user || !b || !key) return { ok: false, error: "That didn't work. Try again." };
  const { data, row } = await loyaltyForPhone(user, b, key);
  if (!data.program || !row) return { ok: false, error: "Turn on your loyalty card first." };
  // The first message introduces the card; later ones are a catch-up.
  const first = !data.sent[key];
  const token = await tokenFor(user, row);
  if (!token) return { ok: false, error: "That didn't work. Try again." };
  const url = `${siteUrl()}/l/${token}`;
  const sentAt = await markCardSent(user, key);
  revalidatePath("/app/loyalty");
  return { ok: true, url, phone: key, sentAt, message: cardMessage({ name: row.client.name, business: b.name, state: row.state, program: data.program, url, first }) };
}
