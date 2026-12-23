"use server";

import { revalidatePath } from "next/cache";
import { phoneKey } from "@/lib/clients";
import { getBusiness } from "@/lib/data";
import { closeQuoteRequest, reopenQuoteRequest } from "@/lib/quote-requests-data";
import { bookQuote, cancelQuote, markQuoteSent, saveQuote, type BookQuoteResult, type SaveQuoteResult } from "@/lib/quotes-data";
import type { QuoteInput } from "@/lib/quotes";
import { getOwnerUser } from "@/lib/session";

// Quotes (lib/quotes.ts): owners make, send, cancel and book them. Owners only (rule 4).

export async function saveQuoteAction(id: string | null, input: QuoteInput, requestId?: string): Promise<SaveQuoteResult> {
  const user = await getOwnerUser();
  if (!user) return { kind: "not_found" };
  const b = await getBusiness(user);
  if (!b) return { kind: "not_found" };
  const phone = phoneKey(String(input.phone ?? ""));
  if (!phone) return { kind: "bad_phone" };
  const lines = Array.isArray(input.lines)
    ? input.lines.slice(0, 20).map((l) => ({ label: String(l?.label ?? "").slice(0, 60), kobo: Math.round(Number(l?.kobo) || 0) }))
    : [];
  const r = await saveQuote(user, b, id, {
    firstName: String(input.firstName ?? "").slice(0, 30),
    phone,
    title: String(input.title ?? "").slice(0, 60),
    startsAt: String(input.startsAt ?? ""),
    wholeDay: input.wholeDay !== false,
    minutes: Math.round(Number(input.minutes) || 60),
    place: input.place ? String(input.place).slice(0, 120) : undefined,
    lines,
    depositKobo: Math.round(Number(input.depositKobo) || 0),
    parts: (Array.isArray(input.parts) ? input.parts : []).slice(0, 5).map((p) => ({ kobo: Math.round(Number(p?.kobo) || 0), due: String(p?.due ?? "").slice(0, 10) })),
    note: input.note ? String(input.note).slice(0, 300) : undefined,
    days: Math.round(Number(input.days) || 7),
    team: Array.isArray(input.team) ? input.team.slice(0, 13).map((t) => ({ memberId: String(t?.memberId ?? ""), kobo: Math.round(Number(t?.kobo) || 0) })) : undefined,
    showTeam: input.showTeam !== false,
  });
  // Answering a bride's request: it leaves "Asked for a quote".
  if (r.kind === "saved" && requestId) await closeQuoteRequest(user, b, String(requestId), r.id);
  if (r.kind === "saved") revalidatePath("/app/quotes");
  return r;
}

/** "Done" on a request (they sorted it on WhatsApp), and Undo. */
export async function closeQuoteRequestAction(id: string): Promise<boolean> {
  const user = await getOwnerUser();
  if (!user) return false;
  const b = await getBusiness(user);
  if (!b) return false;
  const ok = await closeQuoteRequest(user, b, String(id));
  revalidatePath("/app/quotes");
  return ok;
}

export async function reopenQuoteRequestAction(id: string): Promise<boolean> {
  const user = await getOwnerUser();
  if (!user) return false;
  const b = await getBusiness(user);
  if (!b) return false;
  const ok = await reopenQuoteRequest(user, b, String(id));
  revalidatePath("/app/quotes");
  return ok;
}

export async function markQuoteSentAction(id: string): Promise<void> {
  const user = await getOwnerUser();
  if (!user) return;
  const b = await getBusiness(user);
  if (!b) return;
  await markQuoteSent(user, b, String(id));
  revalidatePath("/app/quotes");
}

export async function cancelQuoteAction(id: string): Promise<{ kind: "cancelled" | "booked" | "not_found" }> {
  const user = await getOwnerUser();
  if (!user) return { kind: "not_found" };
  const b = await getBusiness(user);
  if (!b) return { kind: "not_found" };
  const kind = await cancelQuote(user, b, String(id));
  revalidatePath("/app/quotes");
  return { kind };
}

/** "They paid me directly": books it, with what they paid by hand on the day they paid. */
export async function bookQuoteAction(id: string, paid: { kobo: number; method: string; paidAt?: string }): Promise<BookQuoteResult> {
  const user = await getOwnerUser();
  if (!user) return { kind: "not_found" };
  const b = await getBusiness(user);
  if (!b) return { kind: "not_found" };
  const method = paid.method === "cash" || paid.method === "card" ? paid.method : "transfer";
  const at = paid.paidAt && !Number.isNaN(Date.parse(paid.paidAt)) ? new Date(paid.paidAt).toISOString() : undefined;
  const r = await bookQuote(user, b, String(id), { kobo: Math.max(0, Math.round(Number(paid.kobo) || 0)), method, paidAt: at });
  if (r.kind === "booked" || r.kind === "already") revalidatePath("/app", "layout");
  return r;
}
