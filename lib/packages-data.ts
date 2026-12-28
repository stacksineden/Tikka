import { PREPAID_VISITS } from "./features";
import "server-only";

// Prepaid packages' data (lib/packages.ts has the rules). Real businesses go through save_package(),
// my_packages(), sell_package(), use_package_visit() and the rest (owner only) and package_page()
// (server only); supabase/migrations/20261231780000_packages.sql. The demo keeps them in memory, sells
// them through its pretend payment links and records them in the demo ledger.

import { randomBytes } from "node:crypto";
import { cache } from "react";
import { connection } from "next/server";
import { todayKey, watParts } from "./bookings";
import { demoBookingByToken, getBookingRules, getBookings, markBooking } from "./bookings-data";
import { getBusiness, getBusinessBySlug, isDbId } from "./data";
import { getLedger, markDemoSale, recordSale, removeDemoSale } from "./ledger-data";
import type { PayMethod } from "./ledger";
import { coveredBookings, dueAfterVisit, eachToday, lastDayFrom, packageProblem, packageTitle, visitsLeft, type PackageBook, type PackageInput, type PackageOffer, type PageOffer, type SoldPackage } from "./packages";
import { cancelDemoPayLink, createDemoPayLink, DEMO_MAX_KOBO, demoPayLinks } from "./paylinks-demo";
import { bookableOnline } from "./page";
import { hasPlus } from "./plus";
import { paystackMode } from "./paystack";
import { demoAllowed } from "./session";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Booking } from "./bookings";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role">;
type Row = Record<string, unknown>;
export type PackageResult = { kind: string; id?: string; token?: string; paid?: boolean; maxKobo?: number; left?: number; dueKobo?: number };

interface DemoSold extends SoldPackage {
  offerId: string;
  linkToken?: string;
  saleId?: string;
  uses: (SoldPackage["uses"][number] & { saleId?: string })[];
}
interface DemoBook {
  offers: Omit<PackageOffer, "eachKobo">[];
  sold: DemoSold[];
}
const demo: Map<string, DemoBook> = ((globalThis as { __tikkaPackages?: Map<string, DemoBook> }).__tikkaPackages ??= new Map());
const newId = () => randomBytes(8).toString("hex");
const EMPTY: PackageBook = { offers: [], sold: [] };

/** The demo's book, caught up: a paid link starts its package, and a visit whose bill was removed goes back. */
async function demoBook(user: Owner): Promise<DemoBook> {
  const d = demo.get(user.id) ?? { offers: [], sold: [] };
  demo.set(user.id, d);
  if (!d.sold.length) return d;
  const [links, ledger] = await Promise.all([demoPayLinks(user), getLedger(user)]);
  const sales = new Set(ledger.sales.map((s) => s.id));
  for (const s of d.sold) {
    const l = links.find((x) => x.token === s.linkToken);
    if (l?.status === "paid" && !s.startedAt) {
      s.startedAt = l.paidAt;
      s.lastDay = lastDayFrom(todayKey(new Date(l.paidAt!)), s.months);
      s.saleId = l.saleId;
    }
    if (l?.status === "cancelled" && !s.startedAt) s.cancelled = true;
    s.uses = s.uses.filter((u) => !u.saleId || sales.has(u.saleId));
  }
  return d;
}

const dayOrUndefined = (v: unknown) => (v ? String(v) : undefined);

function soldFrom(r: Row): SoldPackage {
  return {
    id: String(r.id), token: String(r.token), phone: String(r.phone), name: String(r.name), service: String(r.service), option: (r.option as string | null) ?? undefined,
    visits: Number(r.visits), priceKobo: Number(r.price_kobo), eachKobo: Number(r.each_kobo), months: Number(r.months), createdAt: String(r.created_at),
    startedAt: dayOrUndefined(r.started_at), lastDay: dayOrUndefined(r.last_day), byHand: r.by_hand === true, cancelled: r.cancelled === true, saysPaid: r.says_paid === true, boughtOnline: r.bought_online === true,
    uses: ((r.uses as Row[] | null) ?? []).map((u) => ({ id: String(u.id), day: String(u.day), missed: u.missed === true, bookingId: dayOrUndefined(u.booking_id) })),
  };
}

/** What the owner sells and has sold (my_packages(), owner only). One read per request. */
export const getPackages = cache(async (user: Owner, b: Pick<Business, "id" | "services">): Promise<PackageBook> => {
  if (user.role !== "owner") return EMPTY;
  if (!isDbId(b.id)) {
    const d = await demoBook(user);
    return {
      offers: d.offers.map((o) => ({ ...o, eachKobo: eachToday(b.services, o) })),
      sold: d.sold.map((s) => ({ ...s, uses: s.uses.map((u) => ({ ...u })) })).sort((x, y) => y.createdAt.localeCompare(x.createdAt)),
    };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_packages", { p_business: b.id });
  if (error || !data) return EMPTY;
  const r = data as { offers: Row[]; sold: Row[] };
  return {
    offers: r.offers.map((o) => ({
      id: String(o.id), service: String(o.service), option: (o.option as string | null) ?? undefined, visits: Number(o.visits), priceKobo: Number(o.price_kobo), months: Number(o.months),
      eachKobo: o.each_kobo == null ? null : Number(o.each_kobo), onPage: o.on_page !== false,
    })),
    sold: r.sold.map(soldFrom),
  };
});

async function rpc(fn: string, args: Row): Promise<PackageResult> {
  const sb = await createClient();
  const { data, error } = await sb.rpc(fn, args);
  if (error || !data) return { kind: "error" };
  const r = data as Row;
  return {
    kind: String(r.kind), id: dayOrUndefined(r.id), token: dayOrUndefined(r.token), paid: r.paid === true,
    maxKobo: r.max_kobo == null ? undefined : Number(r.max_kobo), left: r.left == null ? undefined : Number(r.left), dueKobo: r.due_kobo == null ? undefined : Number(r.due_kobo),
  };
}

export async function savePackage(user: Owner, b: Business, id: string | null, p: PackageInput): Promise<PackageResult> {
  if (isDbId(b.id)) {
    if (id && !isDbId(id)) return { kind: "not_found" };
    return rpc("save_package", { p_business: b.id, p_id: id, p_service: p.service, p_option: p.option ?? null, p_visits: p.visits, p_price_kobo: p.priceKobo, p_months: p.months });
  }
  const problem = packageProblem(p, eachToday(b.services, p), DEMO_MAX_KOBO);
  if (problem) return { kind: problem, maxKobo: DEMO_MAX_KOBO };
  const d = await demoBook(user);
  if (id) {
    const o = d.offers.find((x) => x.id === id);
    if (!o) return { kind: "not_found" };
    Object.assign(o, p);
    return { kind: "saved", id };
  }
  if (d.offers.length >= 20) return { kind: "too_many" };
  const o = { id: newId(), onPage: true, ...p };
  d.offers.push(o);
  return { kind: "saved", id: o.id };
}

export async function removePackage(user: Owner, b: Business, id: string): Promise<boolean> {
  if (isDbId(b.id)) {
    if (!isDbId(id)) return false;
    const sb = await createClient();
    const { data, error } = await sb.rpc("remove_package", { p_business: b.id, p_id: id });
    return !error && data === true;
  }
  const d = await demoBook(user);
  const i = d.offers.findIndex((x) => x.id === id);
  if (i < 0) return false;
  d.offers.splice(i, 1);
  return true;
}

/** Show it on the business page, or keep it for people the owner sends it to. */
export async function showPackage(user: Owner, b: Business, id: string, on: boolean): Promise<boolean> {
  if (isDbId(b.id)) {
    if (!isDbId(id)) return false;
    const sb = await createClient();
    const { data, error } = await sb.rpc("show_package", { p_business: b.id, p_id: id, p_on: on });
    return !error && data === true;
  }
  const o = (await demoBook(user)).offers.find((x) => x.id === id);
  if (o) o.onPage = on;
  return !!o;
}

export type SellHow = "link" | Exclude<PayMethod, "pay_link">;

export async function sellPackage(user: Owner, b: Business, offerId: string, who: { name: string; phone: string }, how: SellHow): Promise<PackageResult> {
  if (isDbId(b.id)) {
    if (!isDbId(offerId)) return { kind: "not_found" };
    return rpc("sell_package", { p_offer: offerId, p_name: who.name, p_phone: who.phone, p_how: how, p_mode: paystackMode() ?? "" });
  }
  return demoSell(user, b, offerId, who, how, false);
}

async function demoSell(user: Owner, b: Business, offerId: string, who: { name: string; phone: string }, how: SellHow, boughtOnline: boolean): Promise<PackageResult> {
  const d = await demoBook(user);
  const o = d.offers.find((x) => x.id === offerId);
  const eachKobo = o ? eachToday(b.services, o) : null;
  if (!o) return { kind: "not_found" };
  if (!eachKobo) return { kind: "no_service" };
  const now = new Date();
  // Bought on the page: the number is only typed, so never someone else's.
  const waiting = boughtOnline ? undefined : d.sold.find((s) => s.offerId === offerId && s.phone === who.phone && !s.startedAt && !s.cancelled);
  if (waiting) {
    if (how === "link" && waiting.priceKobo === o.priceKobo && waiting.visits === o.visits && waiting.months === o.months) return { kind: "sold", id: waiting.id, token: waiting.token, paid: false };
    await cancelSoldPackage(user, b, waiting.id);
  }
  const s: DemoSold = {
    id: newId(), offerId, token: `demo-${randomBytes(9).toString("base64url")}`, phone: who.phone, name: who.name, service: o.service, option: o.option, visits: o.visits,
    priceKobo: o.priceKobo, eachKobo, months: o.months, createdAt: now.toISOString(), byHand: how !== "link", cancelled: false, saysPaid: false, boughtOnline, uses: [],
  };
  if (how === "link") {
    const l = await createDemoPayLink(user, b.slug, { amountKobo: o.priceKobo, note: packageTitle(o), name: who.name, phone: who.phone, for: { kind: "package", packageId: s.id, token: s.token } }, now);
    if (l.kind !== "created") return { kind: l.kind, maxKobo: "maxKobo" in l ? l.maxKobo : undefined };
    s.linkToken = l.token;
  } else {
    const saleId = await recordSale(user, { name: who.name, item: packageTitle(o), totalNaira: o.priceKobo / 100, paidNaira: o.priceKobo / 100, method: how, phone: who.phone }, now);
    if (!saleId) return { kind: "error" };
    markDemoSale(user, saleId, { packageId: s.id });
    Object.assign(s, { saleId, startedAt: now.toISOString(), lastDay: lastDayFrom(todayKey(now), o.months) });
  }
  d.sold.push(s);
  return { kind: "sold", id: s.id, token: s.token, paid: how !== "link" };
}

/** What customers can buy on the business page now (page_packages(), server only). */
export async function getPagePackages(ownerId: string, b: Business): Promise<PageOffer[]> {
  if (!PREPAID_VISITS) return [];
  if (!isDbId(b.id)) {
    const d = demo.get(ownerId);
    return (d?.offers ?? []).flatMap(({ onPage, ...o }) => {
      const eachKobo = eachToday(b.services, o);
      return onPage && eachKobo && eachKobo * o.visits >= o.priceKobo ? [{ ...o, eachKobo }] : [];
    });
  }
  // Only with Tikka Plus on, so other pages never wait for this.
  if (!hasPlus(b)) return [];
  const { data, error } = await adminClient().rpc("page_packages", { p_business: b.id, p_mode: paystackMode() ?? "" });
  if (error || !Array.isArray(data)) return [];
  return (data as Row[]).map((o) => ({
    id: String(o.id), service: String(o.service), option: (o.option as string | null) ?? undefined, visits: Number(o.visits), priceKobo: Number(o.price_kobo), months: Number(o.months), eachKobo: Number(o.each_kobo),
  }));
}

/** A customer buys one on the page: their package, waiting for payment (buy_package(), server only). */
export async function buyPackage(slug: string, offerId: string, who: { name: string; phone: string }): Promise<{ kind: string; token?: string }> {
  const found = await getBusinessBySlug(slug);
  if (!found) return { kind: "not_found" };
  const b = found.business;
  if (!isDbId(b.id)) {
    if (!demoAllowed || !(await getPagePackages(found.ownerId, b)).some((o) => o.id === offerId)) return { kind: "not_found" };
    const r = await demoSell({ id: found.ownerId, role: "owner" }, b, offerId, who, "link", true);
    return { kind: r.kind, token: r.token };
  }
  if (!isDbId(offerId)) return { kind: "not_found" };
  const { data, error } = await adminClient().rpc("buy_package", { p_business: b.id, p_offer: offerId, p_name: who.name, p_phone: who.phone, p_mode: paystackMode() ?? "" });
  if (error || !data) return { kind: "error" };
  const r = data as Row;
  return { kind: String(r.kind), token: dayOrUndefined(r.token) };
}

/** The daily job: packages started on the page and never paid stop after a week. */
export async function closeUnpaidPackages(): Promise<number> {
  const { data, error } = await adminClient().rpc("close_unpaid_packages");
  return error ? -1 : Number(data);
}

/** Take back one that isn't paid, or one recorded by hand by mistake with no visit used. */
export async function cancelSoldPackage(user: Owner, b: Business, id: string): Promise<PackageResult> {
  if (isDbId(b.id)) return isDbId(id) ? rpc("cancel_sold_package", { p_id: id }) : { kind: "not_found" };
  const d = await demoBook(user);
  const s = d.sold.find((x) => x.id === id);
  if (!s) return { kind: "not_found" };
  if (!s.startedAt) {
    const l = (await demoPayLinks(user)).find((x) => x.token === s.linkToken);
    if (l) await cancelDemoPayLink(user, l.id);
    s.cancelled = true;
    return { kind: "cancelled" };
  }
  if (!s.byHand) return { kind: "paid_online" };
  if (s.uses.length) return { kind: "used" };
  if (s.saleId) removeDemoSale(user, s.saleId);
  d.sold = d.sold.filter((x) => x.id !== id);
  return { kind: "cancelled" };
}

/** "Give more time": a new last day. */
export async function extendPackage(user: Owner, b: Business, id: string, day: string): Promise<string> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return "bad_day";
  if (isDbId(b.id)) {
    if (!isDbId(id)) return "not_found";
    const sb = await createClient();
    const { data, error } = await sb.rpc("extend_package", { p_id: id, p_day: day });
    return error || typeof data !== "string" ? "error" : data;
  }
  const s = (await demoBook(user)).sold.find((x) => x.id === id);
  const today = todayKey(new Date());
  if (!s) return "not_found";
  if (!s.lastDay) return "not_paid";
  if (visitsLeft(s) === 0) return "used_up";
  if (day <= s.lastDay || day < today || day > todayKey(new Date(Date.now() + 366 * 86_400_000))) return "bad_day";
  s.lastDay = day;
  return "saved";
}

/** One visit used (use_package_visit()): on a booking, or on its own when there's none. */
export async function countPackageVisit(user: Owner, b: Business, id: string, bookingId?: string, missed = false): Promise<PackageResult> {
  if (isDbId(b.id)) {
    if (!isDbId(id) || (bookingId && !isDbId(bookingId))) return { kind: "not_found" };
    return rpc("use_package_visit", { p_id: id, p_booking: bookingId ?? null, p_missed: missed });
  }
  const s = (await demoBook(user)).sold.find((x) => x.id === id);
  if (!s) return { kind: "not_found" };
  if (!s.startedAt || !s.lastDay) return { kind: "not_paid" };
  const now = new Date();
  const today = todayKey(now);
  const [bookings, ledger] = await Promise.all([getBookings(user, new Date(now.getTime() - 400 * 86_400_000), new Date(now.getTime() + 2 * 86_400_000)), getLedger(user)]);
  const settled = (bk: string) => ledger.sales.some((x) => x.bookingId === bk);
  if (!bookingId && s.uses.some((u) => u.day === today)) return { kind: "used_today" };
  const bk = bookingId
    ? bookings.find((x) => x.id === bookingId)
    : bookings.find((x) => x.phone === s.phone && x.service.toLowerCase() === s.service.toLowerCase() && (x.status === "booked" || x.status === "arrived") && watParts(x.startsAt).day === today && Date.parse(x.startsAt) <= now.getTime() + 3_600_000 && !settled(x.id));
  if (bookingId && !bk) return { kind: "not_found" };
  if (bk) {
    if (bk.phone !== s.phone) return { kind: "other_person" };
    if (bk.service.toLowerCase() !== s.service.toLowerCase()) return { kind: "other_service" };
    if (missed ? bk.status !== "no_show" : bk.status !== "booked" && bk.status !== "arrived") return { kind: missed ? "not_missed" : "not_found" };
    if (!missed && Date.parse(bk.startsAt) > now.getTime() + 3_600_000) return { kind: "too_early" };
    if (settled(bk.id)) return { kind: "settled" };
    if (!missed) s.uses = s.uses.filter((u) => !(u.bookingId === bk.id && u.missed));
    if (s.uses.some((u) => u.bookingId === bk.id)) return { kind: "already" };
  }
  if (visitsLeft(s) === 0) return { kind: "used_up" };
  const day = bk ? watParts(bk.startsAt).day : today;
  if (day > s.lastDay) return { kind: "ended" };
  let saleId: string | undefined;
  let dueKobo = 0;
  if (!missed) {
    if (bk) {
      dueKobo = dueAfterVisit(bk, s.eachKobo, eachToday(b.services, s));
      await markBooking(user, bk.id, "arrived");
    }
    const item = bk ? (bk.detail ? `${bk.service}, ${bk.detail.toLowerCase()}` : bk.service) : s.option ? `${s.service}, ${s.option.toLowerCase()}` : s.service;
    saleId = (await recordSale(user, { bookingId: bk?.id, name: bk?.firstName ?? s.name, item, totalNaira: dueKobo / 100, paidNaira: 0, method: "cash", phone: s.phone }, now)) ?? undefined;
    if (!saleId) return { kind: "error" };
    markDemoSale(user, saleId, { packageUse: s.id });
  }
  s.uses.push({ id: newId(), day, missed, bookingId: bk?.id, saleId });
  return { kind: "used", left: visitsLeft(s), dueKobo };
}

/** "Give this visit back": the visit's bill goes too, unless extras were paid on it. */
export async function undoPackageVisit(user: Owner, b: Business, useId: string): Promise<boolean> {
  if (isDbId(b.id)) {
    if (!isDbId(useId)) return false;
    const sb = await createClient();
    const { data, error } = await sb.rpc("undo_package_visit", { p_use: useId });
    return !error && data === true;
  }
  for (const s of (await demoBook(user)).sold) {
    const u = s.uses.find((x) => x.id === useId);
    if (!u) continue;
    s.uses = s.uses.filter((x) => x.id !== useId);
    const sale = u.saleId ? (await getLedger(user)).sales.find((x) => x.id === u.saleId) : undefined;
    if (sale && !sale.payments.length) removeDemoSale(user, sale.id);
    else if (sale) markDemoSale(user, sale.id, { packageUse: undefined });
    return true;
  }
  return false;
}

/** What the customer's page shows (never the number). */
export interface PackagePage {
  business: Business;
  name: string;
  service: string;
  option?: string;
  visits: number;
  priceKobo: number;
  eachKobo: number;
  months: number;
  status: "waiting" | "paid" | "cancelled";
  lastDay: string;
  payToken?: string;
  /** Says they've sent the transfer: the business is checking. */
  sent: boolean;
  receiptToken?: string;
  uses: { day: string; missed: boolean }[];
}

export async function getPackagePage(token: string): Promise<PackagePage | null> {
  await connection();
  if (token.startsWith("demo-")) {
    if (!demoAllowed) return null;
    const owner = [...demo.entries()].find(([, d]) => d.sold.some((s) => s.token === token))?.[0];
    const business = owner ? await getBusiness({ id: owner }) : null;
    if (!owner || !business) return null;
    const user = { id: owner, role: "owner" as const };
    const s = (await demoBook(user)).sold.find((x) => x.token === token)!;
    return {
      business, name: s.name, service: s.service, option: s.option, visits: s.visits, priceKobo: s.priceKobo, eachKobo: s.eachKobo, months: s.months,
      status: s.startedAt ? "paid" : s.cancelled ? "cancelled" : "waiting", lastDay: s.lastDay ?? lastDayFrom(todayKey(new Date()), s.months),
      payToken: s.startedAt || s.cancelled ? undefined : s.linkToken, sent: false, receiptToken: (await demoPayLinks(user)).find((l) => l.token === s.linkToken)?.receiptToken, uses: s.uses,
    };
  }
  if (!/^[a-z0-9]{12}$/.test(token)) return null;
  const { data, error } = await adminClient().rpc("package_page", { p_token: token });
  if (error || !data) return null;
  const r = data as Row;
  const found = await getBusinessBySlug(String(r.business_slug));
  if (!found) return null;
  return {
    business: found.business, name: String(r.name), service: String(r.service), option: (r.option as string | null) ?? undefined, visits: Number(r.visits), priceKobo: Number(r.price_kobo),
    eachKobo: Number(r.each_kobo), months: Number(r.months), status: r.status as PackagePage["status"], lastDay: String(r.last_day), payToken: dayOrUndefined(r.pay_token), sent: r.sent === true,
    receiptToken: dayOrUndefined(r.receipt_token), uses: (r.uses as { day: string; missed: boolean }[]) ?? [],
  };
}

/* ------------------------------------------------------------ booking online with one */

/** Who a package link belongs to (server only: the number never reaches the browser) and what can still be booked. */
export interface PackageBooker {
  businessId: string;
  name: string;
  phone: string;
  service: string;
  option?: string;
  lastDay: string;
  /** Visits not used and not already booked. */
  free: number;
  worthKobo: number;
  booked: { token: string; startsAt: string }[];
}

export const isPackageToken = (t: unknown): t is string => typeof t === "string" && /^(demo-[\w-]{4,40}|[a-z0-9]{12})$/.test(t);

/** The demo's bookings still waiting for a visit, as private.package_ahead() picks them. */
async function demoWaiting(owner: Owner): Promise<Booking[]> {
  const now = new Date();
  const [list, ledger] = await Promise.all([getBookings(owner, new Date(now.getTime() - 12 * 3_600_000), new Date(now.getTime() + 370 * 86_400_000)), getLedger(owner)]);
  const settled = new Set(ledger.sales.map((s) => s.bookingId).filter(Boolean));
  return list.filter((x) => (x.status === "booked" || x.status === "arrived") && !x.claimId && !settled.has(x.id));
}

export async function getPackageBooker(token: string): Promise<PackageBooker | null> {
  await connection();
  if (token.startsWith("demo-")) {
    if (!demoAllowed) return null;
    const owner = [...demo.entries()].find(([, d]) => d.sold.some((s) => s.token === token))?.[0];
    const business = owner ? await getBusiness({ id: owner }) : null;
    if (!owner || !business) return null;
    const user: Owner = { id: owner, role: "owner" };
    const d = await demoBook(user);
    const s = d.sold.find((x) => x.token === token)!;
    if (!s.startedAt || !s.lastDay) return null;
    const waiting = (await demoWaiting(user)).filter((x) => x.phone === s.phone && x.service.toLowerCase() === s.service.toLowerCase());
    return {
      businessId: business.id, name: s.name, phone: s.phone, service: s.service, option: s.option, lastDay: s.lastDay, worthKobo: Math.max(s.eachKobo, eachToday(business.services, s) ?? 0),
      free: s.lastDay < todayKey(new Date()) ? 0 : Math.max(0, visitsLeft(s) - waiting.length),
      booked: waiting.filter((x) => x.status === "booked" && x.viewToken && new Date(x.startsAt).getTime() > Date.now()).map((x) => ({ token: x.viewToken!, startsAt: x.startsAt })),
    };
  }
  if (!isPackageToken(token)) return null;
  const { data, error } = await adminClient().rpc("package_booker", { p_token: token });
  if (error || !data) return null;
  const r = data as Row;
  return {
    businessId: String(r.business_id), name: String(r.name), phone: String(r.phone), service: String(r.service), option: (r.option as string | null) ?? undefined, lastDay: String(r.last_day),
    free: Number(r.free), worthKobo: Number(r.worth_kobo), booked: ((r.booked as Row[] | null) ?? []).map((x) => ({ token: String(x.token), startsAt: String(x.starts_at) })),
  };
}

/** What the booking sheet needs to book from a package link: never the number. */
export interface FlowPackage {
  token: string;
  name: string;
  serviceId: string;
  option?: number;
  /** The last WAT day it can be used. */
  until: string;
  worthKobo: number;
}

/** The package's service as this business's page books it today; null: message them instead. */
export async function packageForSheet(token: string, ownerId: string, b: Business): Promise<FlowPackage | null> {
  const p = await getPackageBooker(token);
  if (!p || p.businessId !== b.id || p.free < 1) return null;
  const svc = b.services.find((s) => s.name.trim().toLowerCase() === p.service.trim().toLowerCase());
  if (!svc?.id || !bookableOnline(svc) || b.actions.some((a) => a.kind === "book" && a.value.trim())) return null;
  const option = p.option ? (svc.options ?? []).findIndex((o) => o.label.toLowerCase() === p.option!.toLowerCase()) : undefined;
  if (option === -1 || !(await getBookingRules(ownerId, b))) return null;
  return { token, name: p.name, serviceId: svc.id, option, until: p.lastDay, worthKobo: p.worthKobo };
}

/** Demo only: what a visit covers for a typed number, or null (private.package_cover()). */
export async function demoPackageCover(ownerId: string, b: Business, phone: string, service: string, startsAt: string): Promise<number | null> {
  const user: Owner = { id: ownerId, role: "owner" };
  const { sold } = await demoBook(user);
  const mine = { id: "~new", phone, service, startsAt };
  // The new one goes last: visits already spoken for come first, whatever their day.
  const waiting = (await demoWaiting(user)).filter((x) => x.phone === phone && x.service.toLowerCase() === service.toLowerCase());
  const left = sold.filter((s) => s.phone === phone && s.startedAt && (s.lastDay ?? "") >= watParts(startsAt).day && s.service.toLowerCase() === service.toLowerCase()).reduce((n, s) => n + visitsLeft(s), 0);
  if (left <= waiting.length) return null;
  const p = coveredBookings(sold, [mine], (iso) => watParts(iso).day).get(mine.id);
  return p ? Math.max(p.eachKobo, eachToday(b.services, p) ?? 0) : null;
}

/** What a booking's pass says about their package: used, or a visit covers it (only extras left). Server only. */
export async function getBookingPackage(token: string): Promise<{ used: boolean; leftKobo: number } | null> {
  const mine = demoBookingByToken(token);
  if (mine) {
    const user: Owner = { id: mine.ownerId, role: "owner" };
    const sale = (await getLedger(user)).sales.find((s) => s.bookingId === mine.booking.id);
    if (sale) return sale.packageUse ? { used: true, leftKobo: Math.max(0, sale.totalKobo - sale.payments.reduce((n, x) => n + x.kobo, 0)) } : null;
    const [{ sold }, waiting, b] = await Promise.all([demoBook(user), demoWaiting(user), getBusiness({ id: mine.ownerId })]);
    const p = coveredBookings(sold, waiting, (iso) => watParts(iso).day).get(mine.booking.id);
    return p && b ? { used: false, leftKobo: dueAfterVisit(mine.booking, p.eachKobo, eachToday(b.services, p)) } : null;
  }
  const { data, error } = await adminClient().rpc("booking_package", { p_token: token });
  if (error || !data) return null;
  const r = data as Row;
  return { used: r.used === true, leftKobo: Number(r.left_kobo) };
}
