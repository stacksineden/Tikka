import "server-only";

// The client book's data. Owners only (rule 4: numbers reach owners, never staff). Worked out from
// bookings, sales and Tikkas each time; notes and birthdays are stored (real accounts: client_notes,
// docs/DB_MOVE.md step 5; the demo: in memory).

import { toGift } from "./birthdays";
import { getClientPhotos } from "./client-files-data";
import { getBookings } from "./bookings-data";
import { buildClients, phoneKey, type Client, type ClientNote, type PastVisit, type TikkaClaim } from "./clients";
import { watParts } from "./bookings";
import { getLeads, isDbId, memberBusinessId } from "./data";
import { createClient } from "./supabase/server";
import { getLedger } from "./ledger-data";
import type { SessionUser } from "./types";

const notes: Map<string, Record<string, ClientNote>> = ((globalThis as { __tikkaClientNotes?: Map<string, Record<string, ClientNote>> }).__tikkaClientNotes ??= new Map());
/** The demo's notes for one owner, to change in place (lib/birthdays-data.ts). */
export const demoNotes = (ownerId: string) => {
  let n = notes.get(ownerId);
  if (!n) notes.set(ownerId, (n = {}));
  return n;
};
/** The demo's past visits, by owner. */
const pastStore: Map<string, PastVisit[]> = ((globalThis as { __tikkaPastVisits?: Map<string, PastVisit[]> }).__tikkaPastVisits ??= new Map());

export async function getClients(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">): Promise<Client[]> {
  if (user.role !== "owner") return [];
  const now = new Date();
  const real = isDbId(user.id);
  const [bookings, ledger, leads, realNotes, realPast, photos] = await Promise.all([
    getBookings(user, new Date(now.getTime() - 400 * 86_400_000), new Date(now.getTime() + 370 * 86_400_000)),
    getLedger(user),
    getLeads(user).catch(() => []),
    real ? dbNotes(user) : Promise.resolve(null),
    real ? dbPastVisits(user) : Promise.resolve(null),
    (real ? realBusiness(user) : Promise.resolve("demo")).then((biz) => (biz ? getClientPhotos(user, biz) : ({} as Record<string, string>))).catch((): Record<string, string> => ({})),
  ]);
  const claims: TikkaClaim[] = leads.map((l) => ({ id: l.id, name: l.name, phone: l.phone, reward: l.reward, claimedAt: l.claimedAt, redeemedAt: l.redeemedAt, spentKobo: l.spent ? l.spent * 100 : undefined, expiresAt: l.expiresAt, extendedAt: l.extendedAt, dropId: l.dropId }));
  const clients = buildClients({ bookings, sales: ledger.sales, claims, notes: realNotes ?? (notes.get(user.id) ?? {}), past: realPast ?? (pastStore.get(user.id) ?? []), now });
  for (const c of clients) if (c.phone && photos[c.phone]) c.photo = photos[c.phone];
  return clients;
}

async function realBusiness(user: Pick<SessionUser, "id" | "role">): Promise<string | null> {
  if (user.role !== "owner" || !isDbId(user.id)) return null;
  const id = await memberBusinessId({ ...user, businessOwnerId: undefined });
  return id && isDbId(id) ? id : null;
}

/** get_client_notes(): the owner's notes and birthdays, by number. */
async function dbNotes(user: Pick<SessionUser, "id" | "role">): Promise<Record<string, ClientNote>> {
  const biz = await realBusiness(user);
  if (!biz) return {};
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_client_notes", { p_business: biz });
  if (error || !data) return {};
  const out: Record<string, ClientNote> = {};
  for (const [phone, n] of Object.entries(data as Record<string, { notes?: string; birthday?: string; name?: string; added_at?: string; birthday_reward?: unknown; birthday_joined_at?: string; birthday_link_at?: string; birthday_reward_off?: boolean }>))
    out[phone] = { notes: n.notes, birthday: n.birthday, name: n.name, addedAt: n.added_at, birthdayPromise: toGift(n.birthday_reward), birthdayJoinedAt: n.birthday_joined_at, birthdayLinkAt: n.birthday_link_at, birthdayOff: n.birthday_reward_off };
  return out;
}

/** get_past_visits(): the visits before Tikka the owner added. */
async function dbPastVisits(user: Pick<SessionUser, "id" | "role">): Promise<PastVisit[]> {
  const biz = await realBusiness(user);
  if (!biz) return [];
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_past_visits", { p_business: biz });
  if (error || !Array.isArray(data)) return [];
  return (data as { id: string; phone: string; day: string; title: string; paid_kobo: number | null; created_at: string }[]).map((v) => ({
    id: v.id,
    phone: v.phone,
    day: v.day,
    title: v.title,
    paidKobo: v.paid_kobo ?? undefined,
    createdAt: v.created_at,
  }));
}

export type AddClientResult = "added" | "exists" | "bad" | "too_many" | "error";

/** "Add a customer": a name and a WhatsApp number. A number that's already a customer answers "exists" (add_client()). */
export async function addClient(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, phone: string, name: string): Promise<AddClientResult> {
  const p = phoneKey(phone);
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 30);
  if (user.role !== "owner" || !p || clean.length < 2) return "bad";
  if (isDbId(user.id)) {
    const biz = await realBusiness(user);
    if (!biz) return "error";
    const sb = await createClient();
    const { data, error } = await sb.rpc("add_client", { p_business: biz, p_phone: p, p_name: clean });
    if (error) return "error";
    return ((data as { kind?: AddClientResult })?.kind ?? "error") as AddClientResult;
  }
  if ((await getClients(user)).some((c) => c.phone === p)) return "exists";
  const mine = notes.get(user.id) ?? {};
  mine[p] = { ...mine[p], name: clean, addedAt: new Date().toISOString() };
  notes.set(user.id, mine);
  return "added";
}

export type PastVisitResult = "saved" | "same_day" | "bad_day" | "bad" | "too_many" | "not_found" | "error";

/** The rules add_past_visit() and edit_past_visit() check: a day not ahead (WAT) and within 10 years, a name, ₦0 to ₦10,000,000. */
export function pastVisitProblem(day: string, title: string, paidKobo: number | undefined, now = new Date()): PastVisitResult | null {
  const today = watParts(now).day;
  const tenYears = `${Number(today.slice(0, 4)) - 10}${today.slice(4)}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today || day < tenYears) return "bad_day";
  if (title.trim().length < 2) return "bad";
  if (paidKobo !== undefined && (!Number.isInteger(paidKobo) || paidKobo < 0 || paidKobo > 1_000_000_000)) return "bad";
  return null;
}

const tidyTitle = (t: string) => t.trim().replace(/\s+/g, " ").slice(0, 60);

/** "Add a past visit" (add_past_visit()): one per customer per day. */
export async function addPastVisit(user: Pick<SessionUser, "id" | "role">, phone: string, v: { day: string; title: string; paidKobo?: number }): Promise<PastVisitResult> {
  const p = phoneKey(phone);
  if (user.role !== "owner" || !p) return "bad";
  const problem = pastVisitProblem(v.day, v.title, v.paidKobo);
  if (problem) return problem;
  if (isDbId(user.id)) {
    const biz = await realBusiness(user);
    if (!biz) return "error";
    const sb = await createClient();
    const { data, error } = await sb.rpc("add_past_visit", { p_business: biz, p_phone: p, p_day: v.day, p_title: tidyTitle(v.title), p_paid_kobo: v.paidKobo ?? null });
    return error ? "error" : (((data as { kind?: PastVisitResult })?.kind ?? "error") as PastVisitResult);
  }
  const mine = pastStore.get(user.id) ?? [];
  if (mine.some((x) => x.phone === p && x.day === v.day)) return "same_day";
  if (mine.filter((x) => x.phone === p).length >= 200) return "too_many";
  mine.push({ id: `past-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, phone: p, day: v.day, title: tidyTitle(v.title), paidKobo: v.paidKobo, createdAt: new Date().toISOString() });
  pastStore.set(user.id, mine);
  return "saved";
}

/** Change a past visit the owner added (edit_past_visit()). */
export async function editPastVisit(user: Pick<SessionUser, "id" | "role">, id: string, v: { day: string; title: string; paidKobo?: number }): Promise<PastVisitResult> {
  if (user.role !== "owner") return "bad";
  const problem = pastVisitProblem(v.day, v.title, v.paidKobo);
  if (problem) return problem;
  if (isDbId(user.id)) {
    const biz = await realBusiness(user);
    if (!biz || !isDbId(id)) return "not_found";
    const sb = await createClient();
    const { data, error } = await sb.rpc("edit_past_visit", { p_business: biz, p_id: id, p_day: v.day, p_title: tidyTitle(v.title), p_paid_kobo: v.paidKobo ?? null });
    return error ? "error" : (((data as { kind?: PastVisitResult })?.kind ?? "error") as PastVisitResult);
  }
  const mine = pastStore.get(user.id) ?? [];
  const row = mine.find((x) => x.id === id);
  if (!row) return "not_found";
  if (mine.some((x) => x.id !== id && x.phone === row.phone && x.day === v.day)) return "same_day";
  Object.assign(row, { day: v.day, title: tidyTitle(v.title), paidKobo: v.paidKobo });
  return "saved";
}

/** Remove a past visit the owner added (remove_past_visit()). */
export async function removePastVisit(user: Pick<SessionUser, "id" | "role">, id: string): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (isDbId(user.id)) {
    const biz = await realBusiness(user);
    if (!biz || !isDbId(id)) return false;
    const sb = await createClient();
    const { data, error } = await sb.rpc("remove_past_visit", { p_business: biz, p_id: id });
    return !error && data === true;
  }
  const mine = pastStore.get(user.id) ?? [];
  const i = mine.findIndex((x) => x.id === id);
  if (i < 0) return false;
  mine.splice(i, 1);
  return true;
}

export async function getClient(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, key: string): Promise<{ client: Client; all: Client[] } | null> {
  const all = await getClients(user);
  const client = all.find((c) => c.key === key);
  return client ? { client, all } : null;
}

/** Notes and birthday ("MM-DD"). Real accounts keep them by the customer's number (save_client_note()). */
export async function saveClientNote(user: Pick<SessionUser, "id" | "role">, key: string, note: ClientNote): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (isDbId(user.id)) {
    const biz = await realBusiness(user);
    if (!biz || !/^\+[1-9]\d{7,14}$/.test(key)) return false;
    const sb = await createClient();
    const { data, error } = await sb.rpc("save_client_note", { p_business: biz, p_phone: key, p_notes: note.notes ?? null, p_birthday: note.birthday ?? null });
    return !error && data === true;
  }
  const mine = notes.get(user.id) ?? {};
  mine[key] = {
    ...mine[key],
    notes: note.notes?.trim().slice(0, 500) || undefined,
    birthday: /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(note.birthday ?? "") ? note.birthday : undefined,
  };
  notes.set(user.id, mine);
  return true;
}

/** "Change their name to …": the one name for this number everywhere in the client book; empty goes back to the first one (save_client_name()). */
export async function saveClientName(user: Pick<SessionUser, "id" | "role">, phone: string, name: string): Promise<boolean> {
  if (user.role !== "owner" || !/^\+[1-9]\d{7,14}$/.test(phone)) return false;
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 30);
  if (clean && clean.length < 2) return false;
  if (isDbId(user.id)) {
    const biz = await realBusiness(user);
    if (!biz) return false;
    const sb = await createClient();
    const { data, error } = await sb.rpc("save_client_name", { p_business: biz, p_phone: phone, p_name: clean || null });
    return !error && data === true;
  }
  const mine = notes.get(user.id) ?? {};
  mine[phone] = { ...mine[phone], name: clean || undefined };
  notes.set(user.id, mine);
  return true;
}

/** A walk-in got their number: their notes and birthday move to the customer with that number (unless that one has notes already). */
export async function moveClientNote(user: Pick<SessionUser, "id" | "role">, from: string, to: string): Promise<void> {
  if (user.role !== "owner" || isDbId(user.id) || from === to) return;
  const mine = notes.get(user.id);
  if (!mine?.[from]) return;
  if (!mine[to]?.notes && !mine[to]?.birthday) mine[to] = mine[from];
  delete mine[from];
}
