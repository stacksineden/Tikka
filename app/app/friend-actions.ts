"use server";

// Bring a friend (Tikka Plus; lib/bring-friend.ts). Owners only: the database checks again for real
// businesses.

import { revalidatePath } from "next/cache";
import { getBusiness } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";
import { getClients } from "@/lib/clients-data";
import { phoneKey } from "@/lib/clients";
import { friendUrl, linkMessage } from "@/lib/bring-friend";
import type { LoyaltyReward } from "@/lib/loyalty";
import { friendTokenFor, getLoyalty, saveFriendProgram, setFriendOn } from "@/lib/loyalty-data";

const WHY: Record<string, string> = {
  plus: "Bring a friend comes with Tikka Plus.",
  bad_reward: "Check the rewards: a priced service from your list, ₦100 or more off, 5% to 100% off, or your own words (like Free photoshoot).",
  error: "That didn't save. Try again.",
};

function cleanReward(r: unknown): LoyaltyReward | null {
  const x = r as { kind?: string; serviceId?: string; kobo?: number; percent?: number; text?: string } | null;
  if (!x || typeof x !== "object") return null;
  if (x.kind === "service" && typeof x.serviceId === "string") return { kind: "service", serviceId: x.serviceId, name: "", priceKobo: 0 };
  if (x.kind === "amount" && Number.isFinite(Number(x.kobo))) return { kind: "amount", kobo: Math.round(Number(x.kobo)) };
  if (x.kind === "percent" && Number.isFinite(Number(x.percent))) return { kind: "percent", percent: Math.round(Number(x.percent)) };
  if (x.kind === "own" && typeof x.text === "string") return { kind: "own", text: x.text.slice(0, 40) };
  return null;
}

export async function saveFriendAction(input: { welcome: unknown; thanks: unknown; on: boolean }): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b) return { ok: false, error: WHY.error };
  const welcome = cleanReward(input.welcome);
  const thanks = cleanReward(input.thanks);
  if (!welcome) return { ok: false, error: "Say what the friend gets." };
  if (!thanks) return { ok: false, error: "Say what your customer gets." };
  const r = await saveFriendProgram(user, b, { welcome, thanks, on: input.on === true });
  if (r !== "saved") return { ok: false, error: WHY[r] ?? WHY.error };
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function setFriendOnAction(on: boolean): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false };
  const ok = await setFriendOn(user, on === true);
  if (ok) revalidatePath("/app", "layout");
  return { ok };
}

/** "Send their link": their own link and a message for the owner's own WhatsApp. Only for someone who came in. */
export async function sendFriendLinkAction(phone: string): Promise<{ ok: true; phone: string; message: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  const key = phoneKey(phone);
  if (!user || !b || !key) return { ok: false, error: "That didn't work. Try again." };
  const [data, clients] = await Promise.all([getLoyalty(user), getClients(user)]);
  const p = data.friend;
  if (!p?.on || !p.welcome) return { ok: false, error: "Turn on Bring a friend first." };
  const client = clients.find((c) => c.phone === key);
  if (!client || client.visits < 1) return { ok: false, error: "Only customers who've come in can bring a friend." };
  const token = await friendTokenFor(user, client);
  if (!token) return { ok: false, error: "That didn't work. Try again." };
  return { ok: true, phone: key, message: linkMessage({ name: client.name, business: b.name, welcome: p.welcome, thanks: p.thanks, url: friendUrl(siteUrl(), b.slug, token) }) };
}
