// "Working with a budget?" (27 Dec 2026): a client types what she can pay. At or above the owner's last
// price it's a yes straight away; below it, or with no last price, the owner answers on Price offers.
// Pure rules; data in lib/price-offers-data.ts, the database in
// supabase/migrations/20261231991000_price_offers.sql. The last price never reaches the business page.

import { shortDate } from "./format";
import type { ServiceItem } from "./types";

export const PRICE_OFFERS_URL = "/app/price-offers";
export const MIN_OFFER_NAIRA = 500;
/** An agreed price can be booked today and the next 2 days. */
export const OFFER_DAYS = 2;

/** One service's last price; `option` when the service has several. */
export interface LastPrice {
  service: string;
  option?: string;
  kobo: number;
}

export interface PriceOffer {
  id: string;
  token: string;
  service: string;
  option?: string;
  listKobo: number;
  askedKobo: number;
  agreedKobo?: number;
  /** Tikka said yes: at or above the last price. */
  auto: boolean;
  status: "waiting" | "agreed" | "declined";
  /** The last day it can be booked, "2026-12-29". */
  until?: string;
  day?: string;
  name?: string;
  /** Owners only (rule 4). */
  phone?: string;
  createdAt: string;
  bookingId?: string;
  startsAt?: string;
}

export interface PriceOfferBook {
  /** Clients can tell them their budget. null: not answered yet, which is off. */
  on: boolean | null;
  last: LastPrice[];
  offers: PriceOffer[];
}

/** What the booking sheet needs from an agreed price: never the number. */
export interface FlowOffer {
  token: string;
  serviceId: string;
  option?: number;
  naira: number;
  until: string;
  /** The owner answered her: her name, and the number is on the server. */
  name?: string;
}

const same = (a?: string, b?: string) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** The prices a budget can be given for: exact ones. Not quotes, per hour, per item or per person. */
export function offerPrices(s: ServiceItem): { option?: string; naira: number }[] {
  if (s.quote || s.priceKind === "ask" || s.unit || s.perPerson) return [];
  if (s.options?.length) return s.options.filter((o) => o.price > 0).map((o) => ({ option: s.options!.length > 1 ? o.label : undefined, naira: o.price }));
  return s.price && s.price > 0 ? [{ naira: s.price }] : [];
}

export const takesBudget = (s: ServiceItem) => !!s.id && offerPrices(s).length > 0;

export const lastPriceOf = (last: LastPrice[], service: string, option?: string) => last.find((l) => same(l.service, service) && same(l.option, option))?.kobo;

export type Verdict = "low" | "enough" | "yes" | "ask";
export function verdict(askedKobo: number, listKobo: number, lastKobo: number | undefined): Verdict {
  if (askedKobo < MIN_OFFER_NAIRA * 100) return "low";
  if (askedKobo >= listKobo) return "enough";
  return lastKobo !== undefined && askedKobo >= lastKobo ? "yes" : "ask";
}

/** The service at her price, for the booking sheet's sums (the server works them out again). */
export function atOfferPrice(s: ServiceItem, o: Pick<FlowOffer, "naira" | "option">): ServiceItem {
  if (!s.options?.length) return { ...s, price: Math.min(s.price ?? o.naira, o.naira) };
  const at = o.option ?? 0;
  return { ...s, options: s.options.map((x, i) => (i === at ? { ...x, price: Math.min(x.price, o.naira) } : x)) };
}

/** Why a last price can't be saved, or null. */
export function lastPriceProblem(naira: number, listNaira: number): string | null {
  if (naira < MIN_OFFER_NAIRA) return `The last price is ₦${MIN_OFFER_NAIRA} or more.`;
  if (naira > listNaira) return "The last price can't be more than the price.";
  return null;
}

export function untilFrom(now: Date): string {
  return new Date(now.getTime() + 3_600_000 + OFFER_DAYS * 86_400_000).toISOString().slice(0, 10);
}
/** "Tue 29 Dec" */
export const offerDay = (day: string) => shortDate(`${day}T12:00:00+01:00`);

export const offerService = (o: Pick<PriceOffer, "service" | "option">) => (o.option ? `${o.service}, ${o.option.toLowerCase()}` : o.service);
const first = (name?: string) => name?.trim().split(/\s+/)[0] || "there";
const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");

export const offerLink = (site: string, slug: string, token: string) => `${site}/${slug}?offer=${token}`;

/** The reply, from the owner's own WhatsApp: yes at her price, another price, or not this time. */
export function offerReply(o: Pick<PriceOffer, "name" | "service" | "option" | "askedKobo" | "listKobo">, v: { business: string; kobo: number | null; until: string; link: string; page: string }): string {
  const hi = `Hi ${first(o.name)}, it's ${v.business}.`;
  const what = offerService(o);
  if (v.kobo === null) return `${hi} Thanks for telling me your budget. I can't do ${naira(o.askedKobo)} for ${what} this time, it's ${naira(o.listKobo)}. If that works for you, pick a time here: ${v.page}`;
  const until = `The price is yours until ${offerDay(v.until)}.`;
  if (v.kobo === o.askedKobo) return `${hi} Yes, I can do ${naira(v.kobo)} for your ${what}. Pick your time here: ${v.link} ${until}`;
  return `${hi} Thanks for telling me your budget. The best I can do for your ${what} is ${naira(v.kobo)}. If that's okay, pick your time here: ${v.link} ${until}`;
}

/** The owner's push: "Bisi's budget is ₦18,000" / "Soft glam is ₦25,000, for Sat 2 Jan. Tap to answer." */
export function offerAlertText(a: { firstName: string; service: string; askedKobo: number; listKobo: number; day?: string | null }): { title: string; body: string } {
  return { title: `${first(a.firstName)}'s budget is ${naira(a.askedKobo)}`, body: `${a.service} is ${naira(a.listKobo)}${a.day ? `, for ${offerDay(a.day)}` : ""}. Tap to answer.` };
}

/** Sorted for the owner's page: to answer, said yes and not booked yet, booked. */
export function offerSections(offers: PriceOffer[], today: string): { waiting: PriceOffer[]; agreed: PriceOffer[]; booked: PriceOffer[] } {
  return {
    waiting: offers.filter((o) => o.status === "waiting"),
    agreed: offers.filter((o) => o.status === "agreed" && !o.bookingId && !!o.phone && (o.until ?? "") >= today),
    booked: offers.filter((o) => !!o.bookingId),
  };
}

export const OFFER_PROBLEM: Record<string, string> = {
  low: `Type an amount from ₦${MIN_OFFER_NAIRA}.`,
  bad_name: "Add your name.",
  bad_phone: "Add your WhatsApp number, like 0803 123 4567, or with + and the country code, like +44.",
  bad_day: "Pick a day from today on.",
  too_many: "You've sent 3 budgets here already. They'll reply on WhatsApp.",
  not_found: "This can't be sent right now. Message them on WhatsApp.",
  slow_down: "Too many tries. Wait a little, then try again.",
  error: "That didn't go through. Try again.",
};
