import "server-only";

// Prepaid packages' data (lib/packages.ts has the rules). Real businesses go through save_package(),
// my_packages(), sell_package(), use_package_visit() and the rest (owner only) and package_page()
// (server only); supabase/migrations/20261231780000_packages.sql. The demo keeps them in memory, sells
// them through its pretend payment links and records them in the demo ledger.

import { randomBytes } from "node:crypto";
import { cache } from "react";
import { connection } from "next/server";
import { todayKey, watParts } from "./bookings";
import { getBookings, markBooking } from "./bookings-data";
import { getBusiness, getBusinessBySlug, isDbId } from "./data";
import { getLedger, markDemoSale, recordSale, removeDemoSale } from "./ledger-data";
import type { PayMethod } from "./ledger";
import { dueAfterVisit, eachToday, lastDayFrom, packageProblem, packageTitle, visitsLeft, type PackageBook, type PackageInput, type PackageOffer, type SoldPackage } from "./packages";
import { cancelDemoPayLink, createDemoPayLink, DEMO_MAX_KOBO, demoPayLinks } from "./paylinks-demo";
import { paystackMode } from "./paystack";
import { demoAllowed } from "./session";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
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
    startedAt: dayOrUndefined(r.started_at), lastDay: dayOrUndefined(r.last_day), byHand: r.by_hand === true, cancelled: r.cancelled === true, saysPaid: r.says_paid === true,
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
      eachKobo: o.each_kobo == null ? null : Number(o.each_kobo),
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
  const o = { id: newId(), ...p };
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

export type SellHow = "link" | Exclude<PayMethod, "pay_link">;

export async function sellPackage(user: Owner, b: Business, offerId: string, who: { name: string; phone: string }, how: SellHow): Promise<PackageResult> {
  if (isDbId(b.id)) {
    if (!isDbId(offerId)) return { kind: "not_found" };
    return rpc("sell_package", { p_offer: offerId, p_name: who.name, p_phone: who.phone, p_how: how, p_mode: paystackMode() ?? "" });
  }
  const d = await demoBook(user);
  const o = d.offers.find((x) => x.id === offerId);
  const eachKobo = o ? eachToday(b.services, o) : null;
  if (!o) return { kind: "not_found" };
  if (!eachKobo) return { kind: "no_service" };
  const now = new Date();
  const waiting = d.sold.find((s) => s.offerId === offerId && s.phone === who.phone && !s.startedAt && !s.cancelled);
  if (waiting) {
    if (how === "link" && waiting.priceKobo === o.priceKobo && waiting.visits === o.visits && waiting.months === o.months) return { kind: "sold", id: waiting.id, token: waiting.token, paid: false };
    await cancelSoldPackage(user, b, waiting.id);
  }
  const s: DemoSold = {
    id: newId(), offerId, token: `demo-${randomBytes(9).toString("base64url")}`, phone: who.phone, name: who.name, service: o.service, option: o.option, visits: o.visits,
    priceKobo: o.priceKobo, eachKobo, months: o.months, createdAt: now.toISOString(), byHand: how !== "link", cancelled: false, saysPaid: false, uses: [],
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
