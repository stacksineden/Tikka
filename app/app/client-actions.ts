"use server";

// The client book (notes, birthdays, matching walk-ins). Owners only. Notes save to Supabase for real
// accounts (docs/DB_MOVE.md step 5); a customer saved without a number gets one through
// set_customer_phone() (real accounts) or the demo store.

import { revalidatePath } from "next/cache";
import { addClient, addPastVisit, editPastVisit, moveClientNote, removePastVisit, saveClientName, saveClientNote, type AddClientResult, type PastVisitResult } from "@/lib/clients-data";
import { forgiveNoShows } from "@/lib/bookings-data";
import { nameKey, phoneKey } from "@/lib/clients";
import { matchWalkIn } from "@/lib/ledger-data";
import { getOwnerUser } from "@/lib/session";

export async function saveClientNoteAction(key: string, note: { notes?: string; birthday?: string }) {
  const user = await getOwnerUser();
  if (!user) return { ok: false as const };
  const ok = await saveClientNote(user, key, note);
  revalidatePath("/app/leads", "layout");
  return { ok };
}

/** "Change their name to Mofyn" (a known number typed with another name) or "Change name" on their page: one name for the number everywhere. */
export async function saveClientNameAction(phone: string, name: string) {
  const user = await getOwnerUser();
  const p = phoneKey(phone);
  if (!user || !p) return { ok: false as const };
  const ok = await saveClientName(user, p, name);
  revalidatePath("/app", "layout");
  return { ok };
}

/** "Is this Ada Nwosu?" or "Add their number": the walk-in's sales join the customer with that number. */
export async function matchWalkInAction(walkInKey: string, name: string, phone: string) {
  const user = await getOwnerUser();
  const p = phoneKey(phone);
  if (!user || !p || walkInKey !== nameKey(name)) return { ok: false as const };
  if ((await matchWalkIn(user, name, p)) === null) return { ok: false as const };
  await moveClientNote(user, walkInKey, p);
  revalidatePath("/app", "layout");
  return { ok: true as const, key: p };
}

/** "Forgive missed bookings" (no-show protection): they pay the usual deposit again. Owners only. */
export async function forgiveNoShowsAction(phone: string) {
  const user = await getOwnerUser();
  const p = phoneKey(phone);
  if (!user || !p) return { ok: false as const };
  const kind = await forgiveNoShows(user, p).catch(() => "error");
  revalidatePath("/app/leads", "layout");
  return { ok: kind === "saved" };
}

/** "Add a customer": name and WhatsApp number. A number that's already a customer answers "exists", with their key, so the owner opens them. */
export async function addClientAction(name: string, phone: string): Promise<{ kind: AddClientResult; key?: string }> {
  const user = await getOwnerUser();
  const p = phoneKey(phone);
  if (!user || !p) return { kind: "bad" };
  const kind = await addClient(user, p, name).catch((): AddClientResult => "error");
  if (kind === "added") revalidatePath("/app", "layout");
  return { kind, key: kind === "added" || kind === "exists" ? p : undefined };
}

type PastVisitInput = { day: string; title: string; paidKobo?: number };
const cleanVisit = (v: PastVisitInput): PastVisitInput => ({
  day: String(v.day ?? ""),
  title: String(v.title ?? ""),
  paidKobo: v.paidKobo === undefined || v.paidKobo === null ? undefined : Math.round(Number(v.paidKobo)),
});

/** "Add a past visit": a visit before Tikka, for the client book and the loyalty card (never Money). */
export async function addPastVisitAction(phone: string, v: PastVisitInput): Promise<{ kind: PastVisitResult }> {
  const user = await getOwnerUser();
  const p = phoneKey(phone);
  if (!user || !p) return { kind: "bad" };
  const kind = await addPastVisit(user, p, cleanVisit(v)).catch((): PastVisitResult => "error");
  if (kind === "saved") revalidatePath("/app", "layout");
  return { kind };
}

export async function editPastVisitAction(id: string, v: PastVisitInput): Promise<{ kind: PastVisitResult }> {
  const user = await getOwnerUser();
  if (!user) return { kind: "bad" };
  const kind = await editPastVisit(user, String(id), cleanVisit(v)).catch((): PastVisitResult => "error");
  if (kind === "saved") revalidatePath("/app", "layout");
  return { kind };
}

export async function removePastVisitAction(id: string): Promise<{ ok: boolean }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false };
  const ok = await removePastVisit(user, String(id)).catch(() => false);
  if (ok) revalidatePath("/app", "layout");
  return { ok };
}
