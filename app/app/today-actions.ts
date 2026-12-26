"use server";

import { ownerReferral } from "@/lib/loyalty-data";
// Today and Money (docs/OWNER_JOURNEYS.md journeys 4–6). Sales, balances and expenses save to Supabase
// for real accounts (docs/DB_MOVE.md step 4), and so do pay links from Today (step 6).

import { revalidatePath } from "next/cache";
import { addBooking, addToBooking, depositLinkOptions, getBookings, markBooking, seedDemoDay, setBookingPeople, setBookingPrice } from "@/lib/bookings-data";
import { cleanPeople, groupWords } from "@/lib/group";
import { bookingBill } from "@/lib/bill";
import { typedPhone } from "@/lib/phone";
import { PROBLEM_TEXT, todayKey, watInstant, watParts } from "@/lib/bookings";
import { dbCloseVisit, type DepositLinkOption } from "@/lib/bookings-db";
import type { BookingChoice } from "@/lib/booking-price";
import { phoneKey } from "@/lib/clients";
import { getBusiness, isDbId } from "@/lib/data";
import { addExpense, addToSale, attachSale, removeSale, setSaleTotal,
  editExpense, removeExpense, getLedger, payBalance, recordSale, seedLedger } from "@/lib/ledger-data";
import { createDemoPayLink } from "@/lib/paylinks-demo";
import { createPayLinkAction } from "./paylink-actions";
import { siteUrl } from "@/lib/supabase/env";
import { EXPENSE_KINDS, spentAt, type ExpenseKind, type PayMethod } from "@/lib/ledger";
import { getOwnerUser } from "@/lib/session";
import { dbSeenDepositLive } from "@/lib/payouts-db";
import { afterVisit, applyRewards, type RewardPick } from "@/lib/loyalty-data";
import { trackAction } from "@/lib/analytics-server";
import { finishIfPaid } from "@/lib/finish-visit";
import { EVENTS } from "@/lib/analytics";

const METHODS: PayMethod[] = ["cash", "transfer", "card", "pay_link"];
const done = () => {
  revalidatePath("/app", "layout");
  return { ok: true as const };
};

export async function arrivedAction(bookingId: string) {
  const user = await getOwnerUser();
  if (!user) return { ok: false as const };
  await markBooking(user, bookingId, "arrived");
  trackAction(user, EVENTS.theyreHere);
  // Already paid in full: they're done in the same tap, with a receipt (lib/finish-visit.ts).
  const f = await finishIfPaid(user, bookingId).catch(() => null);
  revalidatePath("/app", "layout");
  return { ok: true as const, finished: !!f, loyalty: f?.loyalty };
}

/** A booking they came to that's already paid in full: its bill, so it's done and has a receipt. */
export async function finishVisitAction(bookingId: string): Promise<{ ok: true; saleId: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "Sign in again." };
  const f = await finishIfPaid(user, String(bookingId)).catch(() => null);
  if (!f) return { ok: false, error: "No receipt for this visit yet. Take its payment on Today first." };
  revalidatePath("/app", "layout");
  return { ok: true, saleId: f.saleId };
}

/** Something a booked customer added on the day: a short name and an amount, or nothing. */
function cleanAdded(a: { label: string; naira: number } | undefined): { label: string; naira: number } | undefined {
  if (!a || typeof a.label !== "string" || !a.label.trim()) return undefined;
  const naira = Math.round(Number(a.naira));
  return Number.isFinite(naira) && naira > 0 && naira <= 10_000_000 ? { label: a.label.trim().slice(0, 60), naira } : undefined;
}

export async function paidAction(input: {
  bookingId?: string;
  name: string;
  item: string;
  totalNaira: number;
  paidNaira: number;
  method: PayMethod;
  phone?: string;
  /** Added on the day (a booked visit only), already in totalNaira. */
  added?: { label: string; naira: number };
  /** Loyalty rewards ticked (a booked visit only): checked on the server, then taken off the total. */
  rewards?: RewardPick[];
  /** They said it isn't the payment link this customer already paid. */
  another?: boolean;
}): Promise<{ ok: true; loyalty?: string; offNaira?: number } | { ok: false; link?: DepositLinkOption }> {
  const user = await getOwnerUser();
  if (!user || !METHODS.includes(input.method)) return { ok: false as const };
  // Already paid by a payment link that's on no booking: ask if it's the same money, before anything is saved.
  if (input.bookingId && input.paidNaira > 0 && input.another !== true) {
    const [link] = await depositLinkOptions(user, String(input.bookingId));
    if (link) return { ok: false as const, link };
  }
  // Every customer has a WhatsApp number: a booking brings its own; a New sale must give one.
  const phone = phoneKey(input.phone) ?? undefined;
  if (!input.bookingId && (!phone || String(input.name ?? "").trim().length < 2)) return { ok: false as const };
  if (input.bookingId) await markBooking(user, input.bookingId, "arrived");
  const added = input.bookingId ? cleanAdded(input.added) : undefined;
  const b = await getBusiness(user);
  let { totalNaira, paidNaira, item } = input;
  let offNaira = 0;
  if (input.bookingId && b && input.rewards?.length) {
    const r = await applyRewards(user, b, phone, input.rewards, Math.round(Number(totalNaira) * 100), input.bookingId);
    if (r.offKobo > 0) {
      offNaira = Math.round(r.offKobo / 100);
      totalNaira = Math.max(0, Math.round(Number(totalNaira)) - offNaira);
      paidNaira = Math.min(Math.round(Number(paidNaira)), totalNaira);
      item = `${item} · ${r.labels.join(" · ")}`.slice(0, 80);
    }
  }
  const ok = await recordSale(user, { ...input, totalNaira, paidNaira, item, added, phone: phone ?? input.phone }, new Date());
  if (!ok) return { ok: false as const };
  trackAction(user, input.bookingId ? EVENTS.takePayment : EVENTS.newSale, { method: input.method });
  const loyalty = b ? await afterVisit(user, b, phone).catch(() => undefined) : undefined;
  revalidatePath("/app", "layout");
  return { ok: true as const, loyalty, offNaira: offNaira || undefined };
}

/**
 * "Pay link" on Today: a link for what a booked customer owes (the visit is saved as owed until they
 * pay), or for a balance under Still owed. Paying the link clears it (lib/paylinks-demo.ts).
 */
export async function payLinkTodayAction(input: {
  saleId?: string;
  /** A booked customer (with bookingId) or a New sale: saved as owed until the link is paid. */
  booking?: { bookingId?: string; name: string; item: string; totalNaira: number; paidNaira?: number; method?: PayMethod; phone?: string; added?: { label: string; naira: number }; rewards?: RewardPick[] };
  linkNaira: number;
  note: string;
}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b) return { ok: false, error: "That didn't work. Try again." };
  let saleId = input.saleId ? String(input.saleId) : null;
  let name = "";
  let phone: string | undefined;
  const now = new Date();
  if (input.booking) {
    const bk = input.booking;
    if (!bk.bookingId && (!phoneKey(bk.phone) || String(bk.name ?? "").trim().length < 2)) return { ok: false, error: "Add their name and WhatsApp number first." };
    if (bk.bookingId) await markBooking(user, String(bk.bookingId), "arrived");
    const method = bk.method && METHODS.includes(bk.method) && bk.method !== "pay_link" ? bk.method : "cash";
    // Loyalty rewards ticked come off before the link is made for the rest.
    let bkItem = bk.item;
    if (bk.bookingId && bk.rewards?.length) {
      const r = await applyRewards(user, b, phoneKey(bk.phone) ?? undefined, bk.rewards, Math.round(Number(bk.totalNaira) * 100), String(bk.bookingId));
      if (r.offKobo > 0) {
        bk.totalNaira = Math.max(0, Math.round(Number(bk.totalNaira)) - Math.round(r.offKobo / 100));
        bkItem = `${bk.item} · ${r.labels.join(" · ")}`.slice(0, 80);
      }
    }
    saleId = await recordSale(user, { bookingId: bk.bookingId ? String(bk.bookingId) : undefined, name: bk.name.trim(), item: bkItem, totalNaira: bk.totalNaira, paidNaira: Math.max(0, Number(bk.paidNaira) || 0), method, phone: phoneKey(bk.phone) ?? bk.phone, added: bk.bookingId ? cleanAdded(bk.added) : undefined }, now);
    name = bk.name;
    phone = bk.phone;
  } else if (saleId) {
    const sale = (await getLedger(user)).sales.find((s) => s.id === saleId);
    if (!sale) return { ok: false, error: "That sale isn't there any more." };
    name = sale.name;
    phone = sale.phone;
  }
  if (!saleId) return { ok: false, error: "That didn't work. Try again." };
  // A real business: a real pay link for that sale (paying it settles the balance, docs/DB_MOVE.md step 6).
  if (isDbId(b.id)) {
    const made = await createPayLinkAction({ naira: Number(input.linkNaira), note: String(input.note ?? ""), name, phone: phoneKey(phone) ?? undefined, saleId });
    if (made.kind !== "created" || !("url" in made)) {
      const why: Record<string, string> = {
        too_small: "The smallest payment link is ₦100.",
        bad_note: "Say what it's for.",
        too_big: "That's more than one payment link can be for now.",
        no_account: "Add your bank account on Get paid first.",
        account_check: "We're checking your new bank account. Try again once we have, usually the same day.",
        needs_id: "Add your ID on Get paid first.",
      };
      return { ok: false, error: why[made.kind] ?? "Payment links aren't ready for your business yet. Open Get paid in Settings." };
    }
    return { ok: true, url: made.url };
  }
  const r = await createDemoPayLink(user, b.slug, { amountKobo: Math.round(Number(input.linkNaira) * 100), note: String(input.note ?? ""), name, phone: phoneKey(phone) ?? undefined, for: { kind: "balance", saleId } }, now);
  if (r.kind !== "created") return { ok: false, error: r.kind === "too_small" ? "The smallest payment link is ₦100." : r.kind === "bad_note" ? "Say what it's for." : r.kind === "too_big" ? "That's more than one payment link can be for now." : "That didn't work. Try again." };
  revalidatePath("/app", "layout");
  return { ok: true, url: `${siteUrl()}/pay/${r.token}` };
}

export async function payBalanceAction(saleId: string, naira: number, method: PayMethod) {
  const user = await getOwnerUser();
  if (!user || !METHODS.includes(method)) return { ok: false as const };
  const ok = await payBalance(user, saleId, naira, method, new Date());
  if (ok) trackAction(user, EVENTS.takePayment, { method, balance: true });
  return ok ? done() : { ok: false as const };
}

export async function addExpenseAction(input: { kind: ExpenseKind; naira: number; every?: "week" | "month"; day?: string }) {
  const user = await getOwnerUser();
  if (!user || !EXPENSE_KINDS.includes(input.kind) || (input.day && !spentAt(String(input.day), new Date()))) return { ok: false as const };
  return (await addExpense(user, input, new Date())) ? done() : { ok: false as const };
}

export async function removeExpenseAction(kind: "once" | "regular", expenseId: string) {
  const user = await getOwnerUser();
  if (!user || (kind !== "once" && kind !== "regular") || typeof expenseId !== "string") return { ok: false as const };
  return (await removeExpense(user, kind, expenseId)) ? done() : { ok: false as const };
}

export async function editExpenseAction(kind: "once" | "regular", expenseId: string, input: { kind: ExpenseKind; naira: number; day?: string }) {
  const user = await getOwnerUser();
  if (!user || (kind !== "once" && kind !== "regular") || typeof expenseId !== "string" || !EXPENSE_KINDS.includes(input.kind) || (input.day && !/^\d{4}-\d{2}-\d{2}$/.test(String(input.day)))) return { ok: false as const };
  const naira = Math.round(Number(input.naira));
  if (!(naira > 0)) return { ok: false as const };
  return (await editExpense(user, kind, expenseId, { kind: input.kind, naira, day: input.day })) ? done() : { ok: false as const };
}

/** DEMO: a sample day of customers and money, so Today and Money can be tried before real bookings. */
export async function sampleDayAction() {
  const user = await getOwnerUser();
  if (!user) return { ok: false as const };
  const b = await getBusiness(user);
  if (!b) return { ok: false as const };
  const now = new Date();
  await seedDemoDay(user, now);
  await seedLedger(user, now, b.services.map((s) => s.name));
  return done();
}

/* ------------------------------------------------- fixing a sale (simpler money, step 1) */

/** "Change total" on something they owe: never below what's paid. */
export async function setSaleTotalAction(saleId: string, naira: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const n = Math.round(Number(naira));
  if (!user || !Number.isFinite(n) || n < 0 || n > 10_000_000) return { ok: false, error: "Check the amount." };
  const r = await setSaleTotal(user, String(saleId), n);
  if (r === "saved") return done();
  return { ok: false, error: r === "below_paid" ? "The total can't be less than what they've already paid." : "That didn't work. Try again." };
}

/** "Remove": a sale nothing was paid on (its open pay links are cancelled). */
export async function removeSaleAction(saleId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "That didn't work. Try again." };
  const r = await removeSale(user, String(saleId));
  if (r === "removed") return done();
  return { ok: false, error: r === "has_payments" ? "Something was paid on this, so it can't be removed. Change its total instead." : "That didn't work. Try again." };
}

/** New sale for someone who already owes: "Add this to it?" */
export async function addToSaleAction(saleId: string, item: string, naira: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const n = Math.round(Number(naira));
  if (!user || !Number.isFinite(n) || n < 0 || n > 10_000_000) return { ok: false, error: "Check the amount." };
  const r = await addToSale(user, String(saleId), String(item ?? ""), n);
  return r === "saved" ? done() : { ok: false, error: "That didn't work. Try again." };
}

/** "Add to bill" on a booking not marked paid yet (lashes on the day): its total goes up. */
export async function addToBookingAction(bookingId: string, item: string, naira: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const n = Math.round(Number(naira));
  if (!user || !Number.isFinite(n) || n <= 0 || n > 10_000_000) return { ok: false, error: "Check the amount." };
  const r = await addToBooking(user, String(bookingId), String(item ?? ""), n * 100);
  if (r === "saved") return done();
  return { ok: false, error: r === "bad_item" ? "Say what they added." : "That didn't work. Try again." };
}

/** "Got it" on the "Deposits are on" card: it doesn't come back. Owners only (the database checks again). */
export async function seenDepositLiveAction(): Promise<void> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!b || !isDbId(b.id)) return;
  await dbSeenDepositLive(b.id).catch(() => undefined);
}

/* ------------------------------------------------- Add booking on Today (replaces New sale) */

/**
 * "They're here now" on Today's Add booking: one booking for now, marked Arrived, with the agreed
 * price, then how they paid: cash, transfer or card (any amount; the rest stays to pay on Today), a
 * payment link (the link is returned to send from the owner's WhatsApp), or later. A service from the
 * list (with its choice), or "Something else" with its own words and price. One booking, one visit.
 */
export async function hereNowAction(input: {
  serviceId?: string;
  choice?: BookingChoice;
  other?: { label: string; naira: number };
  /** What it was, for the bill ("Knotless braids · Medium"). */
  item: string;
  /** The agreed price (naira). */
  totalNaira: number;
  name: string;
  phone: string;
  pay: { how: "cash" | "transfer" | "card"; paidNaira: number } | { how: "link"; linkNaira: number } | { how: "later" };
  /** "Did a customer send them?": that customer's number (loyalty's thank-you for friends). */
  sentBy?: string;
  /** How many people: totalNaira is then the agreed price each, and one booking holds the group. */
  people?: number;
}): Promise<{ ok: true; url?: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "That didn't work. Try again." };
  const people = cleanPeople(input.people);
  const name = String(input.name ?? "").trim().slice(0, 30);
  const phone = typedPhone(String(input.phone ?? ""));
  if (name.length < 2 || !phone) return { ok: false, error: "Add their name and WhatsApp number first." };
  const each = Math.round(Number(input.totalNaira));
  const total = each * people;
  if (!Number.isFinite(total) || total < 0 || total > 10_000_000) return { ok: false, error: "Check the price." };
  const what = String(input.item ?? "").trim().slice(0, 80) || "Visit";
  const item = people > 1 ? `${what}, ${groupWords(people, each * 100)}`.slice(0, 80) : what;
  const serviceId = typeof input.serviceId === "string" && input.serviceId ? input.serviceId : null;
  let other: { name: string; priceKobo: number } | undefined;
  if (!serviceId) {
    const label = String(input.other?.label ?? "").trim().slice(0, 60);
    if (label.length < 2) return { ok: false, error: "Say what it is." };
    other = { name: label, priceKobo: each * 100 };
  }
  const pay = input.pay;
  if (!pay || !["cash", "transfer", "card", "link", "later"].includes(pay.how)) return { ok: false, error: "Pick how they paid." };

  const r = await addBooking(user, { serviceId, startsAt: new Date().toISOString(), firstName: name, phone, force: true, choice: serviceId ? input.choice : undefined, other });
  if (r.kind !== "booked" || typeof r.id !== "string") return { ok: false, error: PROBLEM_TEXT[r.kind] ?? "That didn't work. Try again." };
  const bookingId = r.id;
  if (people > 1) await setBookingPeople(user, bookingId, people, each * 100);
  else if (serviceId) await setBookingPrice(user, bookingId, total * 100);
  await markBooking(user, bookingId, "arrived");
  trackAction(user, EVENTS.theyreHere, { walkIn: true });
  // A new customer another customer sent: that customer's thank-you once this one pays (checked again in SQL).
  if (typeof input.sentBy === "string" && input.sentBy) await ownerReferral(user, { phone, name }, input.sentBy);

  if (pay.how === "link") {
    const l = await payLinkTodayAction({ booking: { bookingId, name, item, totalNaira: total, paidNaira: 0, phone }, linkNaira: Number(pay.linkNaira), note: item });
    // Booked and here either way; the link can be sent again from Take payment.
    if (!l.ok) return { ok: false, error: `${name} is booked and marked here, but the payment link didn't work: ${l.error}` };
    return { ok: true, url: l.url };
  }
  if (pay.how !== "later") {
    const paid = Math.round(Number(pay.paidNaira));
    if (Number.isFinite(paid) && paid > 0) {
      await recordSale(user, { bookingId, name, item, totalNaira: total, paidNaira: Math.min(paid, total), method: pay.how, phone }, new Date());
      trackAction(user, EVENTS.takePayment, { method: pay.how, walkIn: true });
    }
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}

const CLOSE_PROBLEMS: Record<string, string> = {
  settled: "This visit is already closed.",
  not_came: "Mark that they came first.",
  bad_amount: "Type what they paid or still owe.",
  bad_method: "Pick how they paid.",
  bad_date: "Pick a day that isn't in the future.",
  link_not_allowed: "That payment link can't be used for this visit.",
  not_found: "That visit isn't there any more.",
};

/**
 * "Close this visit" on an old visit they came to (close_visit()): what they already paid (a payment link
 * for it, or the deposit), anything paid on top and on which day, anything still owed. Old money stays
 * on its own day, never "came in today".
 */
export async function closeVisitAction(input: {
  bookingId: string;
  linkId?: string;
  moreNaira: number;
  method?: "cash" | "transfer" | "card";
  /** YYYY-MM-DD (WAT) the extra was paid. */
  paidOn?: string;
  owedNaira: number;
  phone?: string;
}): Promise<{ ok: true; loyalty?: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b) return { ok: false, error: "Sign in again." };
  if (!isDbId(b.id)) return { ok: false, error: "Not in the demo." };
  const naira = (n: number) => Math.max(0, Math.min(10_000_000, Math.round(Number(n) || 0)));
  const moreKobo = naira(input.moreNaira) * 100;
  const day = typeof input.paidOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.paidOn) ? input.paidOn : null;
  const r = await dbCloseVisit(b.id, String(input.bookingId), {
    linkId: input.linkId ? String(input.linkId) : undefined,
    moreKobo,
    method: moreKobo > 0 && ["cash", "transfer", "card"].includes(String(input.method)) ? input.method : undefined,
    // Noon WAT that day; today means now.
    paidAt: moreKobo > 0 && day ? (day === todayKey(new Date()) ? new Date().toISOString() : `${day}T12:00:00+01:00`) : undefined,
    owedKobo: naira(input.owedNaira) * 100,
  }).catch(() => "error");
  if (r !== "closed") return { ok: false, error: CLOSE_PROBLEMS[r] ?? "That didn't work. Try again." };
  const loyalty = await afterVisit(user, b, input.phone).catch(() => undefined);
  revalidatePath("/app", "layout");
  return { ok: true, loyalty };
}

/**
 * "Is it for this booking?" on Today: Yes puts a payment saved apart (a payment link made as "something
 * else") on the customer's booking, so it's one visit and one bill (21 Dec 2026). Owners only.
 */
export async function attachSaleAction(saleId: string, bookingId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  if (!user) return { ok: false, error: "That didn't work. Try again." };
  const now = new Date();
  const start = new Date(watInstant(todayKey(now), 0));
  const bookings = await getBookings(user, new Date(start.getTime() - 2 * 86_400_000), new Date(start.getTime() + 2 * 86_400_000));
  const b = bookings.find((x) => x.id === String(bookingId));
  if (!b) return { ok: false, error: "That booking isn't there any more." };
  const r = await attachSale(user, String(saleId), {
    id: b.id,
    phone: b.phone,
    service: b.service,
    detail: b.detail,
    leftKobo: bookingBill(b).leftKobo,
    startsAt: b.startsAt,
    day: (iso) => watParts(iso).day,
  });
  if (r === "saved") return done();
  const why: Record<string, string> = {
    settled: "That booking is already marked paid.",
    other_person: "That payment is from another number.",
    other_day: "That payment was on another day.",
  };
  return { ok: false, error: why[r] ?? "That didn't work. Try again." };
}
