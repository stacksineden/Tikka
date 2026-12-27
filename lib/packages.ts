// Prepaid packages (docs/PACKAGES.md, Tikka Plus phase 3): a customer pays once for several visits
// ("5 gel nails for ₦65,000, use within 6 months"). Pure rules and words, so the owner's screens, Today,
// Money, the customer's page and the tests agree; the database checks them all again
// (supabase/migrations/20261231780000_packages.sql). Amounts are kobo, days are WAT (YYYY-MM-DD).

import { naira } from "./format";
import type { ServiceItem } from "./types";

export const PACKAGE_VISITS = [2, 3, 4, 5, 6, 8, 10];
export const PACKAGE_MONTHS = [1, 3, 6, 12] as const;

/** A package the owner sells. */
export interface PackageOffer {
  id: string;
  service: string;
  option?: string;
  visits: number;
  priceKobo: number;
  months: number;
  /** One visit's price today; null when the service is gone or can't be a package any more. */
  eachKobo: number | null;
  /** Shown on the business page for customers to buy (the owner can hide it). */
  onPage: boolean;
}

/** One a customer can buy on the business page now. */
export type PageOffer = Omit<PackageOffer, "eachKobo" | "onPage"> & { eachKobo: number };

export interface PackageUse {
  id: string;
  day: string;
  missed: boolean;
  bookingId?: string;
}

/** One sold to a customer. It starts the day it's paid. */
export interface SoldPackage {
  id: string;
  token: string;
  phone: string;
  name: string;
  service: string;
  option?: string;
  visits: number;
  priceKobo: number;
  /** One visit's usual price when it was sold. */
  eachKobo: number;
  months: number;
  createdAt: string;
  startedAt?: string;
  lastDay?: string;
  /** Recorded by the owner (no payment link). */
  byHand: boolean;
  /** They bought it themselves on the business page. */
  boughtOnline: boolean;
  cancelled: boolean;
  /** Not paid yet, but they say they sent the transfer: Check payments answers it. */
  saysPaid: boolean;
  uses: PackageUse[];
}

export interface PackageBook {
  offers: PackageOffer[];
  sold: SoldPackage[];
}

const n = (kobo: number) => naira(kobo / 100);
type Named = { service: string; option?: string };

/** "Gel nails (Short)" */
export const packageService = (p: Named) => `${p.service}${p.option ? ` (${p.option})` : ""}`;
/** "5 visits: Gel nails (Short)": the sale and the payment link, as the database writes it. */
export const packageTitle = (p: Named & { visits: number }) => `${p.visits} visits: ${packageService(p)}`.slice(0, 60);
export const monthsWord = (m: number) => (m === 1 ? "1 month" : `${m} months`);
export const visitsWord = (v: number) => (v === 1 ? "1 visit" : `${v} visits`);

/** "23 June 2027" */
export const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The last day of something that starts on `day`: the same date, that many months on (31 Aug + 6 is 28 Feb), as Postgres does it. */
export function lastDayFrom(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, end))).toISOString().slice(0, 10);
}

export type SoldState = "waiting" | "says_paid" | "active" | "used_up" | "ended" | "cancelled";

export const visitsLeft = (s: Pick<SoldPackage, "visits" | "uses">) => Math.max(0, s.visits - s.uses.length);

export function soldState(s: SoldPackage, today: string): SoldState {
  if (!s.startedAt) return s.cancelled ? "cancelled" : s.saysPaid ? "says_paid" : "waiting";
  if (visitsLeft(s) === 0) return "used_up";
  return s.lastDay && s.lastDay < today ? "ended" : "active";
}

/** The visits still to give and what they're worth at the price each customer paid. Money already in, never new money. */
export function visitsOwed(sold: SoldPackage[], today: string): { visits: number; kobo: number; people: number } {
  let visits = 0;
  let kobo = 0;
  const people = new Set<string>();
  for (const s of sold) {
    if (soldState(s, today) !== "active") continue;
    const left = visitsLeft(s);
    visits += left;
    kobo += Math.round((s.priceKobo * left) / s.visits);
    people.add(s.phone);
  }
  return { visits, kobo, people: people.size };
}

/** The package a booking can use: theirs, that service, still good on the day; the one that ends first. */
export function packageFor(sold: SoldPackage[], phone: string | undefined, service: string, day: string): SoldPackage | null {
  if (!phone) return null;
  const same = service.trim().toLowerCase();
  return (
    sold
      .filter((s) => s.phone === phone && s.startedAt && visitsLeft(s) > 0 && !!s.lastDay && s.lastDay >= day && s.service.trim().toLowerCase() === same)
      .sort((a, b) => a.lastDay!.localeCompare(b.lastDay!) || a.createdAt.localeCompare(b.createdAt))[0] ?? null
  );
}

/**
 * Which bookings still to come a visit covers, the earliest first, never more than the visits left
 * (private.package_left() and package_ahead() in the database). For bookings with no bill yet.
 */
export function coveredBookings<B extends { id: string; phone?: string | null; service: string; startsAt: string }>(sold: SoldPackage[], bookings: B[], dayOf: (iso: string) => string): Map<string, SoldPackage> {
  const taken = new Map<string, number>();
  const out = new Map<string, SoldPackage>();
  for (const b of [...bookings].sort((x, y) => x.startsAt.localeCompare(y.startsAt) || x.id.localeCompare(y.id))) {
    const free = sold.filter((s) => visitsLeft(s) > (taken.get(s.id) ?? 0));
    const p = packageFor(free, b.phone ?? undefined, b.service, dayOf(b.startsAt));
    if (!p) continue;
    taken.set(p.id, (taken.get(p.id) ?? 0) + 1);
    out.set(b.id, p);
  }
  return out;
}

/** What a used visit leaves to pay: only what was added on top. A visit covers the service even after a price rise. */
export function dueAfterVisit(b: { priceKobo?: number | null; depositPaidKobo?: number | null; depositCounts?: boolean | null }, eachKobo: number, eachNow: number | null): number {
  return Math.max(0, (b.priceKobo ?? 0) - Math.max(eachKobo, eachNow ?? 0) - (b.depositCounts === false ? 0 : (b.depositPaidKobo ?? 0)));
}

/** What it costs without the package, and what they save (0 when there's nothing to compare). */
export function packageSaving(o: { visits: number; priceKobo: number; eachKobo: number | null }): { usualKobo: number; savedKobo: number } {
  const usualKobo = (o.eachKobo ?? 0) * o.visits;
  return { usualKobo, savedKobo: Math.max(0, usualKobo - o.priceKobo) };
}

/** A price to start from: about 10% off the usual total, to the nearest ₦500 below. */
export function suggestPrice(eachKobo: number, visits: number): number {
  const total = eachKobo * visits;
  const p = Math.floor((total * 0.9) / 50_000) * 50_000;
  return p >= 10_000 ? p : total;
}

/** What can be a package: an exact price for one visit. Never quotes, whole days, per hour, per item or per person. */
export function packageChoices(services: ServiceItem[]): { service: string; option?: string; eachKobo: number }[] {
  return services
    .filter((s) => !s.quote && !s.eventDay && !s.perPerson && !s.unit && s.priceKind !== "ask")
    .flatMap((s) =>
      s.options?.length
        ? s.options.map((o) => ({ service: s.name, option: o.label, eachKobo: Math.round(o.price * 100) }))
        : s.price
          ? [{ service: s.name, eachKobo: Math.round(s.price * 100) }]
          : [],
    )
    .filter((c) => c.eachKobo > 0);
}

/** One visit's price today for a package's service, or null (private.package_each()). */
export function eachToday(services: ServiceItem[], p: Named): number | null {
  const low = (x?: string) => (x ?? "").trim().toLowerCase();
  return packageChoices(services).find((c) => low(c.service) === low(p.service) && low(c.option) === low(p.option))?.eachKobo ?? null;
}

export interface PackageInput {
  service: string;
  option?: string;
  visits: number;
  priceKobo: number;
  months: number;
}

export type PackageProblem = "no_service" | "bad_visits" | "bad_months" | "too_small" | "not_cheaper" | "too_big";

export function packageProblem(p: PackageInput, eachKobo: number | null, maxKobo?: number): PackageProblem | null {
  if (!eachKobo) return "no_service";
  if (!Number.isInteger(p.visits) || p.visits < 2 || p.visits > 10) return "bad_visits";
  if (!(PACKAGE_MONTHS as readonly number[]).includes(p.months)) return "bad_months";
  if (!Number.isInteger(p.priceKobo) || p.priceKobo < 10_000) return "too_small";
  if (p.priceKobo > eachKobo * p.visits) return "not_cheaper";
  if (maxKobo && p.priceKobo > maxKobo) return "too_big";
  return null;
}

/** Why something didn't work, in owners' words. */
export function packageError(kind: string, maxKobo?: number): string {
  const text: Record<string, string> = {
    needs_plus: "Making and selling prepaid visits is part of Tikka Plus.",
    needs_id: "Add your ID on Get paid first. You can sell prepaid visits once it's approved.",
    no_service: "Pick a service with an exact price.",
    bad_visits: "Pick 2 to 10 visits.",
    bad_months: "Pick how long they have to use it.",
    too_small: "Type the price for all the visits.",
    not_cheaper: "That's more than paying each time. Make it cheaper.",
    too_big: `That's more than you can take in one payment for now${maxKobo ? ` (${n(maxKobo)})` : ""}. Use fewer visits, or message Tikka to raise it.`,
    too_many: "You have 20 sets of prepaid visits. Remove one first.",
    bad_name: "Add their name.",
    bad_phone: "Add their WhatsApp number.",
    bad_note: "Add their name.",
    no_account: "Add your bank account on Get paid first.",
    account_check: "We're checking your new bank account. Try again once we have, usually the same day.",
    account_again: "Add your bank account again on Get paid.",
    check_payment: "They say they've already sent the money. Answer it on Check payments first.",
    paid_online: "They paid for this one, so it stays. Give them their visits, or sort it out with them.",
    used: "A visit has been used from it. Give that visit back first.",
    not_paid: "They haven't paid for it yet.",
    used_up: "All its visits are used.",
    ended: "Its time has run out. Give them more time first.",
    other_person: "Those visits belong to another number.",
    other_service: "Those visits are for a different service.",
    settled: "That booking is already marked paid.",
    already: "A visit is already counted for that booking.",
    too_early: "You can use a visit from an hour before their time.",
    used_today: "You've already used a visit for them today.",
    bad_day: "Pick a day after the one they have now, up to a year from today.",
  };
  return text[kind] ?? "That didn't work. Try again.";
}

/** What a customer buying on the page sees when it doesn't go through. */
export const BUY_PROBLEM_TEXT: Record<string, string> = {
  bad_name: "Add your name.",
  bad_phone: "Type your WhatsApp number, like 0803 123 4567, or with + and the country code, like +44.",
  not_found: "These visits aren't for sale any more. Refresh the page to see what there is.",
  no_pay: "You can't pay for this online right now. Message them on WhatsApp instead.",
  too_many: "You've started this a few times without paying. Message them on WhatsApp and they'll send you the link.",
  slow_down: "That's a lot of tries. Wait a few minutes, then try again.",
  error: "That didn't go through. Check your connection and try again.",
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The owner's WhatsApp message with a package to pay for. */
export function packageOfferMessage(businessName: string, name: string, o: { service: string; option?: string; visits: number; priceKobo: number; months: number; eachKobo: number | null }, url: string): string {
  const { usualKobo, savedKobo } = packageSaving(o);
  return [
    `Hi ${firstName(name)}, here are your prepaid visits at ${businessName}: ${visitsWord(o.visits)} for ${packageService(o)}, ${n(o.priceKobo)}${savedKobo > 0 ? ` instead of ${n(usualKobo)}` : ""}.`,
    `You pay once, then come any time in the next ${monthsWord(o.months)}.`,
    `See it and pay here: ${url}`,
  ].join("\n\n");
}

/** Paid: what they have left, and their page. */
export function packageLeftMessage(businessName: string, s: SoldPackage, url: string): string {
  const left = visitsLeft(s);
  return `Hi ${firstName(s.name)}, you have ${visitsWord(left)} left for ${packageService(s)} at ${businessName}. Use ${left === 1 ? "it" : "them"} by ${longDay(s.lastDay ?? "")}. See your visits and book here: ${url}`;
}

/* ------------------------------------------------------------ reminders (Things to do) */

export interface PackageNudge {
  id: string;
  /** Kept in job_marks, so each reminder is asked once; a new last day asks again. */
  ref: string;
  stage: "unpaid" | "bought" | "soon" | "last";
  phone: string;
  title: string;
  detail: string;
  message: string;
}

/** "3 weeks", "5 days", "today" */
export const timeLeft = (days: number) => (days >= 14 ? `${Math.floor(days / 7)} weeks` : days > 1 ? `${days} days` : days === 1 ? "1 day" : "today");

/**
 * Who with a package is worth a message: bought one on the page and hasn't booked, has visits not
 * booked and little time left (3 weeks, then the last one; 2 weeks for a one-month package), or picked
 * one on the page and hasn't paid. `booked` is how many of each package's visits are already booked.
 */
export function packageNudges(sold: SoldPackage[], booked: Map<string, number>, v: { now: Date; today: string; business: string; site: string }): PackageNudge[] {
  const out: (PackageNudge & { order: number })[] = [];
  const age = (iso: string) => (v.now.getTime() - Date.parse(iso)) / 3_600_000;
  const same = (a: SoldPackage, b: SoldPackage) => a.phone === b.phone && a.service.toLowerCase() === b.service.toLowerCase();
  for (const s of sold) {
    const state = soldState(s, v.today);
    const first = firstName(s.name);
    const what = packageService(s);
    const url = `${v.site}/pk/${s.token}`;
    if (state === "waiting" && s.boughtOnline && age(s.createdAt) >= 1 && age(s.createdAt) < 72) {
      // They may have started it twice, or paid for another one.
      if (sold.some((x) => x.id !== s.id && same(x, s) && (soldState(x, v.today) !== "waiting" ? x.createdAt >= s.createdAt || soldState(x, v.today) === "active" : x.createdAt > s.createdAt))) continue;
      out.push({
        id: s.id, ref: `${s.id}:unpaid`, stage: "unpaid", phone: s.phone, order: 1,
        title: `${first} picked prepaid visits, not paid yet`,
        detail: `${visitsWord(s.visits)} for ${what} · ${n(s.priceKobo)}`,
        message: `Hi ${first}, it's ${v.business}. I saw you picked ${visitsWord(s.visits)} for ${what}, ${n(s.priceKobo)}. Do you still want it? You can pay here: ${url}`,
      });
      continue;
    }
    if (state !== "active" || !s.lastDay || !s.startedAt) continue;
    const free = visitsLeft(s) - (booked.get(s.id) ?? 0);
    if (free <= 0) continue;
    const days = Math.round((Date.parse(s.lastDay) - Date.parse(v.today)) / 86_400_000);
    const last = days <= 7;
    if (last || days <= (s.months === 1 ? 14 : 21)) {
      const them = free === 1 ? "it" : "them";
      out.push({
        id: s.id, ref: `${s.id}:${s.lastDay}:${last ? "last" : "soon"}`, stage: last ? "last" : "soon", phone: s.phone, order: last ? 0 : 3,
        title: `${first} has ${visitsWord(free)} left`,
        detail: `${what} · ${days <= 0 ? `today is the last day to use ${them}` : `${timeLeft(days)} to use ${them}`}`,
        message: `Hi ${first}, it's ${v.business}. You still have ${visitsWord(free)} for ${what}, already paid for. ${days <= 0 ? "Today is the last day" : `Please use ${them} by ${longDay(s.lastDay)}`}. Shall I book you in? Or pick a time here: ${url}`,
      });
    } else if (s.boughtOnline && age(s.startedAt) < 7 * 24 && s.uses.length === 0 && free === s.visits)
      out.push({
        id: s.id, ref: `${s.id}:bought`, stage: "bought", phone: s.phone, order: 2,
        title: `${first} bought prepaid visits`,
        detail: `${visitsWord(s.visits)} for ${what} · help them book the first one`,
        message: `Hi ${first}, it's ${v.business}. Thank you for buying ${visitsWord(s.visits)} for ${what}! When would you like to come in first? You can pick a time here, and see how many visits you have left: ${url}`,
      });
  }
  return out.sort((a, b) => a.order - b.order).map((x) => ({ id: x.id, ref: x.ref, stage: x.stage, phone: x.phone, title: x.title, detail: x.detail, message: x.message }));
}

/** After a visit is used on Today. */
export function usedLine(name: string, left: number, dueKobo: number): string {
  return `${firstName(name)}'s visit is used. ${left === 0 ? "That was their last prepaid visit." : `${visitsWord(left)} left.`}${dueKobo > 0 ? ` ${n(dueKobo)} left to pay for the extras.` : " Nothing to pay."}`;
}
