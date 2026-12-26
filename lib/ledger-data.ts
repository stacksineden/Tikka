import "server-only";

// Sales, balances owed and expenses. Real accounts: Supabase (lib/ledger-db.ts, docs/DB_MOVE.md
// step 4), owners only. The demo: in memory, per account.

import { randomBytes } from "node:crypto";
import { isDbId, memberBusinessId } from "./data";
import { dbAddExpense, dbAddToSale, dbAttachSale, dbRemoveSale, dbSetSaleTotal, dbGetLedger, dbNoteSaleAdded, dbPayBalance, dbRecordSale, dbEditExpense, dbRemoveExpense, dbSetCustomerPhone, dbStopRegularCost, PAY_LINK_SALE } from "./ledger-db";
import { owedOf, spentAt, type ExpenseKind, type Ledger, type PayMethod, type Sale } from "./ledger";
import { watParts } from "./bookings";
import type { SessionUser } from "./types";

const store: Map<string, Ledger> = ((globalThis as { __tikkaLedger?: Map<string, Ledger> }).__tikkaLedger ??= new Map());
const id = () => randomBytes(6).toString("hex");

function ownerKey(user: Pick<SessionUser, "id" | "role">): string | null {
  if (user.role !== "owner" || isDbId(user.id)) return null;
  return user.id;
}

/** A real owner's business id (the database checks ownership again), else null. */
export async function realBusiness(user: Pick<SessionUser, "id" | "role">): Promise<string | null> {
  if (user.role !== "owner" || !isDbId(user.id)) return null;
  const id = await memberBusinessId({ ...user, businessOwnerId: undefined });
  return id && isDbId(id) ? id : null;
}

function ledgerOf(key: string): Ledger {
  let l = store.get(key);
  if (!l) {
    l = { sales: [], expenses: [], regular: [] };
    store.set(key, l);
  }
  return l;
}

/** The owner's ledger. Real accounts also see pay links paid online, as sales paid by pay link. */
export async function getLedger(user: Pick<SessionUser, "id" | "role">): Promise<Ledger> {
  const biz = await realBusiness(user);
  if (biz) {
    const { receipts: _r, ...ledger } = await dbGetLedger(biz);
    return ledger;
  }
  const key = ownerKey(user);
  return key ? structuredClone(ledgerOf(key)) : { sales: [], expenses: [], regular: [] };
}

const kobo = (naira: number) => Math.max(0, Math.min(10_000_000, Math.round(naira))) * 100;

/** A sale: a walk-in, or a booked customer paying what's left. Paying less leaves the rest owed. Returns its id. */
export async function recordSale(
  user: Pick<SessionUser, "id" | "role">,
  input: {
    name: string;
    item: string;
    totalNaira: number;
    paidNaira: number;
    method: PayMethod;
    bookingId?: string;
    phone?: string;
    /** Added on the day, already in totalNaira. */
    added?: { label: string; naira: number };
  },
  now: Date,
): Promise<string | null> {
  const biz = await realBusiness(user);
  const added = input.added && input.added.label.trim() && input.added.naira > 0 ? { label: input.added.label.trim().slice(0, 60), kobo: kobo(input.added.naira) } : undefined;
  if (biz) {
    if (input.method === "pay_link") return null; // pay links are recorded when they're paid
    const total = kobo(input.totalNaira);
    const saleId = await dbRecordSale(biz, { name: input.name, item: input.item, totalKobo: total, paidKobo: Math.min(total, kobo(input.paidNaira)), method: input.method, bookingId: input.bookingId, phone: input.phone });
    if (saleId && added && added.kobo <= total) await dbNoteSaleAdded(biz, saleId, added.label, added.kobo);
    return saleId;
  }
  const key = ownerKey(user);
  if (!key) return null;
  const l = ledgerOf(key);
  const already = input.bookingId ? l.sales.find((s) => s.bookingId === input.bookingId) : undefined;
  if (already) return already.id; // already paid
  const total = kobo(input.totalNaira);
  const paid = Math.min(total, kobo(input.paidNaira));
  const sale: Sale = {
    id: id(),
    at: now.toISOString(),
    name: input.name.trim().slice(0, 40) || "Walk-in",
    item: input.item.trim().slice(0, 60) || "Sale",
    totalKobo: total,
    payments: paid ? [{ at: now.toISOString(), kobo: paid, method: input.method }] : [],
    bookingId: input.bookingId,
    phone: input.phone,
    added: added && added.kobo <= total ? added : undefined,
  };
  l.sales.push(sale);
  return sale.id;
}

/** What's still owed on a sale, paid now (all of it, or part). */
export async function payBalance(user: Pick<SessionUser, "id" | "role">, saleId: string, naira: number, method: PayMethod, now: Date): Promise<boolean> {
  const biz = await realBusiness(user);
  if (biz) return method !== "pay_link" && isDbId(saleId) && !saleId.startsWith(PAY_LINK_SALE) ? dbPayBalance(biz, saleId, kobo(naira), method) : false;
  const key = ownerKey(user);
  if (!key) return false;
  const s = ledgerOf(key).sales.find((x) => x.id === saleId);
  if (!s) return false;
  const amount = Math.min(owedOf(s), kobo(naira));
  if (amount > 0) s.payments.push({ at: now.toISOString(), kobo: amount, method });
  return true;
}

/** Something spent: once, on `day` (WAT; today without one), or a regular cost counted every week or month from today. */
export async function addExpense(user: Pick<SessionUser, "id" | "role">, input: { kind: ExpenseKind; naira: number; every?: "week" | "month"; day?: string }, now: Date): Promise<boolean> {
  const biz = await realBusiness(user);
  if (biz) return input.naira > 0 ? dbAddExpense(biz, input.kind, kobo(input.naira), input.every, input.day) : false;
  const key = ownerKey(user);
  if (!key || !(input.naira > 0)) return false;
  const at = input.day ? spentAt(input.day, now) : now.toISOString();
  if (!at) return false;
  const l = ledgerOf(key);
  if (input.every) l.regular.push({ id: id(), kind: input.kind, kobo: kobo(input.naira), every: input.every, from: now.toISOString() });
  else l.expenses.push({ id: id(), at, kind: input.kind, kobo: kobo(input.naira) });
  return true;
}

/** The demo's team pay (lib/team-pay-data.ts): the spending just added is this person's pay. Its id, to undo it. */
export function tagExpense(user: Pick<SessionUser, "id" | "role">, payTo: string): string | undefined {
  const key = ownerKey(user);
  const e = key ? ledgerOf(key).expenses.at(-1) : undefined;
  if (e) e.payTo = payTo;
  return e?.id;
}

/** Take back something spent, or stop counting a regular cost (a mistake, or a change of mind). */
export async function removeExpense(user: Pick<SessionUser, "id" | "role">, kind: "once" | "regular", expenseId: string, now = new Date()): Promise<boolean> {
  const biz = await realBusiness(user);
  if (biz) return isDbId(expenseId) ? (kind === "once" ? dbRemoveExpense(biz, expenseId) : dbStopRegularCost(biz, expenseId)) : false;
  const key = ownerKey(user);
  if (!key) return false;
  const l = ledgerOf(key);
  if (kind === "regular") {
    // Stopped, not deleted: the days before still count.
    const r = l.regular.find((x) => x.id === expenseId && !x.until);
    if (r) r.until = now.toISOString();
    return !!r;
  }
  const i = l.expenses.findIndex((x) => x.id === expenseId);
  if (i < 0) return false;
  l.expenses.splice(i, 1);
  return true;
}

/** Change what was spent: the amount, what it was for and the day (without one, the day stays). */
export async function editExpense(user: Pick<SessionUser, "id" | "role">, kind: "once" | "regular", expenseId: string, input: { kind: ExpenseKind; naira: number; day?: string }): Promise<boolean> {
  if (!(input.naira > 0)) return false;
  const biz = await realBusiness(user);
  if (biz) return isDbId(expenseId) ? dbEditExpense(biz, kind, expenseId, input.kind, kobo(input.naira), input.day) : false;
  const key = ownerKey(user);
  if (!key) return false;
  const l = ledgerOf(key);
  const it = (kind === "once" ? l.expenses : l.regular.filter((x) => !x.until)).find((x) => x.id === expenseId);
  if (!it) return false;
  if (input.day && "at" in it && watParts(it.at).day !== input.day) {
    const at = spentAt(input.day, new Date());
    if (!at) return false;
    it.at = at;
  }
  it.kind = input.kind;
  it.kobo = kobo(input.naira);
  return true;
}

/** DEMO: earlier this week, so Money and "Still owed" have something to show. */
export async function seedLedger(user: Pick<SessionUser, "id" | "role">, now: Date, items: string[]): Promise<void> {
  const key = ownerKey(user);
  if (!key) return;
  const l = ledgerOf(key);
  if (l.sales.length || l.expenses.length) return;
  const daysAgo = (n: number, h = 1) => new Date(now.getTime() - n * 86_400_000 - h * 3_600_000).toISOString();
  const item = (i: number) => items[i % items.length] ?? "Sale";
  // Every customer has a WhatsApp number (pretend ones for the demo).
  const sale = (n: number, name: string, phone: string, i: number, total: number, paid: number, method: PayMethod): Sale => ({
    id: id(), at: daysAgo(n), name, phone, item: item(i), totalKobo: total * 100, payments: paid ? [{ at: daysAgo(n), kobo: paid * 100, method }] : [],
  });
  l.sales.push(
    sale(2, "Bisi", "+2348031110021", 1, 18000, 8000, "cash"),
    sale(1, "Chioma", "+2348031110017", 0, 15000, 10000, "transfer"),
    sale(1, "Yemi", "+2348031110023", 2, 12000, 12000, "cash"),
    sale(0, "Adaora", "+2348031110024", 0, 20000, 20000, "transfer"),
  );
  l.expenses.push(
    { id: id(), at: daysAgo(2, 2), kind: "Products", kobo: 3_200_000 },
    { id: id(), at: daysAgo(1, 2), kind: "Transport", kobo: 400_000 },
    { id: id(), at: daysAgo(0, 2), kind: "Data", kobo: 300_000 },
  );
  l.regular.push({ id: id(), kind: "Helper", kobo: 500_000, every: "week", from: daysAgo(3, 2) });
}

/** A customer saved by name only gets their number (or is the same person as a customer with one). Null when it failed. */
export async function matchWalkIn(user: Pick<SessionUser, "id" | "role">, name: string, phone: string): Promise<number | null> {
  const biz = await realBusiness(user);
  if (biz) return dbSetCustomerPhone(biz, name, phone);
  const key = ownerKey(user);
  if (!key) return null;
  const want = name.trim().toLowerCase().replace(/\s+/g, " ");
  let n = 0;
  for (const s of ledgerOf(key).sales) {
    if (!s.phone && !s.bookingId && s.name.trim().toLowerCase().replace(/\s+/g, " ") === want) {
      s.phone = phone;
      n++;
    }
  }
  return n;
}

/* ------------------------------------------------- fixing a sale (simpler money, step 1) */

const paidKobo = (s: Sale) => s.payments.reduce((n, p) => n + p.kobo, 0);
const realSale = (id: string) => isDbId(id) && !id.startsWith(PAY_LINK_SALE);

/** "Change total": what the sale costs, never below what's paid. */
export async function setSaleTotal(user: Pick<SessionUser, "id" | "role">, saleId: string, naira: number): Promise<string> {
  const total = kobo(naira);
  const biz = await realBusiness(user);
  if (biz) return realSale(saleId) ? dbSetSaleTotal(biz, saleId, total) : "not_found";
  const key = ownerKey(user);
  const s = key ? ledgerOf(key).sales.find((x) => x.id === saleId) : undefined;
  if (!s) return "not_found";
  if (total < paidKobo(s)) return "below_paid";
  s.totalKobo = total;
  if (s.added && s.added.kobo > total) s.added = undefined;
  return "saved";
}

/** "Remove": a sale nothing was paid on. */
export async function removeSale(user: Pick<SessionUser, "id" | "role">, saleId: string): Promise<string> {
  const biz = await realBusiness(user);
  if (biz) return realSale(saleId) ? dbRemoveSale(biz, saleId) : "not_found";
  const key = ownerKey(user);
  if (!key) return "not_found";
  const l = ledgerOf(key);
  const s = l.sales.find((x) => x.id === saleId);
  if (!s) return "not_found";
  if (paidKobo(s) > 0) return "has_payments";
  l.sales = l.sales.filter((x) => x.id !== saleId);
  return "removed";
}

/** DEMO: a paid link's sale became a booking's deposit, so it isn't counted on its own any more. */
export function dropDemoSale(user: Pick<SessionUser, "id" | "role">, saleId: string): void {
  const key = ownerKey(user);
  if (!key || isDbId(key)) return;
  const l = ledgerOf(key);
  l.sales = l.sales.filter((x) => x.id !== saleId);
}

/** DEMO: which package a sale bought, or whose visit it is (lib/packages-data.ts; the database works it out itself). */
export function markDemoSale(user: Pick<SessionUser, "id" | "role">, saleId: string, mark: Pick<Sale, "packageId"> | Pick<Sale, "packageUse">): void {
  const key = ownerKey(user);
  const s = key && !isDbId(key) ? ledgerOf(key).sales.find((x) => x.id === saleId) : undefined;
  if (s) Object.assign(s, mark);
}

/** DEMO: a package's sale taken back with it, payments and all. */
export function removeDemoSale(user: Pick<SessionUser, "id" | "role">, saleId: string): void {
  const key = ownerKey(user);
  if (!key || isDbId(key)) return;
  const l = ledgerOf(key);
  l.sales = l.sales.filter((x) => x.id !== saleId);
}

/** "Add this to it?": a New sale added to what the customer already owes. */
export async function addToSale(user: Pick<SessionUser, "id" | "role">, saleId: string, item: string, naira: number): Promise<string> {
  const k = kobo(naira);
  const label = item.trim().slice(0, 60);
  if (!label) return "bad_item";
  const biz = await realBusiness(user);
  if (biz) return realSale(saleId) ? dbAddToSale(biz, saleId, label, k) : "not_found";
  const key = ownerKey(user);
  const s = key ? ledgerOf(key).sales.find((x) => x.id === saleId) : undefined;
  if (!s) return "not_found";
  s.totalKobo = Math.min(s.totalKobo + k, 1_000_000_000);
  s.item = `${s.item} + ${label}`.slice(0, 60);
  return "saved";
}

/**
 * A sale saved apart from its booking goes on it (attach_sale_to_booking(), 21 Dec 2026): the database
 * checks the same number and day. The demo store does the same with the booking's own numbers.
 */
export async function attachSale(
  user: Pick<SessionUser, "id" | "role">,
  saleId: string,
  booking: { id: string; phone?: string; service: string; detail?: string; leftKobo: number; day: (iso: string) => string; startsAt: string },
): Promise<string> {
  const biz = await realBusiness(user);
  if (biz) return realSale(saleId) && isDbId(booking.id) ? dbAttachSale(biz, saleId, booking.id) : "not_found";
  const key = ownerKey(user);
  const l = key ? ledgerOf(key) : null;
  const s = l?.sales.find((x) => x.id === saleId && !x.bookingId);
  if (!l || !s) return "not_found";
  if (l.sales.some((x) => x.bookingId === booking.id)) return "settled";
  if (!s.phone || s.phone !== booking.phone) return "other_person";
  if (booking.day(s.at) !== booking.day(booking.startsAt)) return "other_day";
  s.bookingId = booking.id;
  s.totalKobo = Math.max(s.totalKobo, booking.leftKobo);
  s.item = `${booking.service}${booking.detail ? `, ${booking.detail.toLowerCase()}` : ""}`.slice(0, 60);
  return "saved";
}

/** The demo's money in from another business, like a share of a passed job (lib/pass-job-data.ts): not a customer. */
export function addPaidSale(user: Pick<SessionUser, "id" | "role">, input: { name: string; item: string; kobo: number }, now: Date): string | undefined {
  const key = ownerKey(user);
  if (!key) return undefined;
  const sale: Sale = { id: id(), at: now.toISOString(), name: input.name, item: input.item, totalKobo: input.kobo, payments: [{ at: now.toISOString(), kobo: input.kobo, method: "transfer" }], teamJob: true };
  ledgerOf(key).sales.push(sale);
  return sale.id;
}
