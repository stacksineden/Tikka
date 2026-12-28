import "server-only";

// Price offers' data (lib/price-offers.ts has the rules). Real businesses: offer_price(), send_price_offer()
// and price_offer() are server only; the owner's own go through my_price_offers(), set_budgets(), set_last_prices()
// and answer_price_offer(). The demo keeps them in memory.

import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { todayKey } from "./bookings";
import { demoBookingByToken } from "./bookings-data";
import { getBusinessBySlug, isDbId } from "./data";
import { bookableOnline } from "./page";
import { lastPriceOf, offerPrices, takesBudget, untilFrom, verdict, type FlowOffer, type LastPrice, type PriceOffer, type PriceOfferBook } from "./price-offers";
import { demoAllowed } from "./session";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role">;
type Row = Record<string, unknown>;
type DemoOffer = Omit<PriceOffer, "status"> & { status: PriceOffer["status"] | "new"; visitor: string; bookingToken?: string };
interface DemoBook {
  on: boolean | null;
  last: LastPrice[];
  offers: DemoOffer[];
}
const demo: Map<string, DemoBook> = ((globalThis as { __tikkaPriceOffers?: Map<string, DemoBook> }).__tikkaPriceOffers ??= new Map());
const demoOf = (owner: string) => {
  const d = demo.get(owner) ?? { on: null, last: [], offers: [] };
  demo.set(owner, d);
  return d;
};
const EMPTY: PriceOfferBook = { on: false, last: [], offers: [] };
const text = (v: unknown) => (v ? String(v) : undefined);
export const isOfferToken = (t: unknown): t is string => typeof t === "string" && /^[a-f0-9]{16,40}$/.test(t);

/* ------------------------------------------------------------ the client */

/** The services that show "Working with a budget?" on the page, once the owner said yes to budgets. */
export async function budgetServices(ownerId: string, b: Business): Promise<string[]> {
  const able = b.services.filter((s) => takesBudget(s) && bookableOnline(s)).map((s) => s.name);
  if (!able.length) return [];
  if (!isDbId(ownerId)) return demoAllowed && demo.get(ownerId)?.on ? able : [];
  const { data } = await adminClient().rpc("price_offers_open", { p_business: b.id });
  return data === true ? able : [];
}

export type OfferAnswer = { kind: "yes"; token: string; naira: number; until: string } | { kind: "ask"; token: string } | { kind: "enough" | "told" | "low" | "not_found" | "error" };

export async function offerPrice(slug: string, service: string, option: string | undefined, naira: number, visitor: string): Promise<OfferAnswer> {
  const found = await getBusinessBySlug(slug);
  const kobo = Math.round(naira * 100);
  if (!found || !Number.isSafeInteger(kobo) || kobo > 2_000_000_000) return { kind: "not_found" };
  if (isDbId(found.ownerId)) {
    const { data, error } = await adminClient().rpc("offer_price", { p_business: found.business.id, p_service: service, p_option: option ?? "", p_kobo: kobo, p_visitor: visitor });
    if (error || !data) return { kind: "error" };
    const r = data as Row;
    if (r.kind === "yes") return { kind: "yes", token: String(r.token), naira: Number(r.kobo) / 100, until: String(r.until) };
    if (r.kind === "ask") return { kind: "ask", token: String(r.token) };
    return { kind: r.kind as "enough" };
  }
  const svc = found.business.services.find((s) => s.name === service);
  const d = demoOf(found.ownerId);
  const list = svc && offerPrices(svc).find((p) => (p.option ?? "") === (option ?? ""));
  if (!demoAllowed || !d.on || !svc || !list) return { kind: "not_found" };
  const listKobo = list.naira * 100;
  const last = lastPriceOf(d.last, service, list.option);
  const v = verdict(kobo, listKobo, last);
  if (v === "low" || v === "enough") return { kind: v };
  const had = d.offers.find((o) => o.visitor === visitor && o.service === service && o.option === list.option);
  if (had) {
    if (had.status === "agreed" && had.until! >= todayKey(new Date()) && !demoBooking(had)) return { kind: "yes", token: had.token, naira: had.agreedKobo! / 100, until: had.until! };
    return had.status === "new" ? { kind: "ask", token: had.token } : { kind: "told" };
  }
  const yes = v === "yes";
  const o: DemoOffer = { id: randomBytes(8).toString("hex"), token: randomBytes(12).toString("hex"), service, option: list.option, listKobo, askedKobo: kobo, visitor, auto: yes, status: yes ? "agreed" : "new", agreedKobo: yes ? kobo : undefined, until: yes ? untilFrom(new Date()) : undefined, createdAt: new Date().toISOString() };
  d.offers.unshift(o);
  return yes ? { kind: "yes", token: o.token, naira, until: o.until! } : { kind: "ask", token: o.token };
}

/** Her name, number (already +234…) and day: the owner sees it now. The id is for the owner's alert. */
export async function sendPriceOffer(token: string, visitor: string, who: { name: string; phone: string; day?: string }): Promise<{ ok: true; id?: string } | { ok: false; reason: string }> {
  for (const d of demo.values()) {
    const o = d.offers.find((x) => x.token === token && x.visitor === visitor);
    if (!o) continue;
    if (o.status !== "new") return { ok: false, reason: "told" };
    if (who.name.trim().length < 2) return { ok: false, reason: "bad_name" };
    Object.assign(o, { status: "waiting", name: who.name.trim(), phone: who.phone, day: who.day });
    return { ok: true };
  }
  const { data, error } = await adminClient().rpc("send_price_offer", { p_token: token, p_visitor: visitor, p_name: who.name, p_phone: who.phone, p_day: who.day ?? null });
  if (error || !data) return { ok: false, reason: "error" };
  const r = data as { ok?: boolean; id?: string; problem?: string };
  return r.ok ? { ok: true, id: r.id } : { ok: false, reason: r.problem ?? "error" };
}

const demoBooking = (o: DemoOffer) => {
  const k = o.bookingToken ? demoBookingByToken(o.bookingToken)?.booking : undefined;
  return k && k.status !== "cancelled" ? k : undefined;
};

export interface OpenedOffer {
  businessId: string;
  service: string;
  option?: string;
  kobo: number;
  until: string;
  name?: string;
  phone?: string;
  /** Already booked with it: the booking's pass. */
  booking?: string;
  open: boolean;
}

/** An agreed price's link. Server only: it holds her number. */
export async function openOffer(token: string, ownerId: string, b: Pick<Business, "id">): Promise<OpenedOffer | null> {
  if (!isDbId(ownerId)) {
    const o = demo.get(ownerId)?.offers.find((x) => x.token === token);
    if (!o?.agreedKobo || !o.until) return null;
    const booked = demoBooking(o);
    return { businessId: b.id, service: o.service, option: o.option, kobo: o.agreedKobo, until: o.until, name: o.name, phone: o.phone, booking: booked?.viewToken, open: o.status === "agreed" && !booked && o.until >= todayKey(new Date()) };
  }
  const { data } = await adminClient().rpc("price_offer", { p_token: token });
  const r = data as Row | null;
  if (!r || r.business_id !== b.id || !r.kobo || !r.until) return null;
  return { businessId: b.id, service: String(r.service), option: text(r.option), kobo: Number(r.kobo), until: String(r.until), name: text(r.name), phone: text(r.phone), booking: text(r.booking), open: r.open === true };
}

/** For the booking sheet: which service and option, at what price. Never the number. */
export function flowOffer(token: string, o: OpenedOffer, b: Business): FlowOffer | null {
  const svc = b.services.find((s) => s.name.trim().toLowerCase() === o.service.trim().toLowerCase());
  if (!o.open || !svc?.id || !bookableOnline(svc) || !takesBudget(svc)) return null;
  const option = o.option ? (svc.options ?? []).findIndex((x) => x.label.toLowerCase() === o.option!.toLowerCase()) : svc.options?.length ? 0 : undefined;
  if (option === -1) return null;
  return { token, serviceId: svc.id, option, naira: o.kobo / 100, until: o.until, name: o.phone ? o.name : undefined };
}

/** Demo only: its booking was made with this price. */
export function demoOfferBooked(ownerId: string, token: string, bookingToken: string): void {
  const o = demo.get(ownerId)?.offers.find((x) => x.token === token);
  if (o) o.bookingToken = bookingToken;
}

/* ------------------------------------------------------------ the owner */

export async function getPriceOffers(user: Owner, b: Pick<Business, "id">): Promise<PriceOfferBook> {
  if (user.role !== "owner") return EMPTY;
  await connection();
  if (!isDbId(b.id)) {
    const d = demoOf(user.id);
    const offers: PriceOffer[] = [];
    for (const o of d.offers) {
      const k = demoBooking(o);
      if (o.status === "new" || (!o.phone && !k)) continue;
      offers.push({ id: o.id, token: o.token, service: o.service, option: o.option, listKobo: o.listKobo, askedKobo: o.askedKobo, agreedKobo: o.agreedKobo, auto: o.auto, status: o.status, until: o.until, day: o.day, createdAt: o.createdAt, name: k?.firstName ?? o.name, phone: k?.phone ?? o.phone, bookingId: k?.id, startsAt: k?.startsAt });
    }
    return { on: d.on, last: d.last, offers };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_price_offers", { p_business: b.id });
  if (error || !data) return EMPTY;
  const r = data as { on: boolean | null; last: Row[]; offers: Row[] };
  return {
    on: r.on ?? null,
    last: r.last.map((x) => ({ service: String(x.service), option: text(x.option), kobo: Number(x.kobo) })),
    offers: r.offers.map((o) => ({
      id: String(o.id), token: String(o.token), service: String(o.service), option: text(o.option), listKobo: Number(o.list_kobo), askedKobo: Number(o.asked_kobo),
      agreedKobo: o.agreed_kobo == null ? undefined : Number(o.agreed_kobo), auto: o.auto === true, status: o.status as PriceOffer["status"], until: text(o.until), day: text(o.day),
      name: text(o.name), phone: text(o.phone), createdAt: String(o.created_at), bookingId: text(o.booking_id), startsAt: text(o.starts_at),
    })),
  };
}

/** The owner's answer to "Do you want clients to tell you their budget?". */
export async function setBudgets(user: Owner, b: Pick<Business, "id">, on: boolean): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(b.id)) {
    demoOf(user.id).on = on;
    return true;
  }
  return !(await (await createClient()).rpc("set_budgets", { p_business: b.id, p_on: on })).error;
}

/** One service's last prices (none clears them). `was`: its name before, when it was renamed. */
export async function setLastPrices(user: Owner, b: Pick<Business, "id" | "services">, service: string, rows: { option?: string; kobo: number }[], was?: string): Promise<string> {
  if (user.role !== "owner") return "error";
  if (!isDbId(b.id)) {
    const svc = b.services.find((s) => s.name.trim().toLowerCase() === service.trim().toLowerCase());
    if (!svc) return "not_found";
    for (const r of rows) {
      const list = offerPrices(svc).find((p) => (p.option ?? "").toLowerCase() === (r.option ?? "").toLowerCase());
      if (!list || r.kobo < 50_000) return "bad_price";
      if (r.kobo > list.naira * 100) return "too_high";
    }
    const d = demoOf(user.id);
    const names = [service, was ?? service].map((n) => n.trim().toLowerCase());
    d.last = [...d.last.filter((l) => !names.includes(l.service)), ...rows.map((r) => ({ service: names[0], option: r.option?.toLowerCase(), kobo: r.kobo }))];
    return "saved";
  }
  const { data, error } = await (await createClient()).rpc("set_last_prices", { p_business: b.id, p_service: service, p_rows: rows.map((r) => ({ option: r.option ?? "", kobo: r.kobo })), p_was: was ?? null });
  return error ? "error" : String(data);
}

/** Yes at a price, or no (null). It can change until she books. */
export async function answerPriceOffer(user: Owner, b: Pick<Business, "id">, id: string, kobo: number | null): Promise<string> {
  if (user.role !== "owner") return "error";
  if (!isDbId(b.id)) {
    const o = demo.get(user.id)?.offers.find((x) => x.id === id);
    if (!o || o.status === "new" || demoBooking(o)) return "booked";
    if (kobo !== null && (kobo < 50_000 || kobo > o.listKobo)) return "bad_price";
    Object.assign(o, kobo === null ? { status: "declined", agreedKobo: undefined, until: undefined } : { status: "agreed", agreedKobo: kobo, until: untilFrom(new Date()) });
    return o.status;
  }
  const { data, error } = await (await createClient()).rpc("answer_price_offer", { p_offer: id, p_kobo: kobo });
  return error ? "error" : String(data);
}
