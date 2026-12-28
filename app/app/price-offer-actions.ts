"use server";

import { revalidatePath } from "next/cache";
import { getBusiness } from "@/lib/data";
import type { LastPrice } from "@/lib/price-offers";
import { answerPriceOffer, getPriceOffers, setBudgets, setLastPrices } from "@/lib/price-offers-data";
import { getOwnerUser } from "@/lib/session";

// Price offers (lib/price-offers.ts). Owners only; the database checks every one again.

type Done = { ok: true } | { ok: false; error: string };
const SIGN_IN = { ok: false as const, error: "Sign in again." };
const SAY: Record<string, string> = {
  too_high: "The last price can't be more than the price.",
  bad_price: "Check the amount and try again.",
  not_found: "Save the service first, then its last price.",
  booked: "They've already booked with this price.",
};

async function me() {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  return user && b ? { user, b } : null;
}
function answer(kind: string, ok: string[]): Done {
  if (!ok.includes(kind)) return { ok: false, error: SAY[kind] ?? "That didn't save. Try again." };
  revalidatePath("/app", "layout");
  return { ok: true };
}
const kobo = (n: unknown) => Math.round((Number(n) || 0) * 100);

/** The owner's last prices, for the service sheet. null: clients can't tell them a budget, so nothing to show. */
export async function lastPricesAction(): Promise<LastPrice[] | null> {
  const m = await me();
  const book = m ? await getPriceOffers(m.user, m.b) : null;
  return book?.on ? book.last : null;
}

/** Yes or no to "Do you want clients to tell you their budget?". The screen refreshes itself. */
export async function setBudgetsAction(on: boolean): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  return (await setBudgets(m.user, m.b, on === true)) ? { ok: true } : { ok: false, error: "That didn't save. Try again." };
}

export async function saveLastPricesAction(list: { service: string; was?: string; prices: { option?: string; naira: number }[] }[]): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  for (const x of list.slice(0, 100)) {
    const r = await setLastPrices(m.user, m.b, String(x.service), x.prices.slice(0, 20).map((p) => ({ option: p.option ? String(p.option) : undefined, kobo: kobo(p.naira) })), x.was ? String(x.was) : undefined);
    if (r !== "saved") return answer(r, ["saved"]);
  }
  return answer("saved", ["saved"]);
}

/** naira null: not this time. */
export async function answerPriceOfferAction(id: string, naira: number | null): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  return answer(await answerPriceOffer(m.user, m.b, String(id), naira === null ? null : kobo(naira)), ["agreed", "declined"]);
}
