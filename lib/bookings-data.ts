import { zoneFee } from "./travel";
import { atOfferPrice, type FlowOffer } from "./price-offers";
import { dbBookingPeople, dbMyBookingPerson, dbRemoveBookingPerson, dbSaveBookingPerson, dbSetBookingPerson, dbMyTimeOff, dbAddTimeOff, dbRemoveTimeOff, dbChooseState, dbChoosers, dbPersonChangeTold, dbSetChoose, dbSetPersonServices, type PersonResult } from "./booking-people-db";
import { clashOf, defaultPerson, doesService, offThen, type CalendarPerson, type Chooser, type TimeOff } from "./staff-calendar";
import "server-only";

import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { freeWithTikka } from "./bill";
import { withGroupWords } from "./group";
import {
  DEFAULT_MINUTES,
  DEFAULT_RULES,
  EVENT_AHEAD_DAYS,
  GRID,
  isFull,
  MAX_UPCOMING,
  openRange,
  watParts,
  type Booking,
  type BookingBlock,
  type BookingRules,
  type BookingSetup,
  gapAfter,
  watInstant,
} from "./bookings";
import { depositOn } from "./presets";
import { nextStep, planSteps, todayWat, type LaterPayment, type QuotePart } from "./quote-parts";
import { countNoShows, DEFAULT_NO_SHOW_RULE, paysInFull, type NoShowRule, type NoShowStatus } from "./no-show";
import { dropDemoSale, getLedger } from "./ledger-data";
import { priceBooking, type BookingChoice } from "./booking-price";
import {
  dbAddBooking,
  dbDepositLinkOptions,
  dbSetPaidInFull,
  dbSetBookingFree,
  dbAddBookingTravel, dbSetBookingPeople, dbSetBookingPrice,
  dbAddToBooking,
  dbPayLinkDeposit,
  type DepositLinkOption,
  dbRecordBookingDeposit, dbAddBookingPayment, dbRemoveBookingPayment,
  dbBlockTime,
  dbBookingPass,
  dbBookingRules,
  dbBookings,
  dbBookingSetup,
  dbBookTime,
  dbCancelBooking,
  dbMarkBooking,
  dbMoveBooking,
  dbRemoveBlock,
  dbSaveBookingSettings,
  dbBookingLeads,
  dbBookingDeposits,
  dbTikkaInfo,
  dbBookForClaim,
  dbCheckBookingCode,
  type BookingPass,
  type BookResult,
  dbChangeFromPass,
  dbPassBooking,
  dbJoinWaitlist,
  dbGetWaitlist,
  dbRemoveWaitlist,
  dbNoShowRule,
  dbSetNoShowRule,
  dbNoShowStatus,
  dbForgiveNoShows,
} from "./bookings-db";
import { demoTikkaForBooking, getBusiness, getBusinessBySlug, isDbId, memberBusinessId } from "./data";
import { demoPassReviews } from "./booking-reviews-demo";
import { phoneKey } from "./phone";
import { adminClient } from "./supabase/admin";
import { passReviewState, validateReview, REVIEW_WINDOW_DAYS, type PassReviewState, type ReviewRecord } from "./redeem";
import { dbPassReview, dbSubmitPassReview } from "./reviews-db";
import type { SessionUser } from "./types";
import type { Business, ServiceItem } from "./types";

// Bookings (docs/BOOKINGS.md): pages call these. Real businesses go to Supabase; the demo business
// keeps its bookings in memory with the same rules (lib/bookings.ts). Bookings use the real clock,
// in the demo too, so the times on the business page and the dashboard agree.

export type { BookingPass, BookResult };
export type Act = { kind: string; [k: string]: unknown };

/** A service's length for the calendar. Unset: one hour. */
export function serviceMinutes(s: Pick<ServiceItem, "minutes">): number {
  return s.minutes ?? DEFAULT_MINUTES;
}

/* ------------------------------------------------------------ DEMO store */

interface DemoBooking extends Booking {
  futureOffers: boolean;
  /** Made from a quote (lib/quotes-data.ts); a whole-day quote blocks its day for other brides. */
  quoteId?: string;
  wholeDay?: boolean;
}
interface DemoBook {
  setup: Omit<BookingSetup, "blocks">;
  minutes: Record<string, number | null>;
  bookings: DemoBooking[];
  blocks: BookingBlock[];
  /** No-show protection (lib/no-show.ts): the rule, and when the owner forgave each number. */
  noShow?: NoShowRule;
  forgiven?: Record<string, string>;
  /** The people who do the work (lib/staff-calendar.ts); past bookings keep the name of someone taken off. */
  people?: (CalendarPerson & { removed?: boolean })[];
  /** Customers choose who they want. */
  choosePerson?: boolean;
}
const DEMO_OWNER = "Amaka";
const demo: Map<string, DemoBook> = ((globalThis as { __tikkaBookings?: Map<string, DemoBook> }).__tikkaBookings ??= new Map());

const ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
function demoCode(): string {
  const b = randomBytes(6);
  return "BK-" + [...b].map((x) => ALPHABET[x % 25]).join("");
}

/** "75 min" → 75, "1 hr" → 60, "1½ hrs" → 90; rounded to 15 minutes. */
function parseDuration(text?: string): number | null {
  if (!text) return null;
  const t = text.toLowerCase().replace("½", ".5");
  const h = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/.exec(t);
  const m = /(\d+)\s*(m|min|mins|minutes)\b/.exec(t);
  const total = (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
  return total >= 15 ? Math.min(600, Math.round(total / 15) * 15) : null;
}

/** The demo's own bookings: Glow Studio is set up, with two customers today and one tomorrow. */
function demoBook(ownerId: string, b: Business | null): DemoBook | null {
  let d = demo.get(ownerId);
  if (d) return d;
  if (!b) return null;
  const seeded = ownerId === "user_demo";
  d = {
    setup: { setUp: seeded, enabled: seeded, capacity: 2, noticeMinutes: 120, aheadDays: 92 },
    minutes: Object.fromEntries(b.services.filter((s) => s.id).map((s) => [s.id!, s.minutes ?? parseDuration(s.duration)])),
    bookings: [],
    blocks: [],
    // The owner is on the list from the start (add_owner_person() for real ones).
    people: [{ id: `per_${ownerId}`, name: DEMO_OWNER, userId: ownerId, owner: true }],
  };
  if (seeded && b.services.length >= 2) {
    const today = watParts(new Date()).day;
    const tomorrow = watParts(new Date(Date.now() + 86_400_000)).day;
    const at = (day: string, min: number) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + (min - 60) * 60_000);
    const seed = (day: string, min: number, s: ServiceItem, first: string, phone: string, source: Booking["source"]): DemoBooking => {
      const minutes = d!.minutes[s.id!] ?? DEFAULT_MINUTES;
      const start = at(day, min);
      return {
        id: `bk_${day}_${min}`, service: s.name, serviceId: s.id, minutes, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
        firstName: first, phone, source, status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false,
        createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), futureOffers: true,
      };
    };
    d.bookings.push(
      seed(today, 600, b.services[0], "Adaeze", "+2348031110001", "page"),
      seed(today, 960, b.services[1], "Tolu", "+2348031110002", "owner"),
      seed(tomorrow, 720, b.services[0], "Kemi", "+2348031110003", "page"),
    );
  }
  for (const x of d.bookings) x.personId = d.people![0].id;
  demo.set(ownerId, d);
  return d;
}

/** Adds a booking, the owner's unless someone was picked (the booking_default_person trigger). */
function demoAdd(d: DemoBook, x: DemoBooking) {
  if (!x.personId) x.personId = defaultPerson((d.people ?? []).filter((p) => !p.removed), x.service, x.startsAt, x.endsAt, d.bookings)?.id;
  d.bookings.push(x);
}

/** NEW DIRECTION: a booking's gap after it (clean-up, travel), from its service and whether it's a home visit. */
function bookingGap(b: Business, x: Pick<Booking, "serviceId" | "homeArea">): number {
  return gapAfter(b, b.services.find((s) => s.id === x.serviceId), !!x.homeArea);
}

/** Each booking's gap after it, by booking id (only the ones with a gap). */
export function bookingGaps(b: Business, list: Booking[]): Record<string, number> {
  return Object.fromEntries(list.map((x) => [x.id, bookingGap(b, x)]).filter(([, g]) => (g as number) > 0));
}

function busyWithGap(b: Business, x: Booking): [number, number] {
  return [new Date(x.startsAt).getTime(), new Date(x.endsAt).getTime() + bookingGap(b, x) * 60_000];
}

function demoRules(d: DemoBook, business: Business): BookingRules {
  const live = d.bookings.filter((x) => x.status !== "cancelled");
  return {
    capacity: d.setup.capacity,
    noticeMinutes: d.setup.noticeMinutes,
    aheadDays: d.setup.aheadDays,
    hours: business.hours ?? null,
    // Each booking holds its time plus the gap after it, so nobody is booked into the clean-up.
    busy: live.map((x) => busyWithGap(business, x).map((t) => new Date(t).toISOString()) as [string, string]),
    blocked: d.blocks.map((k) => [k.startsAt, k.endsAt]),
  };
}

/** The same checks as private.booking_problem(). */
function demoProblem(d: DemoBook, business: Business, start: Date, minutes: number, ignore: string | null, force: boolean, place?: { serviceId?: string; home?: boolean }): string | null {
  const hours = business.hours;
  if (!d.setup.enabled) return "off";
  if (force) return null;
  const now = Date.now();
  if (start.getTime() < now + d.setup.noticeMinutes * 60_000) return "too_soon";
  if (start.getTime() > now + d.setup.aheadDays * 86_400_000) return "too_far";
  const { day, minute } = watParts(start);
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  const range = openRange(hours, weekday);
  if (!range || start.getUTCSeconds() !== 0 || minute % GRID !== 0 || minute < range[0] || minute + minutes > range[1]) return "closed";
  const busy = d.bookings.filter((x) => x.status !== "cancelled" && x.id !== ignore).map((x) => busyWithGap(business, x));
  const blocked = d.blocks.map((k) => [new Date(k.startsAt).getTime(), new Date(k.endsAt).getTime()] as [number, number]);
  const after = place ? bookingGap(business, { serviceId: place.serviceId, homeArea: place.home ? "home" : undefined }) : 0;
  return isFull(start.getTime(), start.getTime() + (minutes + after) * 60_000, busy, blocked, d.setup.capacity) ? "taken" : null;
}

function strip(b: DemoBooking, owner: boolean): Booking {
  const rest: Booking & { futureOffers?: boolean } = { ...b };
  delete rest.futureOffers;
  return owner ? rest : { ...rest, phone: undefined, leadId: undefined, viewToken: undefined };
}

/* ------------------------------------------------------------ the public */

/** Free-time rules for a business page, or null when it doesn't take bookings. `ownerKey` is getBusinessBySlug's ownerId. */
export async function getBookingRules(ownerKey: string, business: Business): Promise<BookingRules | null> {
  await connection();
  if (isDbId(ownerKey)) return dbBookingRules(business.id, new Date(), 186);
  const d = demoBook(ownerKey, business);
  return d?.setup.enabled ? demoRules(d, business) : null;
}

/** Each service's length for the calendar (the demo keeps its own; real ones are on the service). */
export function serviceLengths(ownerKey: string, business: Business): Record<string, number> {
  const d = isDbId(ownerKey) ? null : demoBook(ownerKey, business);
  return Object.fromEntries(business.services.filter((s) => s.id).map((s) => [s.id!, d?.minutes[s.id!] ?? serviceMinutes(s)]));
}

/** Each service's deposit for the booking sheet and the business page (the demo takes none). */
export async function getBookingDeposits(ownerKey: string, business: Business, mode: "test" | "live" | null): Promise<{ counts: boolean; services: Record<string, number> }> {
  if (!isDbId(ownerKey)) {
    // NEW DIRECTION (demo only): the deposit picked at setup, on each service's lowest price.
    const dep = business.trades?.length ? demoBook(ownerKey, business)?.setup.deposit : undefined;
    if (!dep || dep.mode === "off") return { counts: true, services: {} };
    const services = Object.fromEntries(
      business.services.filter((s) => s.id).map((s) => [s.id!, priceBooking({ ...s, extras: undefined }, {}, 0, dep).depositNaira * 100]),
    );
    return { counts: dep.counts, services };
  }
  return dbBookingDeposits(business.id, mode);
}

/** A customer books from the business page (the route has rate-limited and checked the number). */
export async function bookTime(
  slug: string,
  input: { serviceId: string; startsAt: string; firstName: string; phone: string; futureOffers: boolean; visitorId: string; mode: "test" | "live" | null; email: string | null },
): Promise<BookResult> {
  const found = await getBusinessBySlug(slug);
  if (!found) return { kind: "not_found" };
  const { business, ownerId } = found;
  if (isDbId(ownerId)) return dbBookTime({ businessId: business.id, ...input });
  const d = demoBook(ownerId, business);
  const svc = business.services.find((s) => s.id === input.serviceId);
  if (!d || !svc) return { kind: "not_found" };
  const minutes = d.minutes[svc.id!] ?? DEFAULT_MINUTES;
  const start = new Date(input.startsAt);
  const problem = demoProblem(d, business, start, minutes, null, false, { serviceId: svc.id });
  if (problem) return { kind: problem };
  if (d.bookings.filter((x) => x.phone === input.phone && x.status === "booked" && new Date(x.startsAt).getTime() > Date.now()).length >= MAX_UPCOMING) return { kind: "too_many" };
  const b: DemoBooking = {
    id: `bk_${randomBytes(6).toString("hex")}`, service: svc.name, serviceId: svc.id, minutes, startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(), firstName: input.firstName, phone: input.phone, source: "page",
    status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false, createdAt: new Date().toISOString(),
    futureOffers: input.futureOffers,
  };
  demoAdd(d, b);
  return { kind: "booked", token: b.viewToken!, code: b.code, id: b.id };
}

/** A whole-day quote, or a service that takes the whole day. */
const demoWholeDay = (business: Business | null, x: DemoBooking) => x.wholeDay || !!business?.services.find((s) => s.id === x.serviceId)?.eventDay;

/** The customer's pass. Never the phone number. */
export async function getBookingPass(token: string): Promise<(BookingPass & { business: Business }) | null> {
  await connection();
  for (const [ownerKey, d] of demo) {
    const b = d.bookings.find((x) => x.viewToken === token);
    if (!b) continue;
    const owner = await getBusiness({ id: ownerKey });
    if (!owner) return null;
    return {
      code: b.code, service: b.service, minutes: b.minutes, wholeDay: demoWholeDay(owner, b), startsAt: b.startsAt, status: b.status, firstName: b.firstName,
      moved: b.moved, businessSlug: owner.slug, businessId: owner.id, business: owner,
      // NEW DIRECTION (demo only): the price, deposit and home visit from the new booking sheet.
      priceKobo: b.priceKobo, priceKind: b.priceKind, depositPaidKobo: b.depositPaidKobo, depositCounts: b.depositCounts, homeArea: b.homeArea, detail: b.detail,
      source: b.source, paidInFull: b.paidInFull, depositMethod: b.depositMethod, depositPaidAt: b.depositPaidAt,
      withPerson: b.askedId ? d.people?.find((p) => p.id === b.personId)?.name : undefined,
      plan: b.plan, laterPayments: b.laterPayments, settled: !!b.plan && (await getLedger({ id: ownerKey, role: "owner" })).sales.some((s) => s.bookingId === b.id),
      tikka: b.claimId && demoTikkaForBooking(b.claimId) ? { token: b.claimId, reward: demoTikkaForBooking(b.claimId)!.reward, used: demoTikkaForBooking(b.claimId)!.redeemed } : undefined,
    };
  }
  const pass = await dbBookingPass(token);
  if (!pass) return null;
  const found = await getBusinessBySlug(pass.businessSlug);
  return found ? { ...pass, business: found.business } : null;
}

/* ------------------------------------------------------------ reviews from the pass */

export interface PassReview {
  state: PassReviewState;
  shownAs: string;
  service: string;
  review?: ReviewRecord;
}

/** The pass's review box: only after they came in, once per visit, within 30 days (rule 6). */
export async function getPassReview(token: string): Promise<PassReview | null> {
  await connection();
  for (const [ownerKey, d] of demo) {
    const b = d.bookings.find((x) => x.viewToken === token);
    if (!b) continue;
    const r = demoPassReviews.get(token);
    // The demo keeps no "marked at": the visit counts from the booking's start.
    return {
      state: passReviewState({ status: b.status, visitAt: b.startsAt }, !!r, new Date()),
      shownAs: b.firstName,
      service: b.service,
      review: r && r.ownerKey === ownerKey ? { rating: r.rating, body: r.body, at: r.at, status: "visible" } : undefined,
    };
  }
  if (!/^[0-9a-f]{24}$/.test(token)) return null;
  return dbPassReview(token);
}

const PASS_REVIEW_REFUSAL: Record<string, string> = {
  not_found: "We couldn't find that booking.",
  not_visited: "You can review once you've been in.",
  reviewed: "You've already reviewed this visit.",
  closed: `Reviews close ${REVIEW_WINDOW_DAYS} days after your visit.`,
};

/** submit_booking_review(): arrived, within 30 days, once per visit. */
export async function submitPassReview(token: string, rating: unknown, body: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const v = validateReview(rating, body);
  if (!v.ok) return v;
  for (const [ownerKey, d] of demo) {
    const b = d.bookings.find((x) => x.viewToken === token);
    if (!b) continue;
    const state = passReviewState({ status: b.status, visitAt: b.startsAt }, demoPassReviews.has(token), new Date());
    if (state !== "open") return { ok: false, error: PASS_REVIEW_REFUSAL[state] };
    demoPassReviews.set(token, { ownerKey, name: b.firstName, service: b.service, rating: v.rating, body: v.body, at: new Date().toISOString() });
    return { ok: true };
  }
  if (!/^[0-9a-f]{24}$/.test(token)) return { ok: false, error: PASS_REVIEW_REFUSAL.not_found };
  const kind = await dbSubmitPassReview(token, v.rating, v.body);
  return kind === "ok" ? { ok: true } : { ok: false, error: PASS_REVIEW_REFUSAL[kind] ?? "Something went wrong. Please try again." };
}

/* ------------------------------------------------------------ the business */

async function who(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">): Promise<{ key: string; owner: boolean; business: Business } | null> {
  await connection(); // bookings read the clock
  const key = await memberBusinessId(user);
  if (!key) return null;
  const business = await getBusiness(user);
  return business ? { key, owner: user.role === "owner", business } : null;
}

/** Bookings between two instants. Owners see numbers; staff never do (rule 4). */
export async function getBookings(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, from: Date, to: Date): Promise<Booking[]> {
  const w = await who(user);
  if (!w) return [];
  if (isDbId(w.key)) return dbBookings(w.key, from, to);
  const d = demoBook(w.key, w.business);
  if (!d) return [];
  return d.bookings
    .filter((x) => new Date(x.startsAt) < to && new Date(x.endsAt) > from)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((x) => {
      const p = d.people?.find((y) => y.id === x.personId);
      return { ...strip(x, w.owner), wholeDay: demoWholeDay(w.business, x), personId: p?.id, personName: p?.name, mine: !!p?.userId && p.userId === user.id, askedId: w.owner ? x.askedId : undefined, askedName: w.owner ? d.people?.find((y) => y.id === x.askedId)?.name : undefined };
    });
}

/* ------------------------------------------------------------ staff calendars (docs/STAFF_CALENDARS.md) */

type Who = Pick<SessionUser, "id" | "role" | "businessOwnerId">;

/** The people who do the work, in the order they were added. Owners only; staff get none. */
export async function getBookingPeople(user: Who): Promise<CalendarPerson[]> {
  const r = await demoFor(user, true);
  if ("err" in r) return [];
  if (!r.d) return dbBookingPeople(r.w.key).catch(() => []);
  return (r.d.people ?? []).filter((p) => !p.removed).map(({ id, name, userId, owner, services, off }) => ({ id, name, userId, owner, services, off: ahead(off) }));
}

/** The reader's own name on that list, or null: staff on it see their own day on Redeem. */
export async function getMyBookingPerson(user: Who): Promise<string | null> {
  const r = await demoFor(user, false);
  if ("err" in r) return null;
  if (!r.d) return dbMyBookingPerson(r.w.key);
  return r.d.people?.find((p) => !p.removed && p.userId === user.id)?.name ?? null;
}

const ahead = (off?: TimeOff[]) => (off ?? []).filter((o) => Date.parse(o.endsAt) > Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));

/** The reader's own days off (staff on the list). */
export async function getMyTimeOff(user: Who): Promise<TimeOff[]> {
  const r = await demoFor(user, false);
  if ("err" in r) return [];
  if (!r.d) return dbMyTimeOff(r.w.key);
  return ahead(r.d.people?.find((p) => !p.removed && p.userId === user.id)?.off);
}

/** Someone can't work then: themself (personId null), or anyone on the list when the owner says. */
export async function addTimeOff(user: Who, personId: string | null, startsAt: string, endsAt: string): Promise<{ kind: string; id?: string; bookings?: number }> {
  const r = await demoFor(user, false);
  if ("err" in r || (personId && user.role !== "owner")) return { kind: "no_access" };
  if (!r.d) return dbAddTimeOff(r.w.key, personId, startsAt, endsAt);
  const p = r.d.people?.find((x) => !x.removed && (personId ? x.id === personId : x.userId === user.id));
  if (!p) return { kind: "not_found" };
  if (p.off?.some((o) => o.startsAt <= startsAt && o.endsAt >= endsAt)) return { kind: "already" };
  const id = `off_${randomBytes(5).toString("hex")}`;
  p.off = [...(p.off ?? []), { id, startsAt, endsAt }];
  return { kind: "saved", id, bookings: r.d.bookings.filter((b) => b.personId === p.id && b.status === "booked" && b.startsAt < endsAt && b.endsAt > startsAt).length };
}

export async function removeTimeOff(user: Who, id: string): Promise<boolean> {
  const r = await demoFor(user, false);
  if ("err" in r) return false;
  if (!r.d) return isDbId(id) && dbRemoveTimeOff(r.w.key, id);
  const p = r.d.people?.find((x) => x.off?.some((o) => o.id === id) && (user.role === "owner" || x.userId === user.id));
  if (!p) return false;
  p.off = p.off!.filter((o) => o.id !== id);
  return true;
}

export async function saveBookingPerson(user: Who, id: string | null, name: string, userId: string | null): Promise<PersonResult> {
  const r = await demoFor(user, true);
  if ("err" in r) return { kind: "no_access" };
  if (!r.d) return dbSaveBookingPerson(r.w.key, id, name, userId);
  const people = (r.d.people ??= []);
  const on = people.filter((p) => !p.removed && p.id !== id);
  if (on.some((p) => p.name.toLowerCase() === name.toLowerCase())) return { kind: "name_taken" };
  if (userId && on.some((p) => p.userId === userId)) return { kind: "sign_in_taken" };
  if (id) {
    const p = people.find((x) => x.id === id && !x.removed);
    if (!p) return { kind: "not_found" };
    Object.assign(p, { name, userId: p.owner ? p.userId : (userId ?? undefined) });
    return { kind: "saved", id };
  }
  if (on.length >= 30) return { kind: "too_many" };
  const made = { id: `per_${randomBytes(5).toString("hex")}`, name, userId: userId ?? undefined, owner: userId === user.id || undefined };
  if (made.owner) people.unshift(made);
  else people.push(made);
  return { kind: "saved", id: made.id };
}

export async function removeBookingPerson(user: Who, id: string): Promise<PersonResult> {
  const r = await demoFor(user, true);
  if ("err" in r) return { kind: "no_access" };
  if (!r.d) return dbRemoveBookingPerson(r.w.key, id);
  const p = r.d.people?.find((x) => x.id === id && !x.removed);
  if (!p) return { kind: "not_found" };
  const left = r.d.people!.filter((x) => !x.removed && x.id !== id);
  if (p.owner && !left.length) return { kind: "only_you" };
  Object.assign(p, { removed: true, userId: undefined });
  if (!left.length) {
    left.push({ id: `per_${randomBytes(5).toString("hex")}`, name: DEMO_OWNER, userId: user.id, owner: true });
    r.d.people!.unshift(left[0]);
  }
  const ahead = r.d.bookings.filter((b) => b.personId === id && b.status === "booked" && Date.parse(b.endsAt) > Date.now());
  for (const b of ahead) b.personId = defaultPerson(left, b.service, b.startsAt, b.endsAt, r.d.bookings, b.id)?.id;
  const given = ahead.filter((b) => b.personId).length;
  return { kind: "removed", cleared: ahead.length - given, given };
}

/** Who's doing a booking (null: nobody). 'busy' with what they already have then, unless `force`. */
export async function setBookingPerson(user: Who, bookingId: string, personId: string | null, force: boolean): Promise<PersonResult> {
  const r = await demoFor(user, true);
  if ("err" in r) return { kind: "no_access" };
  if (!r.d) return dbSetBookingPerson(r.w.key, bookingId, personId, force);
  const b = r.d.bookings.find((x) => x.id === bookingId);
  if (!b || b.status === "held") return { kind: "not_found" };
  if (b.status === "cancelled") return { kind: "cancelled" };
  if (personId) {
    const p = r.d.people?.find((x) => x.id === personId && !x.removed);
    if (!p) return { kind: "no_person" };
    if (!force && offThen(p, b.startsAt, b.endsAt)) return { kind: "off" };
    const c = force ? null : clashOf(personId, b.startsAt, b.endsAt, r.d.bookings, b.id);
    if (c) return { kind: "busy", clash: { firstName: c.firstName, service: c.service, startsAt: c.startsAt } };
  }
  const was = b.personId;
  b.personId = personId ?? undefined;
  if (was !== b.personId) b.askedTold = false;
  return { kind: "saved", was };
}

/* ------------------------------------------ customers choose who they want (docs/STAFF_CALENDARS.md) */

/** The owner's switch and how many customers at once; null when bookings aren't set up. */
export async function getChooseState(user: Who): Promise<{ on: boolean; capacity: number } | null> {
  const r = await demoFor(user, true);
  if ("err" in r) return null;
  if (!r.d) return dbChooseState(r.w.key);
  return r.d.setup.setUp ? { on: !!r.d.choosePerson, capacity: r.d.setup.capacity } : null;
}

export async function setChoose(user: Who, on: boolean): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return "no_access";
  if (!r.d) return dbSetChoose(r.w.key, on);
  r.d.choosePerson = on;
  return "saved";
}

/** What someone does: lowercase service names, or null for everything. */
export async function setPersonServices(user: Who, personId: string, services: string[] | null): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return "no_access";
  if (!r.d) return dbSetPersonServices(r.w.key, personId, services);
  const p = r.d.people?.find((x) => x.id === personId && !x.removed);
  if (!p) return "not_found";
  p.services = services ?? undefined;
  return "saved";
}

/** The owner told the customer someone else is doing it. */
export async function personChangeTold(user: Who, bookingId: string): Promise<boolean> {
  const r = await demoFor(user, true);
  if ("err" in r) return false;
  if (!r.d) return dbPersonChangeTold(r.w.key, bookingId);
  const b = r.d.bookings.find((x) => x.id === bookingId && x.askedId);
  if (b) b.askedTold = true;
  return !!b;
}

/** Who a customer can choose on the booking sheet, or null when the owner hasn't turned it on. */
export async function getChoosers(ownerKey: string, business: Business): Promise<Chooser[] | null> {
  if (isDbId(ownerKey)) return dbChoosers(business.id).catch(() => null);
  const d = demoBook(ownerKey, business);
  if (!d?.choosePerson || !d.setup.enabled) return null;
  return (d.people ?? []).filter((p) => !p.removed).map((p) => ({ id: p.id, name: p.name, owner: p.owner, services: p.services, busy: demoPersonBusy(d, business, p.id) }));
}

function demoPersonBusy(d: DemoBook, b: Business, personId: string, ignore?: string): [string, string][] {
  const mine = d.bookings.filter((x) => x.personId === personId && x.status !== "cancelled" && x.id !== ignore).map((x) => busyWithGap(b, x).map((t) => new Date(t).toISOString()) as [string, string]);
  return [...mine, ...(d.people?.find((p) => p.id === personId)?.off ?? []).map((o) => [o.startsAt, o.endsAt] as [string, string])];
}

const demoPersonTaken = (d: DemoBook, b: Business, personId: string, from: number, to: number, ignore?: string) =>
  demoPersonBusy(d, b, personId, ignore).some(([x, y]) => Date.parse(x) < to && Date.parse(y) > from);

/** The settings, blocked times and each service's length. */
export async function getBookingSetup(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">): Promise<(BookingSetup & { minutes: Record<string, number | null> }) | null> {
  const w = await who(user);
  if (!w) return null;
  if (isDbId(w.key)) {
    // Before the bookings migration is live, Home and Redeem simply show no bookings.
    const s = await dbBookingSetup(w.key).catch(() => null);
    if (!s) return null;
    return { ...s, minutes: Object.fromEntries(w.business.services.filter((x) => x.id).map((x) => [x.id!, x.minutes ?? null])) };
  }
  const d = demoBook(w.key, w.business);
  if (!d) return null;
  return { ...d.setup, blocks: d.blocks.filter((k) => new Date(k.endsAt).getTime() > Date.now() - 86_400_000), minutes: d.minutes };
}

export async function saveBookingSettings(
  user: Pick<SessionUser, "id" | "role" | "businessOwnerId">,
  s: { enabled: boolean; capacity: number; noticeMinutes: number; aheadDays: number; minutes: Record<string, number | null> },
): Promise<void> {
  if (user.role !== "owner") throw new Error("Only the owner sets up bookings.");
  const w = await who(user);
  if (!w) throw new Error("Set up your card first.");
  if (isDbId(w.key)) return dbSaveBookingSettings(w.key, s);
  const d = demoBook(w.key, w.business)!;
  d.setup = { ...d.setup, setUp: true, enabled: s.enabled, capacity: s.capacity, noticeMinutes: s.noticeMinutes, aheadDays: s.aheadDays };
  d.minutes = { ...d.minutes, ...s.minutes };
}

/**
 * NEW DIRECTION, stage 3 (demo only): a booking from the new sheet. The server prices it from the
 * service (never from the browser), takes the deposit as paid (the demo has no Paystack) and keeps
 * the option, extras and home visit for the owner's Today. Event days take the whole date.
 */
export async function bookTimeV2(
  slug: string,
  input: { serviceId: string; startsAt: string; choice: BookingChoice; firstName: string; phone: string; address?: string; area?: string; answers?: string; tikka?: string; covered?: boolean; personId?: string; offer?: Pick<FlowOffer, "naira" | "option"> },
): Promise<BookResult> {
  const found = await getBusinessBySlug(slug);
  if (!found || isDbId(found.ownerId) || !found.business.trades?.length) return { kind: "not_found" };
  const { business, ownerId } = found;
  const d = demoBook(ownerId, business);
  const svc = business.services.find((s) => s.id === input.serviceId);
  if (!d || !svc) return { kind: "not_found" };
  const start = new Date(input.startsAt);
  // "Book a time to use it" from a Tikka's card: this business's unused Tikka, before its use-by, one
  // upcoming booking per Tikka. Name and number come from the claim, never the browser; no deposit.
  const tikka = input.tikka ? demoTikkaForBooking(input.tikka) : null;
  if (input.tikka) {
    if (!tikka || tikka.ownerId !== ownerId) return { kind: "not_found" };
    if (tikka.redeemed) return { kind: "used" };
    const have = d.bookings.find((x) => x.claimId === input.tikka && x.status === "booked" && new Date(x.endsAt).getTime() > Date.now());
    if (have) return { kind: "already", token: have.viewToken!, code: have.code, id: have.id };
    if (start.getTime() >= new Date(tikka.expiresAt).getTime()) return { kind: "after_use_by" };
  }
  const who = tikka ? { firstName: tikka.firstName, phone: tikka.phone ?? "" } : { firstName: input.firstName, phone: input.phone };
  const home = business.workPlace === "home" || (business.workPlace === "both" && !!input.choice.home);
  const zone = home ? (input.choice.zone ?? "city") : undefined;
  const travel = home ? zoneFee(business, zone!) : 0;
  if (travel === null) return { kind: "not_found" };
  const price = priceBooking(input.offer ? atOfferPrice(svc, input.offer) : svc, { ...input.choice, home, zone }, travel, tikka || input.covered ? undefined : d.setup.deposit);
  // Missed bookings here before (no-show protection): the whole price now, counted towards the bill.
  const full = !tikka && !input.covered && price.totalNaira >= 1000 && demoPaysInFullFor(d, who.phone);
  if (full) Object.assign(price, { depositNaira: price.totalNaira, restNaira: 0 });
  let end: Date;
  if (svc.eventDay) {
    const { day, minute } = watParts(start);
    if (minute < 4 * 60 || minute > 12 * 60) return { kind: "closed" };
    if (start.getTime() < Date.now() + d.setup.noticeMinutes * 60_000) return { kind: "too_soon" };
    // Weddings are booked up to a year ahead (EVENT_AHEAD_DAYS), whatever "how far ahead" says.
    if (start.getTime() > Date.now() + Math.max(d.setup.aheadDays, EVENT_AHEAD_DAYS) * 86_400_000) return { kind: "too_far" };
    const dayStart = watInstant(day, 0);
    const dayEnd = dayStart + 86_400_000;
    if (d.bookings.some((x) => x.status !== "cancelled" && new Date(x.startsAt).getTime() < dayEnd && new Date(x.endsAt).getTime() > dayStart)) return { kind: "taken" };
    end = new Date(dayEnd);
  } else {
    const problem = demoProblem(d, business, start, price.minutes, null, false, { serviceId: svc.id, home });
    if (problem) return { kind: problem };
    end = new Date(start.getTime() + price.minutes * 60_000);
  }
  if (input.personId) {
    const p = d.people?.find((x) => x.id === input.personId && !x.removed);
    if (!d.choosePerson || !p || svc.eventDay || !doesService(p, svc.name)) return { kind: "no_person" };
    if (demoPersonTaken(d, business, p.id, start.getTime(), end.getTime() + gapAfter(business, svc, home) * 60_000)) return { kind: "person_busy" };
  }
  if (!tikka && d.bookings.filter((x) => x.phone === who.phone && x.status === "booked" && new Date(x.startsAt).getTime() > Date.now()).length >= MAX_UPCOMING) return { kind: "too_many" };
  const b: DemoBooking = {
    id: `bk_${randomBytes(6).toString("hex")}`, service: svc.name, serviceId: svc.id, minutes: Math.round((end.getTime() - start.getTime()) / 60_000),
    startsAt: start.toISOString(), endsAt: end.toISOString(), firstName: who.firstName, phone: who.phone || undefined, source: tikka ? "tikka" : "page",
    status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false, createdAt: new Date().toISOString(), futureOffers: false,
    claimId: tikka ? input.tikka : undefined,
    priceKobo: price.totalNaira * 100, priceKind: "fixed", depositPaidKobo: price.depositNaira ? price.depositNaira * 100 : undefined, depositCounts: full || (d.setup.deposit?.counts ?? true),
    homeArea: home ? [input.address?.trim(), input.area?.trim()].filter(Boolean).join(", ").slice(0, 120) || business.city : undefined,
    personId: input.personId, askedId: input.personId,
    detail: [[price.detail, input.offer && "agreed price"].filter(Boolean).join(", "), input.answers?.trim()].filter(Boolean).join(" · ").slice(0, 200) || undefined,
  };
  demoAdd(d, b);
  return { kind: "booked", token: b.viewToken!, code: b.code, id: b.id };
}

/* ------------------------------------------------------------ quotes (lib/quotes-data.ts), demo only */

export interface DemoQuoteForBooking {
  id: string;
  firstName: string;
  phone: string;
  title: string;
  startsAt: string;
  wholeDay: boolean;
  minutes: number;
  place?: string;
  totalKobo: number;
  depositKobo: number;
  parts: QuotePart[];
  detail: string;
}

function demoQuoteSpan(q: Pick<DemoQuoteForBooking, "startsAt" | "wholeDay" | "minutes">): [number, number] {
  if (!q.wholeDay) {
    const s = new Date(q.startsAt).getTime();
    return [s, s + q.minutes * 60_000];
  }
  const from = watInstant(watParts(q.startsAt).day, 0);
  return [from, from + 86_400_000];
}

/** The quote's booking, if it has one that isn't cancelled. */
export function demoQuoteBooking(ownerId: string, quoteId: string): { id: string; token: string } | null {
  const b = demo.get(ownerId)?.bookings.find((x) => x.quoteId === quoteId && x.status !== "cancelled");
  return b ? { id: b.id, token: b.viewToken! } : null;
}

/** Another bride's whole day, or a booking at a set time when the owner takes one at a time. */
export function demoQuoteTaken(ownerId: string, business: Business, q: Pick<DemoQuoteForBooking, "id" | "startsAt" | "wholeDay" | "minutes">): boolean {
  const d = demoBook(ownerId, business);
  if (!d) return false;
  const [from, to] = demoQuoteSpan(q);
  const live = d.bookings.filter((x) => x.status !== "cancelled" && x.quoteId !== q.id && new Date(x.startsAt).getTime() < to && new Date(x.endsAt).getTime() > from);
  const eventDay = (x: DemoBooking) => demoWholeDay(business, x);
  if (q.wholeDay) return live.some(eventDay);
  return live.some(eventDay) || live.length >= Math.max(1, d.setup.capacity);
}

/** Books a quote in the demo store: the deposit is pretend-paid online (or recorded by hand by the owner). */
export function demoBookQuote(ownerId: string, business: Business, q: DemoQuoteForBooking, paid: { kobo: number; method?: "cash" | "transfer" | "card"; at?: string }): { id: string; token: string } | null {
  const d = demoBook(ownerId, business);
  if (!d) return null;
  const [from] = demoQuoteSpan(q);
  const start = new Date(q.startsAt);
  const end = q.wholeDay ? new Date(Math.min(start.getTime() + 3 * 3_600_000, from + 86_400_000)) : new Date(start.getTime() + q.minutes * 60_000);
  const b: DemoBooking = {
    id: `bk_${randomBytes(6).toString("hex")}`, service: q.title, minutes: Math.max(15, Math.round((end.getTime() - start.getTime()) / 60_000)),
    startsAt: start.toISOString(), endsAt: end.toISOString(), firstName: q.firstName, phone: q.phone, source: "owner",
    status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false, createdAt: new Date().toISOString(), futureOffers: false,
    priceKobo: q.totalKobo, priceKind: "fixed", depositPaidKobo: paid.kobo > 0 ? paid.kobo : undefined, depositCounts: true,
    depositMethod: paid.kobo > 0 ? paid.method : undefined, depositPaidAt: paid.kobo > 0 ? (paid.at ?? new Date().toISOString()) : undefined,
    plan: q.parts.length ? { hold: q.depositKobo, parts: q.parts } : undefined,
    homeArea: q.place, detail: q.detail.slice(0, 200) || undefined, quoteId: q.id, wholeDay: q.wholeDay,
  };
  demoAdd(d, b);
  return { id: b.id, token: b.viewToken! };
}

/* ------------------------------------------------------------ no-show protection (lib/no-show.ts) */

function demoPaysInFullFor(d: DemoBook, phone: string | undefined): boolean {
  if (!phone) return false;
  return paysInFull(d.noShow, countNoShows(d.bookings, phone, new Date(), d.forgiven?.[phone]));
}

/** The booking sheet, for a demo business: does this number pay in full? (Real ones: price_booking().) */
export async function demoPaysInFull(slug: string, phone: string): Promise<boolean> {
  const found = await getBusinessBySlug(slug);
  if (!found || isDbId(found.ownerId)) return false;
  const d = demoBook(found.ownerId, found.business);
  return !!d && demoPaysInFullFor(d, phone);
}

/** Booking settings: the rule. Owners only. */
export async function getNoShowRule(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">): Promise<NoShowRule> {
  if (user.role !== "owner") return DEFAULT_NO_SHOW_RULE;
  const w = await who(user);
  if (!w) return DEFAULT_NO_SHOW_RULE;
  if (isDbId(w.key)) return dbNoShowRule(w.key);
  return demoBook(w.key, w.business)?.noShow ?? DEFAULT_NO_SHOW_RULE;
}

export async function saveNoShowRule(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, rule: NoShowRule): Promise<string> {
  if (user.role !== "owner") throw new Error("Only the owner changes no-show protection.");
  const w = await who(user);
  if (!w) throw new Error("Set up your page first.");
  if (isDbId(w.key)) return dbSetNoShowRule(w.key, rule);
  const d = demoBook(w.key, w.business);
  if (!d) return "not_set_up";
  d.noShow = rule;
  return "saved";
}

export type { NoShowStatus };

/** One customer's missed bookings, for their page. Owners only (rule 4). */
export async function getNoShowStatus(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, phone: string): Promise<NoShowStatus | null> {
  if (user.role !== "owner") return null;
  const w = await who(user);
  if (!w) return null;
  if (isDbId(w.key)) return dbNoShowStatus(w.key, phone);
  const d = demoBook(w.key, w.business);
  if (!d) return null;
  const rule = d.noShow ?? DEFAULT_NO_SHOW_RULE;
  const count = countNoShows(d.bookings, phone, new Date(), d.forgiven?.[phone]);
  return { count, rule, paysInFull: paysInFull(rule, count), forgivenAt: d.forgiven?.[phone] };
}

/** "Forgive missed bookings": the ones so far stop counting; the history stays. Owners only. */
export async function forgiveNoShows(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, phone: string): Promise<string> {
  if (user.role !== "owner") throw new Error("Only the owner forgives missed bookings.");
  const w = await who(user);
  if (!w) throw new Error("Set up your page first.");
  if (isDbId(w.key)) return dbForgiveNoShows(w.key, phone);
  const d = demoBook(w.key, w.business);
  if (!d) return "not_set_up";
  d.forgiven = { ...d.forgiven, [phone]: new Date().toISOString() };
  return "saved";
}

/* ------------------------------------------------------------ the waitlist (demo store, else the database) */

export interface WaitlistEntry {
  id: string;
  /** The WAT day they wanted, "2026-11-28". */
  day: string;
  serviceId?: string;
  service: string;
  name: string;
  /** Owners only (rule 4). */
  phone: string;
  createdAt: string;
}
const waitlists: Map<string, WaitlistEntry[]> = ((globalThis as { __tikkaWaitlists?: Map<string, WaitlistEntry[]> }).__tikkaWaitlists ??= new Map());

/** A customer asks to hear if a full day opens up. One entry per number per day. */
export async function joinWaitlist(slug: string, input: { serviceId: string; day: string; name: string; phone: string; visitorId?: string }): Promise<{ ok: true } | { ok: false; reason: string }> {
  const found = await getBusinessBySlug(slug);
  if (!found) return { ok: false, reason: "not_found" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day) || input.day < watParts(new Date()).day) return { ok: false, reason: "closed" };
  // A real business (docs/DB_MOVE.md step 3): join_waitlist() checks the rest.
  if (isDbId(found.ownerId)) return dbJoinWaitlist({ businessId: found.business.id, serviceId: input.serviceId, day: input.day, firstName: input.name, phone: input.phone, visitorId: input.visitorId ?? "" });
  if (!found.business.trades?.length) return { ok: false, reason: "not_found" };
  const svc = found.business.services.find((s) => s.id === input.serviceId);
  const list = waitlists.get(found.ownerId) ?? [];
  if (!list.some((w) => w.day === input.day && w.phone === input.phone)) {
    if (list.length >= 500) return { ok: false, reason: "slow_down" };
    list.push({ id: randomBytes(6).toString("hex"), day: input.day, serviceId: svc?.id, service: svc?.name ?? "A booking", name: input.name, phone: input.phone, createdAt: new Date().toISOString() });
  }
  waitlists.set(found.ownerId, list);
  return { ok: true };
}

/** The owner's waitlist from today on, soonest day first. */
export async function getWaitlist(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">): Promise<WaitlistEntry[]> {
  if (user.role !== "owner") return [];
  if (isDbId(user.id)) {
    const key = await memberBusinessId(user);
    return key && isDbId(key) ? dbGetWaitlist(key) : [];
  }
  const today = watParts(new Date()).day;
  return (waitlists.get(user.id) ?? []).filter((w) => w.day >= today).sort((a, b) => a.day.localeCompare(b.day) || a.createdAt.localeCompare(b.createdAt));
}

export async function removeWaitlist(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string): Promise<void> {
  if (user.role !== "owner") return;
  if (isDbId(user.id)) {
    const key = await memberBusinessId(user);
    if (key && isDbId(key) && isDbId(id)) await dbRemoveWaitlist(key, id);
    return;
  }
  waitlists.set(user.id, (waitlists.get(user.id) ?? []).filter((w) => w.id !== id));
}

/** NEW DIRECTION (demo only): the deposit rule the new booking sheet prices with. */
export function demoDepositRule(ownerKey: string, business: Business): BookingSetup["deposit"] | undefined {
  if (isDbId(ownerKey)) return undefined;
  return demoBook(ownerKey, business)?.setup.deposit;
}

/** The customer moves or cancels from their pass, within the booking rules (demo store, else the database). */
export async function changeFromPass(token: string, change: { kind: "cancel" } | { kind: "move"; startsAt: string }): Promise<{ ok: true } | { ok: false; reason: string }> {
  for (const [ownerKey, d] of demo) {
    const b = d.bookings.find((x) => x.viewToken === token);
    if (!b) continue;
    if (b.status !== "booked") return { ok: false, reason: "not_booked" };
    // Arranged with the owner in a chat: moved or cancelled by messaging them (change_from_pass() too).
    if (b.source === "owner") return { ok: false, reason: "ask_business" };
    if (change.kind === "cancel") {
      b.status = "cancelled";
      return { ok: true };
    }
    // Moving needs 24 hours' notice, as the rules filled in at setup say.
    const owner = await getBusiness({ id: ownerKey });
    if (!owner) return { ok: false, reason: "not_found" };
    const svc = owner.services.find((s) => s.id === b.serviceId);
    if (new Date(b.startsAt).getTime() - Date.now() < 86_400_000) return { ok: false, reason: "too_late" };
    const start = new Date(change.startsAt);
    if (svc?.eventDay) {
      const day = watParts(start).day;
      const dayStart = watInstant(day, 0);
      if (d.bookings.some((x) => x.id !== b.id && x.status !== "cancelled" && new Date(x.startsAt).getTime() < dayStart + 86_400_000 && new Date(x.endsAt).getTime() > dayStart)) return { ok: false, reason: "taken" };
      b.startsAt = start.toISOString();
      b.endsAt = new Date(dayStart + 86_400_000).toISOString();
    } else {
      const problem = demoProblem(d, owner, start, b.minutes, b.id, false, { serviceId: b.serviceId, home: !!b.homeArea });
      if (problem) return { ok: false, reason: problem };
      if (b.askedId && b.askedId === b.personId && demoPersonTaken(d, owner, b.askedId, start.getTime(), start.getTime() + (b.minutes + bookingGap(owner, b)) * 60_000, b.id)) return { ok: false, reason: "person_busy" };
      b.startsAt = start.toISOString();
      b.endsAt = new Date(start.getTime() + b.minutes * 60_000).toISOString();
    }
    b.moved = true;
    return { ok: true };
  }
  // A real booking (docs/DB_MOVE.md step 2): change_from_pass() checks the notice and the free time.
  return dbChangeFromPass(token, change);
}

/** A demo booking by its pass link, and whose it is. */
export function demoBookingByToken(token: string): { ownerId: string; booking: Booking } | null {
  for (const [ownerId, d] of demo) {
    const booking = d.bookings.find((x) => x.viewToken === token);
    if (booking) return { ownerId, booking };
  }
  return null;
}

/** Who a pass belongs to, for the birthday box on it. Server only: the number never leaves the server. */
export async function passPhone(token: string): Promise<{ businessId: string; ownerId: string; phone: string; name: string } | null> {
  for (const [ownerKey, d] of demo) {
    const b = d.bookings.find((x) => x.viewToken === token);
    if (!b) continue;
    const owner = await getBusiness({ id: ownerKey });
    const phone = phoneKey(b.phone);
    return owner && phone ? { businessId: owner.id, ownerId: ownerKey, phone, name: b.firstName } : null;
  }
  const { data, error } = await adminClient().from("bookings").select("business_id, phone, first_name").eq("view_token", token).maybeSingle();
  return error || !data?.phone ? null : { businessId: data.business_id, ownerId: data.business_id, phone: data.phone, name: data.first_name };
}

/** The pass's booking, for moving it (its business and service): the demo store, else the database. */
export async function passBooking(token: string): Promise<{ slug: string; serviceId?: string; minutes: number; gap: number; eventDay: boolean; startsAt: string; personId?: string } | null> {
  for (const [ownerKey, d] of demo) {
    const b = d.bookings.find((x) => x.viewToken === token);
    if (!b) continue;
    const owner = await getBusiness({ id: ownerKey });
    if (!owner?.trades?.length) return null;
    const svc = owner.services.find((s) => s.id === b.serviceId);
    return { slug: owner.slug, serviceId: b.serviceId, minutes: b.minutes, gap: bookingGap(owner, b), eventDay: !!svc?.eventDay, startsAt: b.startsAt, personId: b.askedId && b.askedId === b.personId ? b.askedId : undefined };
  }
  return dbPassBooking(token);
}

/**
 * NEW DIRECTION (demo only): a sample day so Today has something to show before real customers
 * book: four customers today (one a home visit, one without a deposit) and three tomorrow.
 */
export async function seedDemoDay(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, now: Date): Promise<number> {
  if (user.role !== "owner") return 0;
  const w = await who(user);
  if (!w || isDbId(w.key)) return 0;
  const d = demoBook(w.key, w.business)!;
  const services = w.business.services.filter((s) => s.id && !s.eventDay);
  if (!services.length) return 0;
  const today = watParts(now).day;
  const tomorrow = watParts(new Date(now.getTime() + 86_400_000)).day;
  const dep = d.setup.deposit;
  // day, first name, minute of day (WAT), phone, home visit, deposit paid
  const people: [string, string, number, string, boolean, boolean][] = [
    [today, "Ada", 600, "+2348031110011", false, true],
    [today, "Funmi", 750, "+2348031110012", true, true],
    [today, "Kemi", 900, "+2348031110013", false, false],
    [today, "Tolu", 1020, "+2348031110014", false, true],
    [tomorrow, "Ngozi", 570, "+2348031110015", false, true],
    [tomorrow, "Bimpe", 720, "+2348031110016", false, true],
    [tomorrow, "Chioma", 900, "+2348031110017", false, true],
  ];
  let added = 0;
  people.forEach(([day, first, min, phone, home, paid], i) => {
    const s = services[i % services.length];
    const opt = s.options?.[s.options.length - 1];
    const minutes = opt?.minutes ?? s.minutes ?? DEFAULT_MINUTES;
    const priceNaira = (opt?.price ?? s.price ?? 0) + (home ? w.business.travelFee ?? 0 : 0);
    const depositNaira = paid && dep && dep.mode !== "off" ? depositOn(priceNaira, dep.mode === "fixed" ? { mode: "fixed", amount: (dep.fixedKobo ?? 0) / 100 } : { mode: "percent", percent: dep.percent ?? 30 }) : 0;
    const start = new Date(watInstant(day, min));
    const id = `bk_sample_${day}_${min}`;
    if (d.bookings.some((x) => x.id === id)) return;
    demoAdd(d, {
      id, service: s.name, serviceId: s.id, minutes, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
      firstName: first, phone, source: "page", status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false,
      createdAt: new Date(now.getTime() - (2 + i) * 86_400_000).toISOString(), futureOffers: true,
      priceKobo: priceNaira * 100, priceKind: "fixed", depositPaidKobo: depositNaira ? depositNaira * 100 : undefined, depositCounts: dep?.counts ?? true,
      homeArea: home ? (w.business.area || w.business.city) : undefined, detail: opt?.label,
    });
    added++;
  });
  return added;
}

/** NEW DIRECTION (demo only): the deposit picked at setup. Real accounts set deposits on Get paid. */
export async function saveDemoDeposit(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, deposit: BookingSetup["deposit"]): Promise<void> {
  if (user.role !== "owner") throw new Error("Only the owner sets deposits.");
  const w = await who(user);
  if (!w || isDbId(w.key)) throw new Error("Demo businesses only.");
  const d = demoBook(w.key, w.business)!;
  d.setup = { ...d.setup, deposit };
}

async function demoFor(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, ownerOnly: boolean) {
  if (ownerOnly && user.role !== "owner") return { err: { kind: "no_access" } as Act };
  const w = await who(user);
  if (!w) return { err: { kind: "no_access" } as Act };
  return { w, d: isDbId(w.key) ? null : demoBook(w.key, w.business) };
}

export async function addBooking(
  user: Pick<SessionUser, "id" | "role" | "businessOwnerId">,
  b: { serviceId: string | null; startsAt: string; firstName: string; phone: string | null; force: boolean; claimId?: string; choice?: BookingChoice; other?: { name: string; priceKobo: number } },
): Promise<Act> {
  const r = await demoFor(user, true);
  if ("err" in r) return r.err!;
  const { w, d } = r;
  if (!d) return (await dbAddBooking(w.key, b)) as Act;
  const start = new Date(b.startsAt);
  // A walk-in ("They're here now"): a forced start within the hour around now always goes in (add_booking() does the same).
  const walkIn = b.force && Math.abs(start.getTime() - Date.now()) <= 60 * 60_000;
  if (!b.serviceId) {
    // "Something else": its own name and price, an hour long.
    const name = (b.other?.name ?? "").trim().slice(0, 60);
    const kobo = Math.round(Number(b.other?.priceKobo));
    if (name.length < 2 || !Number.isFinite(kobo) || kobo < 0 || kobo > 1_000_000_000) return { kind: "bad_item" };
    const problem = walkIn ? null : demoProblem(d, w.business, start, DEFAULT_MINUTES, null, b.force, {});
    if (problem) return { kind: problem };
    demoAdd(d, {
      id: `bk_${randomBytes(6).toString("hex")}`, service: name, minutes: DEFAULT_MINUTES, startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + DEFAULT_MINUTES * 60_000).toISOString(), firstName: b.firstName, phone: b.phone ?? undefined,
      source: "owner", status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false,
      createdAt: new Date().toISOString(), futureOffers: false, priceKobo: kobo, priceKind: "fixed",
    });
    const made = d.bookings[d.bookings.length - 1];
    return { kind: "booked", id: made.id, token: made.viewToken };
  }
  const svc = w.business.services.find((s) => s.id === b.serviceId);
  if (!svc) return { kind: "not_found" };
  // Options, per hour, per item, per person: priced like a customer booking (add_booking() does the same).
  const priced = svc.priceKind !== "ask" && (svc.options?.length || svc.unit) ? priceBooking(svc, b.choice ?? {}, 0, undefined) : null;
  const minutes = priced ? priced.minutes : (d.minutes[svc.id!] ?? DEFAULT_MINUTES);
  const problem = walkIn ? null : demoProblem(d, w.business, start, minutes, null, b.force, { serviceId: svc.id });
  if (problem) return { kind: problem };
  demoAdd(d, {
    id: `bk_${randomBytes(6).toString("hex")}`, service: svc.name, serviceId: svc.id, minutes, startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(), firstName: b.firstName, phone: b.phone ?? undefined,
    source: "owner", status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false,
    createdAt: new Date().toISOString(), futureOffers: false, claimId: b.claimId,
    // The service's price, like a customer booking, so Today knows what's left after a deposit.
    priceKobo: priced ? priced.totalNaira * 100 : svc.price != null ? svc.price * 100 : undefined, priceKind: priced ? "fixed" : (svc.priceKind ?? "fixed"),
    detail: priced?.detail,
  });
  const made = d.bookings[d.bookings.length - 1];
  return { kind: "booked", id: made.id, token: made.viewToken };
}

/**
 * A deposit the owner took themself (cash, transfer, card) on a booking; 0 clears it. Owners only.
 * Never on one paid online, cancelled, or already marked paid (record_booking_deposit()).
 */
export async function recordBookingDeposit(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, kobo: number, method: "cash" | "transfer" | "card", paidAt?: string): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  const { w, d } = r;
  if (!d) return dbRecordBookingDeposit(w.key, id, kobo, method, paidAt);
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return "not_found";
  if (b.status === "cancelled") return "cancelled";
  if (b.depositPaidKobo && !b.depositMethod) return "paid_online";
  if (b.depositMethod === "pay_link") return "paid_online";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  if (b.laterPayments?.length) return "has_parts";
  if (!kobo) {
    b.depositPaidKobo = b.depositPaidAt = b.depositMethod = undefined;
    return "cleared";
  }
  if (kobo < 0 || kobo > 1_000_000_000) return "bad_amount";
  Object.assign(b, { depositPaidKobo: kobo, depositPaidAt: paidAt ?? new Date().toISOString(), depositMethod: method, depositCounts: true });
  // A deposit bigger than the price raises the price (the database's booking_deposit_raises_price).
  if (b.priceKobo != null && kobo > b.priceKobo) b.priceKobo = kobo;
  return "saved";
}

/** "Add a payment" on a booking paid in parts: one the owner took themself (add_booking_payment()). */
export async function addBookingPayment(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, kobo: number, method: "cash" | "transfer" | "card", paidAt?: string): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  if (!r.d) return dbAddBookingPayment(r.w.key, id, kobo, method, paidAt);
  return demoAddPayment(user, r.d, id, kobo, method, paidAt ?? new Date().toISOString());
}

async function demoAddPayment(user: Pick<SessionUser, "id" | "role">, d: DemoBook, id: string, kobo: number, method: LaterPayment["method"], at: string): Promise<string> {
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return "not_found";
  if (b.status !== "booked" && b.status !== "arrived") return "cancelled";
  if (!b.plan) return "no_plan";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  if (kobo < 100 || kobo > (b.priceKobo ?? 0) - (b.depositPaidKobo ?? 0)) return "bad_amount";
  if (!b.depositPaidKobo) Object.assign(b, { depositPaidKobo: kobo, depositPaidAt: at, depositMethod: method, depositCounts: true });
  else {
    b.laterPayments = [...(b.laterPayments ?? []), { id: `bp_${randomBytes(5).toString("hex")}`, at, kobo, method }].sort((x, y) => x.at.localeCompare(y.at));
    b.depositPaidKobo += kobo;
  }
  return "saved";
}

/** A payment added by mistake, taken back; ones paid through a link stay (remove_booking_payment()). */
export async function removeBookingPayment(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, bookingId: string, paymentId: string): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  if (!r.d) return dbRemoveBookingPayment(r.w.key, paymentId);
  const b = r.d.bookings.find((x) => x.id === bookingId);
  const p = b?.laterPayments?.find((x) => x.id === paymentId);
  if (!b || !p) return "not_found";
  if (p.method === "pay_link") return "paid_online";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === bookingId)) return "settled";
  b.laterPayments = b.laterPayments!.filter((x) => x.id !== paymentId);
  b.depositPaidKobo = (b.depositPaidKobo ?? 0) - p.kobo;
  return "removed";
}

/** DEMO: the bride pays the next part (or everything left) from her pass; pretend-paid at once. */
export async function demoPayPart(token: string, all: boolean): Promise<{ kind: string } | null> {
  for (const [ownerKey, d] of demo) {
    const b = d.bookings.find((x) => x.viewToken === token);
    if (!b) continue;
    const left = (b.priceKobo ?? 0) - (b.depositPaidKobo ?? 0);
    if (!b.plan) return { kind: "not_found" };
    if (left <= 0) return { kind: "paid" };
    const next = nextStep(planSteps(b, todayWat(new Date())))?.leftKobo ?? left;
    const kind = await demoAddPayment({ id: ownerKey, role: "owner" }, d, b.id, all ? left : next, "pay_link", new Date().toISOString());
    return { kind: kind === "saved" ? "demo_paid" : kind };
  }
  return null;
}

/** A customer's paid payment links, on no booking yet, that can be this booking's deposit. Owners only. */
export async function depositLinkOptions(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, bookingId: string): Promise<DepositLinkOption[]> {
  const r = await demoFor(user, true);
  if ("err" in r) return [];
  if (!r.d) return dbDepositLinkOptions(r.w.key, bookingId);
  const b = r.d.bookings.find((x) => x.id === bookingId);
  const { sales } = await getLedger(user);
  if (!b?.phone || (b.status !== "booked" && b.status !== "arrived") || b.depositPaidKobo || sales.some((s) => s.bookingId === bookingId)) return [];
  return sales
    .filter((s) => !s.bookingId && !s.packageId && !s.teamJob && s.phone === b.phone && s.payments.length === 1 && s.payments[0].method === "pay_link")
    .map((s) => ({ id: s.id, kobo: s.payments[0].kobo, note: s.item, paidAt: s.payments[0].at }))
    .sort((x, y) => y.paidAt.localeCompare(x.paidAt));
}

/** Use one of those payments as the booking's deposit. */
export async function payLinkDeposit(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, bookingId: string, linkId: string): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  if (!r.d) return dbPayLinkDeposit(r.w.key, bookingId, linkId);
  const link = (await depositLinkOptions(user, bookingId)).find((l) => l.id === linkId);
  const b = r.d.bookings.find((x) => x.id === bookingId);
  if (!link || !b) return "not_allowed";
  Object.assign(b, { depositPaidKobo: link.kobo, depositPaidAt: link.paidAt, depositMethod: "pay_link", depositCounts: true });
  if (b.priceKobo != null && link.kobo > b.priceKobo) b.priceKobo = link.kobo;
  dropDemoSale(user, linkId);
  return "saved";
}

/** "Add to bill" on a booking before it's marked paid: its price goes up and its detail says what. Owners only. */
export async function addToBooking(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, item: string, kobo: number): Promise<string> {
  const label = item.trim().slice(0, 60);
  if (!label) return "bad_item";
  if (!(kobo > 0) || kobo > 1_000_000_000) return "bad_amount";
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  const { w, d } = r;
  if (!d) return dbAddToBooking(w.key, id, label, kobo);
  const b = d.bookings.find((x) => x.id === id) as (Booking & { priceBeforeFull?: number }) | undefined;
  if (!b) return "not_found";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  Object.assign(b, { priceKobo: (b.priceKobo ?? 0) + kobo, priceKind: "fixed", detail: [b.detail, label].filter(Boolean).join(" + ").slice(0, 200), paidInFull: false, priceBeforeFull: undefined });
  return "saved";
}

/** A far trip's travel, agreed on WhatsApp, added to its bill (add_booking_travel()). Owners only. */
export async function addBookingTravel(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, kobo: number): Promise<string> {
  if (!Number.isInteger(kobo) || kobo < 100 || kobo > 1_000_000_000) return "bad_amount";
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  const { w, d } = r;
  if (!d) return dbAddBookingTravel(w.key, id, kobo);
  const b = d.bookings.find((x) => x.id === id);
  if (!b || !b.detail?.includes("travel to agree") || (b.status !== "booked" && b.status !== "arrived")) return "not_found";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  const words = `travel ₦${(kobo / 100).toLocaleString("en-NG")}`;
  b.priceKobo = (b.priceKobo ?? 0) + kobo;
  b.priceKind = "fixed";
  b.detail = b.detail.replace("travel to agree (outside Nigeria)", words).replace("travel to agree", words);
  return "saved";
}

/** The agreed price of a booking the owner adds (Add a booking's Agreed price). Owners only. */
export async function setBookingPrice(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, kobo: number): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  const { w, d } = r;
  if (!d) return dbSetBookingPrice(w.key, id, kobo);
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return "not_found";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  // A free visit given a price again isn't paid in full any more (booking_free_ends()).
  if (kobo > 0 && freeWithTikka(b)) b.paidInFull = false;
  b.priceKobo = Math.max(kobo, b.depositPaidKobo ?? 0);
  b.priceKind = "fixed";
  return "saved";
}

/** How many people: one booking for a group at an agreed price each (set_booking_people()). Owners only. */
export async function setBookingPeople(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, people: number, eachKobo: number): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  const { w, d } = r;
  if (!d) return dbSetBookingPeople(w.key, id, people, eachKobo);
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return "not_found";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  b.priceKobo = Math.max(people * eachKobo, b.depositPaidKobo ?? 0);
  b.priceKind = "fixed";
  b.detail = withGroupWords(b.detail, people, eachKobo);
  return "saved";
}

/**
 * "Will they pay more at the visit?" No: the booking is paid in full, its price becomes the deposit
 * (the old price is kept and comes back when it's unset). Owners only.
 */
export async function setPaidInFull(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, full: boolean): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  const { w, d } = r;
  if (!d) return dbSetPaidInFull(w.key, id, full);
  const b = d.bookings.find((x) => x.id === id) as (Booking & { priceBeforeFull?: number }) | undefined;
  if (!b) return "not_found";
  if (b.status === "cancelled") return "cancelled";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  if (full) {
    if (!b.depositPaidKobo) return "no_deposit";
    if (!b.paidInFull) b.priceBeforeFull = b.priceKobo;
    Object.assign(b, { paidInFull: true, priceKobo: b.depositPaidKobo, priceKind: "fixed", depositCounts: true });
  } else if (b.paidInFull) {
    Object.assign(b, { paidInFull: false, priceKobo: b.priceBeforeFull, priceBeforeFull: undefined });
  }
  return "saved";
}

/** "Is the whole visit free with it?" on a booking made with a Tikka (set_booking_free()). Owners only. */
export async function setBookingFree(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, free: boolean): Promise<string> {
  const r = await demoFor(user, true);
  if ("err" in r) return String(r.err!.kind);
  const { w, d } = r;
  if (!d) return dbSetBookingFree(w.key, id, free);
  const b = d.bookings.find((x) => x.id === id) as (Booking & { priceBeforeFull?: number }) | undefined;
  if (!b) return "not_found";
  if (!b.claimId) return "no_tikka";
  if (b.status !== "booked" && b.status !== "arrived") return "cancelled";
  if ((await getLedger(user)).sales.some((s) => s.bookingId === id)) return "settled";
  if (free === freeWithTikka(b)) return "saved";
  if (!free) Object.assign(b, { paidInFull: false, priceKobo: b.priceBeforeFull, priceBeforeFull: undefined, tikkaOffKobo: undefined });
  else {
    if (b.depositPaidKobo) return "has_deposit";
    Object.assign(b, { paidInFull: true, priceBeforeFull: b.priceKobo, tikkaOffKobo: b.priceKobo, priceKobo: 0, priceKind: "fixed" });
  }
  return "saved";
}

/** DEMO: a paid deposit pay link lands on its booking, if it still has no deposit and isn't marked paid. */
export async function depositFromDemoLink(owner: string, bookingId: string, kobo: number, now: Date): Promise<boolean> {
  const user = { id: owner, role: "owner" as const };
  const r = await demoFor(user, true);
  if ("err" in r || !r.d) return false;
  const b = r.d.bookings.find((x) => x.id === bookingId);
  if (!b || (b.status !== "booked" && b.status !== "arrived") || b.depositPaidKobo) return false;
  if ((await getLedger(user)).sales.some((s) => s.bookingId === bookingId)) return false;
  Object.assign(b, { depositPaidKobo: kobo, depositPaidAt: now.toISOString(), depositMethod: "pay_link", depositCounts: true });
  return true;
}

/** DEMO: a booking's name and number, for a deposit pay link (owners only). */
export async function demoBookingFor(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, bookingId: string): Promise<Booking | null> {
  const r = await demoFor(user, true);
  if ("err" in r || !r.d) return null;
  return r.d.bookings.find((x) => x.id === bookingId) ?? null;
}

export async function moveBooking(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, startsAt: string, force: boolean): Promise<Act> {
  const r = await demoFor(user, true);
  if ("err" in r) return r.err!;
  const { w, d } = r;
  if (!d) return (await dbMoveBooking(w.key, id, startsAt, force)) as Act;
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return { kind: "not_found" };
  if (b.status !== "booked") return { kind: "not_booked" };
  const start = new Date(startsAt);
  const problem = demoProblem(d, w.business, start, b.minutes, b.id, force, { serviceId: b.serviceId, home: !!b.homeArea });
  if (problem) return { kind: problem };
  b.startsAt = start.toISOString();
  b.endsAt = new Date(start.getTime() + b.minutes * 60_000).toISOString();
  b.moved = true;
  return { kind: "moved" };
}

export async function cancelBooking(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string): Promise<Act> {
  const r = await demoFor(user, true);
  if ("err" in r) return r.err!;
  const { w, d } = r;
  if (!d) return (await dbCancelBooking(w.key, id)) as Act;
  // Booked, came in or didn't come (cancel_booking(), 15 Dec 2026).
  const b = d.bookings.find((x) => x.id === id && (x.status === "booked" || x.status === "arrived" || x.status === "no_show"));
  if (!b) return { kind: "not_booked" };
  b.status = "cancelled";
  return { kind: "cancelled" };
}

export async function markBooking(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string, status: "arrived" | "no_show" | "booked"): Promise<Act> {
  const r = await demoFor(user, false);
  if ("err" in r) return r.err!;
  const { w, d } = r;
  if (!d) return (await dbMarkBooking(w.key, id, status)) as Act;
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return { kind: "not_found" };
  if (b.status === "cancelled") return { kind: "cancelled" };
  const start = new Date(b.startsAt).getTime();
  if ((status === "arrived" && start > Date.now() + 3_600_000) || (status === "no_show" && start > Date.now())) return { kind: "too_early" };
  b.status = status;
  return { kind: status };
}

export async function blockTime(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, startsAt: string, endsAt: string, note: string): Promise<Act> {
  const r = await demoFor(user, true);
  if ("err" in r) return r.err!;
  const { w, d } = r;
  if (!d) return (await dbBlockTime(w.key, startsAt, endsAt, note)) as Act;
  const s = new Date(startsAt).getTime();
  const e = new Date(endsAt).getTime();
  if (!(e > s) || e - s > 31 * 86_400_000) return { kind: "bad_time" };
  const id = `blk_${randomBytes(6).toString("hex")}`;
  d.blocks.push({ id, startsAt: new Date(s).toISOString(), endsAt: new Date(e).toISOString(), note: note.trim().slice(0, 60) || undefined });
  const clashes = d.bookings
    .filter((x) => x.status === "booked" && new Date(x.startsAt).getTime() < e && new Date(x.endsAt).getTime() > s)
    .map((x) => ({ id: x.id, first_name: x.firstName, service: x.service, starts_at: x.startsAt }));
  return { kind: "blocked", id, clashes };
}

export async function removeBlock(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, id: string): Promise<Act> {
  const r = await demoFor(user, true);
  if ("err" in r) return r.err!;
  const { w, d } = r;
  if (!d) {
    await dbRemoveBlock(w.key, id);
    return { kind: "removed" };
  }
  d.blocks = d.blocks.filter((k) => k.id !== id);
  return { kind: "removed" };
}

export { DEFAULT_RULES };

/* ------------------------------------------------------------ part 2 */

export interface BookingLead {
  leadId: string;
  name: string;
  phone: string;
  phoneConfirmed: boolean;
  optIn: boolean;
  claims: number;
  sources: Booking["source"][];
  bookings: number;
  came: number;
  lastAt: string;
  next?: { startsAt: string; service: string; code: string; claimId?: string };
}

/** Everyone who booked, one per person, for the Leads page. Owners only (rule 4). */
export async function getBookingLeads(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">): Promise<BookingLead[]> {
  if (user.role !== "owner") return [];
  const w = await who(user);
  if (!w) return [];
  if (isDbId(w.key)) {
    return (await dbBookingLeads(w.key)).map((r) => ({
      leadId: r.lead_id,
      name: r.first_name,
      phone: r.phone,
      phoneConfirmed: r.phone_confirmed,
      optIn: r.marketing_opt_in,
      claims: Number(r.claims_count),
      sources: (r.sources ?? []) as Booking["source"][],
      bookings: Number(r.bookings),
      came: Number(r.came),
      lastAt: r.last_at,
      next: r.next ? { startsAt: r.next.starts_at, service: r.next.service, code: r.next.code, claimId: r.next.claim_id ?? undefined } : undefined,
    }));
  }
  const d = demoBook(w.key, w.business);
  if (!d) return [];
  const byPhone = new Map<string, DemoBooking[]>();
  for (const b of d.bookings) if (b.phone) byPhone.set(b.phone, [...(byPhone.get(b.phone) ?? []), b]);
  const now = Date.now();
  return [...byPhone.entries()]
    .map(([phone, list]) => {
      const next = list.filter((b) => b.status === "booked" && new Date(b.endsAt).getTime() > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
      return {
        leadId: `demo_${phone}`,
        name: list[0].firstName,
        phone,
        phoneConfirmed: false,
        optIn: list.some((b) => b.futureOffers && b.status === "arrived"),
        claims: list.some((b) => b.claimId) ? 1 : 0,
        sources: [...new Set(list.map((b) => b.source))],
        bookings: list.filter((b) => b.status !== "cancelled").length,
        came: list.filter((b) => b.status === "arrived").length,
        lastAt: list.map((b) => b.createdAt).sort().at(-1)!,
        next: next ? { startsAt: next.startsAt, service: next.service, code: next.code, claimId: next.claimId } : undefined,
      };
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

export interface TikkaForBooking {
  token: string;
  name: string;
  /** The last WAT day it can be booked on (the use-by). */
  until: string;
  untilAt: string;
  reward: string;
  booking?: { token: string; startsAt: string; service: string };
}

/** "Book a time to use it": the Tikka, if it's this business's, unused and still good. */
export async function getTikkaForBooking(token: string, ownerKey: string, business: Business): Promise<TikkaForBooking | null> {
  await connection();
  const now = Date.now();
  const shape = (t: { firstName: string; expiresAt: string; reward: string }, booking?: TikkaForBooking["booking"]): TikkaForBooking => ({
    token,
    name: t.firstName,
    until: watParts(new Date(new Date(t.expiresAt).getTime() - 60_000)).day,
    untilAt: t.expiresAt,
    reward: t.reward,
    booking,
  });
  if (isDbId(ownerKey)) {
    const t = await dbTikkaInfo(token);
    if (!t || t.businessId !== business.id || t.redeemed || new Date(t.expiresAt).getTime() <= now) return null;
    return shape(t, t.booking ? { token: t.booking.viewToken, startsAt: t.booking.startsAt, service: t.booking.service } : undefined);
  }
  const t = demoTikkaForBooking(token);
  if (!t || t.ownerId !== ownerKey || t.redeemed || new Date(t.expiresAt).getTime() <= now) return null;
  const d = demoBook(ownerKey, business);
  const b = d?.bookings.find((x) => x.claimId === token && (x.status === "booked" || x.status === "arrived"));
  return shape(t, b ? { token: b.viewToken!, startsAt: b.startsAt, service: b.service } : undefined);
}

/** The claimer books a time to use their Tikka. Name and number come from the claim, never the browser. */
export async function bookForTikka(
  slug: string,
  token: string,
  serviceId: string,
  startsAt: string,
  picks?: { choice?: Record<string, unknown>; answers?: string; personId?: string },
): Promise<BookResult> {
  const found = await getBusinessBySlug(slug);
  if (!found) return { kind: "not_found" };
  const { business, ownerId } = found;
  if (isDbId(ownerId)) return dbBookForClaim(token, serviceId, startsAt, picks);
  const t = demoTikkaForBooking(token);
  const d = demoBook(ownerId, business);
  const svc = business.services.find((s) => s.id === serviceId);
  if (!t || !d || !svc || t.ownerId !== ownerId) return { kind: "not_found" };
  if (t.redeemed) return { kind: "used" };
  const have = d.bookings.find((x) => x.claimId === token && x.status === "booked" && new Date(x.endsAt).getTime() > Date.now());
  if (have) return { kind: "already", token: have.viewToken!, code: have.code, id: have.id };
  const start = new Date(startsAt);
  if (start.getTime() >= new Date(t.expiresAt).getTime()) return { kind: "after_use_by" };
  const minutes = d.minutes[svc.id!] ?? DEFAULT_MINUTES;
  const problem = demoProblem(d, business, start, minutes, null, false, { serviceId: svc.id });
  if (problem) return { kind: problem };
  const b: DemoBooking = {
    id: `bk_${randomBytes(6).toString("hex")}`, service: svc.name, serviceId: svc.id, minutes, startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(), firstName: t.firstName, phone: t.phone, source: "tikka",
    status: "booked", code: demoCode(), viewToken: randomBytes(12).toString("hex"), moved: false, createdAt: new Date().toISOString(),
    futureOffers: false, claimId: token,
  };
  demoAdd(d, b);
  return { kind: "booked", token: b.viewToken!, code: b.code, id: b.id };
}

export type BookingCheck =
  | {
      kind: "booking";
      id: string;
      code: string;
      firstName: string;
      service: string;
      minutes: number;
      startsAt: string;
      status: Booking["status"];
      source: Booking["source"];
      depositPaidKobo?: number;
      priceKobo?: number;
      priceKind?: string;
      depositCounts?: boolean;
    }
  | { kind: "unknown" | "wrong_business" | "no_access" };

/** A BK- code at the counter. Owners and staff; never the number. Read-only. */
export async function checkBookingCode(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">, code: string): Promise<BookingCheck> {
  const w = await who(user);
  if (!w) return { kind: "no_access" };
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^BK[A-Z0-9]{6}$/.test(clean)) return { kind: "unknown" };
  if (isDbId(w.key)) {
    const r = await dbCheckBookingCode(w.key, clean);
    if (r.kind !== "booking") return { kind: r.kind as "unknown" };
    return {
      kind: "booking", id: String(r.id), code: String(r.code), firstName: String(r.first_name), service: String(r.service),
      minutes: Number(r.minutes), startsAt: String(r.starts_at), status: r.status as Booking["status"], source: r.source as Booking["source"],
      depositPaidKobo: r.deposit_paid_kobo == null ? undefined : Number(r.deposit_paid_kobo),
      priceKobo: r.price_kobo == null ? undefined : Number(r.price_kobo),
      priceKind: (r.price_kind as string | null) ?? undefined,
      depositCounts: r.deposit_counts == null ? undefined : r.deposit_counts === true,
    };
  }
  const full = `BK-${clean.slice(2)}`;
  for (const [key, d] of demo) {
    const b = d.bookings.find((x) => x.code === full);
    if (!b) continue;
    if (key !== w.key) return { kind: "wrong_business" };
    return { kind: "booking", id: b.id, code: b.code, firstName: b.firstName, service: b.service, minutes: b.minutes, startsAt: b.startsAt, status: b.status, source: b.source };
  }
  return { kind: "unknown" };
}
