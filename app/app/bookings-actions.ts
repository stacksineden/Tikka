"use server";

import { ownerReferral } from "@/lib/loyalty-data";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendStaffAlert } from "@/lib/push";
import { LENGTHS, todayKey, watInstant } from "@/lib/bookings";
import { cleanChoice, type BookingChoice } from "@/lib/booking-price";
import { addBooking, demoBookingFor, depositLinkOptions, addBookingTravel, setBookingPeople, setBookingPerson, setBookingPrice, setPaidInFull, setBookingFree, payLinkDeposit, recordBookingDeposit, addBookingPayment, removeBookingPayment, blockTime, cancelBooking, checkBookingCode, markBooking, moveBooking, removeBlock, saveBookingSettings, type Act, type BookingCheck } from "@/lib/bookings-data";
import { cleanPeople } from "@/lib/group";
import { getSessionUser } from "@/lib/session";
import { dbSaveDepositSettings, type DepositLinkOption } from "@/lib/bookings-db";
import { getBusiness, isDbId } from "@/lib/data";
import { typedPhone } from "@/lib/phone";
import { firstName } from "@/lib/claim";
import { dbCreateDepositLink } from "@/lib/paylinks-db";
import { createDemoPayLink } from "@/lib/paylinks-demo";
import { paystackMode } from "@/lib/paystack";
import { siteUrl } from "@/lib/supabase/env";
import { getOwnerUser } from "@/lib/session";
import { finishIfPaid, unfinishIfEmpty } from "@/lib/finish-visit";
import { removeSale } from "@/lib/ledger-data";

// Bookings on the dashboard (docs/BOOKINGS.md). Who may do what is checked again in the database:
// owners move, cancel, add and block; staff only mark Arrived and No-show.

const isIso = (s: unknown): s is string => typeof s === "string" && !Number.isNaN(Date.parse(s));

function refresh() {
  revalidatePath("/app/bookings");
  revalidatePath("/app");
  revalidatePath("/app/redeem");
}

async function user() {
  const u = await getSessionUser();
  if (!u) throw new Error("Sign in again.");
  return u;
}

export async function saveBookingSettingsAction(input: {
  enabled: boolean;
  capacity: number;
  noticeMinutes: number;
  aheadDays: number;
  minutes: Record<string, number | null>;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await user();
  const capacity = Math.round(Number(input.capacity));
  const notice = Math.round(Number(input.noticeMinutes));
  const ahead = Math.round(Number(input.aheadDays));
  if (!(capacity >= 1 && capacity <= 20)) return { ok: false, error: "Pick how many customers you can serve at once (1 to 20)." };
  if (!(notice >= 0 && notice <= 10080) || !(ahead >= 7 && ahead <= 183)) return { ok: false, error: "Check the notice and how far ahead." };
  const minutes: Record<string, number | null> = {};
  for (const [id, m] of Object.entries(input.minutes ?? {})) {
    if (m === null) minutes[id] = null;
    else if ((LENGTHS as readonly number[]).includes(Number(m))) minutes[id] = Number(m);
  }
  try {
    await saveBookingSettings(u, { enabled: input.enabled === true, capacity, noticeMinutes: notice, aheadDays: ahead, minutes });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save. Try again." };
  }
  refresh();
  revalidatePath("/[slug]", "page");
  return { ok: true };
}

export type DepositMethodIn = "cash" | "transfer" | "card";

/**
 * "When did they pay?" as a day ("2026-11-26"): noon that day in WAT, or undefined for today (now).
 * Not in the future, not more than 180 days ago (record_booking_deposit() checks again). null: a bad day.
 */
function paidAtFrom(day: unknown): string | undefined | null {
  if (day == null || day === "") return undefined;
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const now = new Date();
  if (day === todayKey(now)) return undefined;
  const at = watInstant(day, 12 * 60);
  if (!Number.isFinite(at) || at > now.getTime() || at < now.getTime() - 180 * 86_400_000) return null;
  return new Date(at).toISOString();
}
const METHODS: DepositMethodIn[] = ["cash", "transfer", "card"];

/** "Something else" on Add booking: 2 to 60 characters and a price (naira, 0 to ₦10,000,000), in kobo. */
function cleanOther(o: { label: string; naira: number } | undefined): { name: string; priceKobo: number } | undefined {
  if (!o || typeof o.label !== "string") return undefined;
  const name = o.label.trim().slice(0, 60);
  const naira = Math.round(Number(o.naira));
  return name.length >= 2 && Number.isFinite(naira) && naira >= 0 && naira <= 10_000_000 ? { name, priceKobo: naira * 100 } : undefined;
}

export async function addBookingAction(input: {
  serviceId: string;
  startsAt: string;
  name: string;
  phone: string;
  force: boolean;
  claimId?: string;
  /** Their free reward covers the whole visit: nothing to pay (a booking for a Tikka only). */
  free?: boolean;
  /** Which option, how many, how many people: priced on the server like a customer booking. */
  choice?: BookingChoice;
  /** A deposit they already paid the owner (naira), and how. */
  depositNaira?: number;
  depositMethod?: DepositMethodIn;
  /** The day they paid it, when not today. */
  depositPaidOn?: string;
  /** "Will they pay more at the visit?" No: the deposit is everything. */
  depositFull?: boolean;
  /** The price the owner agreed with them (naira), when it differs from the service's. */
  priceNaira?: number;
  /** "Something else": not on the service list, with its own words and price (naira); serviceId is "". */
  other?: { label: string; naira: number };
  /** "Did a customer send them?": that customer's number (loyalty's thank-you for friends). */
  sentBy?: string;
  /** How many people, at the agreed price each (priceNaira, or Something else's price): one booking for the group. */
  people?: number;
  /** Who's doing it (staff calendars): the form already said if they're busy then. */
  personId?: string;
}): Promise<Act> {
  const u = await user();
  if (!isIso(input.startsAt) || typeof input.serviceId !== "string") return { kind: "bad_time" };
  const other = input.serviceId ? undefined : cleanOther(input.other);
  if (!input.serviceId && !other) return { kind: "bad_item" };
  const name = firstName(String(input.name ?? ""));
  // Every customer has a WhatsApp number; a booking for a Tikka brings the claimer's.
  const raw = String(input.phone ?? "").trim();
  const phone = raw ? typedPhone(raw) : null;
  if ((raw || !input.claimId) && !phone) return { kind: "bad_phone" };
  if (!name && !input.claimId) return { kind: "bad_name" };
  const deposit = Math.round(Number(input.depositNaira) || 0);
  if (deposit < 0 || deposit > 10_000_000 || (deposit > 0 && !METHODS.includes(input.depositMethod as DepositMethodIn))) return { kind: "bad_deposit" };
  const paidAt = paidAtFrom(input.depositPaidOn);
  if (paidAt === null) return { kind: "bad_deposit" };
  const r = await addBooking(u, { serviceId: input.serviceId || null, startsAt: new Date(input.startsAt).toISOString(), firstName: name, phone, force: input.force === true, claimId: input.claimId, choice: cleanChoice(input.choice), other });
  // The agreed price first, so a deposit and "paid in full" work from it.
  const price = Math.round(Number(input.priceNaira));
  const people = cleanPeople(input.people);
  const each = input.priceNaira != null ? price : other ? Math.round(other.priceKobo / 100) : NaN;
  if (r.kind === "booked" && typeof r.id === "string" && people > 1 && Number.isFinite(each) && each >= 0 && each * people <= 10_000_000) {
    // A group: "4 people × ₦20,000" on the booking, priced at the agreed price times the people.
    await setBookingPeople(u, r.id, people, each * 100);
  } else if (r.kind === "booked" && typeof r.id === "string" && Number.isFinite(price) && price >= 0 && price <= 10_000_000 && input.priceNaira != null) {
    await setBookingPrice(u, r.id, price * 100);
  }
  // Booked either way; say so if it didn't save, so the owner marks it on the booking before the pass goes.
  if (r.kind === "booked" && input.free === true && input.claimId && typeof r.id === "string" && (await setBookingFree(u, r.id, true)) !== "saved") r.freeNotSaved = true;
  if (r.kind === "booked" && deposit > 0 && typeof r.id === "string") {
    // A payment link they already paid may be this money: the owner says so on the booking (Add deposit).
    const [link] = await depositLinkOptions(u, r.id);
    if (link) Object.assign(r, { depositNotSaved: true, paidLinkKobo: link.kobo });
    const d = link ? "saved" : await recordBookingDeposit(u, r.id, deposit * 100, input.depositMethod as DepositMethodIn, paidAt);
    // Booked either way; say so if the deposit didn't save, so the owner adds it on the booking.
    if (d !== "saved") r.depositNotSaved = true;
    else if (!link && input.depositFull === true) await setPaidInFull(u, r.id, true);
  }
  if (r.kind === "booked" && typeof r.id === "string" && typeof input.personId === "string" && input.personId) {
    const id = r.id;
    const saved = await setBookingPerson(u, id, input.personId, true);
    if (saved.kind === "saved" && isDbId(id)) after(() => sendStaffAlert("given", { bookingId: id }));
  }
  // A new customer another customer sent: that customer's thank-you once this one pays (checked again in SQL).
  if (r.kind === "booked" && phone && typeof input.sentBy === "string" && input.sentBy) await ownerReferral(u, { phone, name }, input.sentBy);
  if (r.kind === "booked") refresh();
  return r;
}

/** A deposit the owner took themself on a booking (naira; 0 removes it). Owners only. */
export async function bookingDepositAction(id: string, naira: number, method: DepositMethodIn, paidOn?: string, full?: boolean, another?: boolean): Promise<{ kind: string; link?: DepositLinkOption }> {
  const n = Math.round(Number(naira));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000 || !METHODS.includes(method)) return { kind: "bad_amount" };
  const paidAt = paidAtFrom(paidOn);
  if (paidAt === null) return { kind: "bad_date" };
  const u = await user();
  // They already paid by a payment link that's on no booking: ask if it's the same money, so it's never in twice.
  const [link] = n > 0 && another !== true ? await depositLinkOptions(u, String(id)) : [];
  if (link) return { kind: "same_money", link };
  // Paid in full follows the deposit: undone before it changes, set again after.
  await setPaidInFull(u, String(id), false);
  const kind = await recordBookingDeposit(u, String(id), n * 100, method, paidAt);
  if (kind === "saved" && full === true) await setPaidInFull(u, String(id), true);
  if (kind === "saved" || kind === "cleared") {
    refresh();
    revalidatePath("/app/money");
    revalidatePath("/app/leads", "layout");
  }
  return { kind };
}

/** "Add a payment" on a booking paid in parts (lib/quote-parts.ts): money they took outside the link. Owners only. */
export async function addBookingPaymentAction(id: string, naira: number, method: DepositMethodIn, paidOn?: string): Promise<{ kind: string }> {
  const n = Math.round(Number(naira));
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000 || !METHODS.includes(method)) return { kind: "bad_amount" };
  const paidAt = paidAtFrom(paidOn);
  if (paidAt === null) return { kind: "bad_date" };
  const kind = await addBookingPayment(await user(), String(id), n * 100, method, paidAt);
  if (kind === "saved") paymentsChanged();
  return { kind };
}

/** Take back a payment added by mistake (never one paid through a link). Owners only. */
export async function removeBookingPaymentAction(id: string, paymentId: string): Promise<{ kind: string }> {
  const kind = await removeBookingPayment(await user(), String(id), String(paymentId));
  if (kind === "removed") paymentsChanged();
  return { kind };
}

function paymentsChanged() {
  refresh();
  revalidatePath("/app/money");
  revalidatePath("/app/leads", "layout");
}

/**
 * A pay link for a booking's deposit (owners only): the booking's name and number; paying it records
 * the deposit on the booking (create_deposit_link()). Returns the link to send from their WhatsApp.
 */
export async function depositLinkAction(bookingId: string, naira: number): Promise<{ kind: "created"; url: string; note: string } | { kind: string; maxKobo?: number }> {
  const owner = await getOwnerUser();
  const b = owner ? await getBusiness(owner) : null;
  if (!owner || !b) return { kind: "no_access" };
  const kobo = Math.round(Number(naira) * 100);
  if (!Number.isFinite(kobo) || kobo < 10_000) return { kind: "too_small" };
  const id = String(bookingId);
  if (!isDbId(b.id)) {
    const bk = await demoBookingFor(owner, id);
    if (!bk) return { kind: "not_found" };
    if (bk.status !== "booked" && bk.status !== "arrived") return { kind: "cancelled" };
    if (bk.depositPaidKobo) return { kind: "has_deposit" };
    const note = `Deposit for ${bk.service}`.slice(0, 80);
    const r = await createDemoPayLink(owner, b.slug, { amountKobo: kobo, note, name: bk.firstName, phone: bk.phone, for: { kind: "deposit", bookingId: id } }, new Date());
    if (r.kind !== "created") return r;
    refresh();
    revalidatePath("/app/money");
    return { kind: "created", url: `${siteUrl()}/pay/${r.token}`, note };
  }
  const mode = paystackMode();
  if (!mode || !isDbId(id)) return { kind: "not_enabled" };
  const r = await dbCreateDepositLink(b.id, id, kobo, mode);
  if (r.kind !== "created") return { kind: String(r.kind), maxKobo: r.max_kobo == null ? undefined : Number(r.max_kobo) };
  refresh();
  revalidatePath("/app/money");
  const link = String(r.token);
  return { kind: "created", url: `${siteUrl()}/pay/${link}`, note: String(r.note ?? "") };
}

export async function moveBookingAction(id: string, startsAt: string, force: boolean): Promise<Act> {
  if (!isIso(startsAt)) return { kind: "bad_time" };
  const r = await moveBooking(await user(), id, new Date(startsAt).toISOString(), force === true);
  if (r.kind === "moved") {
    refresh();
    if (isDbId(id)) after(() => sendStaffAlert("moved", { bookingId: id }));
  }
  return r;
}

export async function cancelBookingAction(id: string): Promise<Act> {
  const r = await cancelBooking(await user(), id);
  if (r.kind === "cancelled") {
    refresh();
    if (isDbId(id)) after(() => sendStaffAlert("cancelled", { bookingId: id }));
    // Its payment links stop working and an unpaid bill goes (cancel_booking(), 15 Dec 2026).
    revalidatePath("/app/money");
    revalidatePath("/app/money/links");
    revalidatePath("/app/leads", "layout");
  }
  return r;
}

export async function markBookingAction(id: string, status: "arrived" | "no_show" | "booked"): Promise<Act> {
  if (!["arrived", "no_show", "booked"].includes(status)) return { kind: "bad_time" };
  const u = await user();
  const r = await markBooking(u, id, status);
  // One visit, one bill: Arrived on a booking already paid in full finishes it (lib/finish-visit.ts);
  // Undo takes back a bill that was only made to finish it.
  if (r.kind === "arrived") await finishIfPaid(u, id).catch(() => null);
  if (r.kind === "booked") await unfinishIfEmpty(u, id, (saleId) => removeSale(u, saleId)).catch(() => null);
  if (r.kind === status) {
    refresh();
    revalidatePath("/app/leads", "layout");
  }
  return r;
}

export async function blockTimeAction(startsAt: string, endsAt: string, note: string): Promise<Act> {
  if (!isIso(startsAt) || !isIso(endsAt)) return { kind: "bad_time" };
  const r = await blockTime(await user(), new Date(startsAt).toISOString(), new Date(endsAt).toISOString(), String(note ?? ""));
  if (r.kind === "blocked") refresh();
  return r;
}

export async function removeBlockAction(id: string): Promise<Act> {
  const r = await removeBlock(await user(), id);
  refresh();
  return r;
}

/** A BK- code typed on Redeem: the booking, never the number. Read-only (owners and staff). */
export async function checkBookingCodeAction(code: string): Promise<BookingCheck> {
  return checkBookingCode(await user(), String(code ?? "").slice(0, 20));
}

/** "Already paid with a pay link?": that customer's paid pay links that can be this booking's deposit. */
export async function depositLinkOptionsAction(bookingId: string) {
  return depositLinkOptions(await user(), String(bookingId));
}

/** Uses one of them as the booking's deposit, counted once (use_link_as_deposit()). */
export async function payLinkDepositAction(bookingId: string, linkId: string, full?: boolean): Promise<{ kind: string }> {
  const u = await user();
  const kind = await payLinkDeposit(u, String(bookingId), String(linkId));
  if (kind === "saved" && full === true) await setPaidInFull(u, String(bookingId), true);
  if (kind === "saved") {
    refresh();
    revalidatePath("/app/money");
    revalidatePath("/app/leads", "layout");
  }
  return { kind };
}

/**
 * Deposits (REVENUE_PLAN 5.4): off, a % of the price (with a fixed ₦ for services without one), or a
 * fixed ₦; whether it counts towards the bill; and any service that differs. Owners only (SQL).
 */
export async function saveDepositSettingsAction(input: {
  mode: "off" | "percent" | "fixed";
  percent: number | null;
  fixedNaira: number | null;
  counts: boolean;
  services: Record<string, { mode: "none" | "fixed" | "full" | null; naira?: number | null }>;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await user();
  if (u.role !== "owner") return { ok: false, error: "Only the owner sets deposits." };
  const b = await getBusiness(u);
  if (!b || !isDbId(b.id)) return { ok: false, error: "The demo business can't take deposits." };
  const kobo = (n: number | null | undefined) => (n == null || !Number.isFinite(Number(n)) ? null : Math.round(Number(n) * 100));
  const fixed = kobo(input.fixedNaira);
  if (fixed !== null && (fixed < 100000 || fixed > 100000000)) return { ok: false, error: "A fixed deposit is at least ₦1,000." };
  const services: Record<string, { mode: "none" | "fixed" | "full" | null; kobo?: number | null }> = {};
  for (const [id, s] of Object.entries(input.services ?? {})) {
    if (s.mode === "fixed") {
      const k = kobo(s.naira);
      if (k === null || k < 100000) return { ok: false, error: "A service's own deposit is at least ₦1,000." };
      services[id] = { mode: "fixed", kobo: k };
    } else services[id] = { mode: s.mode === "none" || s.mode === "full" ? s.mode : null };
  }
  const kind = await dbSaveDepositSettings(b.id, {
    mode: input.mode,
    percent: input.mode === "percent" ? Math.round(Number(input.percent)) : null,
    fixedKobo: fixed,
    counts: input.counts !== false,
    services,
  });
  if (kind !== "saved") {
    return {
      ok: false,
      error: kind === "bad_percent" ? "Pick a percentage between 5% and 100%." : kind === "bad_amount" ? "Type the fixed amount." : kind === "not_set_up" ? "Set up bookings first." : "Couldn't save. Try again.",
    };
  }
  refresh();
  revalidatePath("/[slug]", "page");
  return { ok: true };
}

/** "Add travel to the bill" on a far trip: the travel agreed on WhatsApp. Owners only. */
export async function addBookingTravelAction(id: string, naira: number): Promise<{ kind: string }> {
  const n = Math.round(Number(naira));
  if (!Number.isFinite(n) || n < 1 || n > 10_000_000) return { kind: "bad_amount" };
  const kind = await addBookingTravel(await user(), String(id), n * 100);
  if (kind === "saved") refresh();
  return { kind };
}

/** Calendar's More and Take payment: their free reward covers the whole visit, or not after all. Owners only. */
export async function setBookingFreeAction(id: string, free: boolean): Promise<{ kind: string }> {
  const u = await user();
  const kind = await setBookingFree(u, String(id), free === true);
  if (kind !== "saved") return { kind };
  // Already here: nothing left to pay, so it's done too (lib/finish-visit.ts).
  if (free === true) await finishIfPaid(u, String(id)).catch(() => null);
  refresh();
  revalidatePath("/app/leads", "layout");
  return { kind };
}

/** "Change total" on a booking before it's marked paid: the price agreed with them. Owners only. */
export async function setBookingPriceAction(id: string, naira: number): Promise<{ kind: string }> {
  const n = Math.round(Number(naira));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return { kind: "bad_amount" };
  const kind = await setBookingPrice(await user(), String(id), n * 100);
  if (kind === "saved") refresh();
  return { kind };
}
