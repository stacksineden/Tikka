import "server-only";

// Pass a job's data (lib/pass-job.ts has the rules). Real businesses go through my_passes(), start_pass(),
// settle_pass() and the rest (owner only), and pass_job() / answer_pass() / pass_offer() /
// answer_pass_offer() (server only); supabase/migrations/20261231860000_pass_a_job.sql. The demo keeps it
// in memory; there the new person never has a second Tikka business, so their link holds everything.

import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { cancelBooking, demoBookingByToken, demoBookingFor } from "./bookings-data";
import { watParts, type Booking } from "./bookings";
import { demoCircle } from "./circle-demo";
import { getBusiness, getBusinessBySlug, isDbId } from "./data";
import { addExpense, addPaidSale, getLedger, removeExpense, removeDemoSale, tagExpense } from "./ledger-data";
import { coveredBookings } from "./packages";
import { getPackages } from "./packages-data";
import { MAX_SHARE, passMoney, type JobPass, type PassedJob, type PassOffer, type PassState } from "./pass-job";
import { plusUnlocked } from "./plus";
import { demoQuotes } from "./quotes-data";
import { demoAllowed } from "./session";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role">;

/* ------------------------------------------------------------ DEMO store */

interface DemoPass {
  id: string;
  ownerId: string;
  bookingId: string;
  memberId: string;
  name: string;
  does: string;
  phone: string;
  percent: number;
  token: string;
  askedAt?: string;
  answer?: "in" | "out";
  workLink?: string;
  area?: string;
  customerAskedAt?: string;
  customerAnswer?: "yes" | "no";
  cancelled?: boolean;
  movedAt?: string;
  totalKobo?: number;
  paidKobo?: number;
  settledAt?: string;
  expenseId?: string;
  saleId?: string;
  /** The time and price they answered for: a new one asks again. */
  on: string;
}
const demo: DemoPass[] = ((globalThis as { __tikkaPasses?: DemoPass[] }).__tikkaPasses ??= []);
/** Where each demo person's work is, kept for next time. */
const demoLinks: Map<string, string> = ((globalThis as { __tikkaWorkLinks?: Map<string, string> }).__tikkaWorkLinks ??= new Map());

const stamp = (b: Booking) => `${b.startsAt}|${b.priceKobo ?? 0}`;
function fresh(p: DemoPass, b: Booking): DemoPass {
  if (!p.movedAt && !p.cancelled && p.on !== stamp(b)) Object.assign(p, { on: stamp(b), askedAt: undefined, answer: undefined, customerAskedAt: undefined, customerAnswer: undefined });
  return p;
}
function stateOf(p: DemoPass, b: Booking): PassState {
  if (p.movedAt) return "moved";
  if (p.cancelled) return "cancelled";
  if (b.status !== "booked" || Date.parse(b.startsAt) <= Date.now()) return "off";
  if (p.answer === "out") return "declined";
  if (p.customerAnswer === "no") return "refused";
  if (p.answer === "in") return p.customerAskedAt ? "customer" : "accepted";
  return p.askedAt ? "asked" : "new";
}
function moneyOf(p: DemoPass, b: Booking) {
  const paid = p.movedAt ? p.paidKobo! : (b.depositPaidKobo ?? 0);
  return passMoney(p.movedAt ? p.totalKobo! : (b.priceKobo ?? 0) + (b.depositCounts === false ? paid : 0), paid, p.percent);
}
const quoteOf = (b: Booking) => (b as Booking & { quoteId?: string }).quoteId;
const demoOwner = (id: string) => ({ id, role: "owner" as const });
async function demoPass(find: (p: DemoPass) => boolean): Promise<{ p: DemoPass; b: Booking } | null> {
  if (!demoAllowed) return null;
  const p = [...demo].reverse().find(find);
  const b = p ? await demoBookingFor(demoOwner(p.ownerId), p.bookingId) : null;
  return p && b ? { p: fresh(p, b), b } : null;
}

/* ------------------------------------------------------------ the owner passing it */

/** Every job the owner is passing or has passed, soonest first. */
export async function getPasses(user: Owner, b: Pick<Business, "id">): Promise<JobPass[]> {
  if (user.role !== "owner") return [];
  if (!isDbId(b.id)) {
    await connection();
    const out: JobPass[] = [];
    for (const p of demo.filter((x) => x.ownerId === user.id && !x.cancelled)) {
      const k = await demoBookingFor(user, p.bookingId);
      if (!k) continue;
      fresh(p, k);
      out.push({
        id: p.id, bookingId: k.id, memberId: p.memberId, name: p.name, does: p.does, phone: p.phone, percent: p.percent, token: p.token, onTikka: false, state: stateOf(p, k),
        askedAt: p.askedAt, customerAskedAt: p.customerAskedAt, movedAt: p.movedAt, settledAt: p.settledAt, firstName: k.firstName, customerPhone: k.phone ?? "",
        service: k.service, startsAt: k.startsAt, wholeDay: (k as Booking & { wholeDay?: boolean }).wholeDay === true, viewToken: k.viewToken ?? "", ...moneyOf(p, k),
      });
    }
    return out.sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_passes", { p_business: b.id });
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    id: String(r.id), bookingId: String(r.booking_id), memberId: String(r.member_id), name: String(r.name), does: String(r.does), phone: String(r.phone), percent: Number(r.percent),
    token: String(r.token), onTikka: r.on_tikka === true, state: r.state as PassState, askedAt: str(r.asked_at), customerAskedAt: str(r.customer_asked_at), movedAt: str(r.moved_at),
    settledAt: str(r.settled_at), firstName: String(r.first_name), customerPhone: String(r.customer_phone ?? ""), service: String(r.service), startsAt: String(r.starts_at),
    wholeDay: r.whole_day === true, viewToken: String(r.view_token), ...moneyRow(r),
  }));
}
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const moneyRow = (r: Record<string, unknown>) => ({
  totalKobo: Number(r.total_kobo), paidKobo: Number(r.paid_kobo), shareKobo: Number(r.share_kobo), owedKobo: Number(r.owed_kobo), leftKobo: Number(r.left_kobo),
});

export async function startPass(user: Owner, b: Business, bookingId: string, memberId: string, percent: number): Promise<string> {
  if (user.role !== "owner") return "not_found";
  if (!isDbId(b.id)) {
    if (!plusUnlocked(b)) return "needs_plus";
    const k = await demoBookingFor(user, bookingId);
    const m = demoCircle(user.id).find((x) => x.id === memberId && !x.removed);
    if (!k || !m) return "not_found";
    if (k.status !== "booked" || Date.parse(k.startsAt) <= Date.now() || (await getLedger(user)).sales.some((s) => s.bookingId === k.id)) return "not_booked";
    if (!k.phone) return "no_phone";
    if (!k.priceKobo) return "no_price";
    if (k.claimId) return "tikka";
    if (coveredBookings((await getPackages(user, b)).sold, [k], (iso) => watParts(iso).day).has(k.id)) return "package";
    if (demoQuotes.get(quoteOf(k) ?? "")?.rows.some((r) => !r.removed)) return "has_team";
    if (!(Number.isInteger(percent) && percent >= 0 && percent <= MAX_SHARE)) return "bad_percent";
    if (m.phone === k.phone) return "same_person";
    for (const p of demo) if (p.bookingId === k.id && !p.movedAt) p.cancelled = true;
    demo.push({ id: `jp_${randomBytes(6).toString("hex")}`, ownerId: user.id, bookingId: k.id, memberId: m.id, name: m.name, does: m.does, phone: m.phone, percent, token: `demo-${randomBytes(10).toString("hex")}`, workLink: demoLinks.get(m.id), on: stamp(k) });
    return "started";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("start_pass", { p_business: b.id, p_booking: bookingId, p_member: memberId, p_percent: percent });
  return error || !data ? "error" : String((data as { kind: string }).kind);
}

export async function markPassSent(user: Owner, b: Pick<Business, "id">, id: string, what: "ask" | "customer"): Promise<void> {
  if (user.role !== "owner") return;
  if (!isDbId(b.id)) {
    const p = demo.find((x) => x.id === id && x.ownerId === user.id && !x.movedAt && !x.cancelled);
    if (p) p[what === "ask" ? "askedAt" : "customerAskedAt"] = new Date().toISOString();
    return;
  }
  const sb = await createClient();
  await sb.rpc("mark_pass_sent", { p_business: b.id, p_pass: id, p_what: what });
}

export async function cancelPass(user: Owner, b: Pick<Business, "id">, id: string): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(b.id)) {
    const p = demo.find((x) => x.id === id && x.ownerId === user.id && !x.movedAt && !x.cancelled);
    if (p) p.cancelled = true;
    return !!p;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("cancel_pass", { p_business: b.id, p_pass: id });
  return !error && data === true;
}

/** The money between them has been sent: on Money as spent or as money in. Undo takes it back. */
export async function settlePass(user: Owner, b: Pick<Business, "id">, id: string, done: boolean): Promise<string> {
  if (user.role !== "owner") return "not_found";
  if (!isDbId(b.id)) {
    const x = await demoPass((p) => p.id === id && p.ownerId === user.id);
    if (!x?.p.movedAt) return "not_found";
    const { p } = x;
    const { owedKobo } = moneyOf(p, x.b);
    if (!done) {
      if (p.expenseId) await removeExpense(user, "once", p.expenseId);
      if (p.saleId) removeDemoSale(user, p.saleId);
      Object.assign(p, { settledAt: undefined, expenseId: undefined, saleId: undefined });
      return "open";
    }
    if (p.settledAt) return "settled";
    const now = new Date();
    if (owedKobo > 0 && (await addExpense(user, { kind: "Helper", naira: owedKobo / 100 }, now))) p.expenseId = tagExpense(user, p.name);
    if (owedKobo < 0) p.saleId = addPaidSale(user, { name: p.name, item: "Your share of a passed job", kobo: -owedKobo }, now);
    p.settledAt = now.toISOString();
    return "settled";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("settle_pass", { p_business: b.id, p_pass: id, p_done: done });
  return error || !data ? "error" : String(data);
}

/* ------------------------------------------------------------ the new person's own link */

const TOKEN = /^[\w-]{10,60}$/;

export async function getPassedJob(token: string, viewer: Pick<Business, "id"> | null): Promise<{ job: PassedJob; lead: Business } | null> {
  await connection();
  if (!TOKEN.test(token)) return null;
  if (token.startsWith("demo-")) {
    const x = await demoPass((p) => p.token === token);
    const lead = x ? await getBusiness({ id: x.p.ownerId }) : null;
    if (!x || !lead) return null;
    const { p, b } = x;
    const state = stateOf(p, b);
    return {
      lead,
      job: {
        id: p.id, token, name: p.name, percent: p.percent, state, answer: p.answer, service: b.service, detail: b.detail, minutes: b.minutes, startsAt: b.startsAt,
        wholeDay: (b as Booking & { wholeDay?: boolean }).wholeDay === true, home: !!b.homeArea, place: state === "moved" ? b.homeArea : b.homeArea?.split(",").at(-1)?.trim(),
        workLink: p.workLink, area: p.area, settledAt: p.settledAt, mine: false, connected: false, canConnect: false, inMoney: false, onCalendar: false, clashes: 0,
        customer: state === "moved" && b.phone ? { name: b.firstName, phone: b.phone } : undefined, ...moneyOf(p, b),
      },
    };
  }
  const { data, error } = await adminClient().rpc("pass_job", { p_token: token, p_viewer: viewer && isDbId(viewer.id) ? viewer.id : null });
  if (error || !data) return null;
  const j = data as Record<string, unknown>;
  const found = await getBusinessBySlug(String(j.slug));
  if (!found) return null;
  const c = j.customer as { name: string; phone: string } | null;
  return {
    lead: found.business,
    job: {
      id: String(j.id), token, name: String(j.name), percent: Number(j.percent), state: j.state as PassState, answer: (j.answer as "in" | "out" | null) ?? undefined,
      service: String(j.service), detail: str(j.detail), minutes: Number(j.minutes), startsAt: String(j.starts_at), wholeDay: j.whole_day === true, home: j.home === true,
      place: str(j.place), workLink: str(j.work_link), area: str(j.area), settledAt: str(j.settled_at), mine: j.mine === true, connected: j.connected === true,
      canConnect: j.can_connect === true, inMoney: j.in_money === true, onCalendar: j.on_calendar === true, clashes: Number(j.clashes ?? 0), ref: str(j.ref),
      customer: c ?? undefined, ...moneyRow(j),
    },
  };
}

/** `link` is already checked by workLink(). */
export async function answerPass(token: string, yes: boolean, link: string | null, area: string): Promise<{ kind: string; id?: string }> {
  if (!TOKEN.test(token)) return { kind: "not_found" };
  if (token.startsWith("demo-")) {
    const x = await demoPass((p) => p.token === token);
    if (!x) return { kind: "not_found" };
    const { p, b } = x;
    const state = stateOf(p, b);
    if (["moved", "cancelled", "off", "refused"].includes(state)) return { kind: state };
    if (p.answer === (yes ? "in" : "out")) return { kind: "same" };
    if (yes) {
      if (!link) return { kind: "bad_link" };
      if (!b.homeArea && area.length < 2) return { kind: "bad_area" };
      demoLinks.set(p.memberId, link);
      Object.assign(p, { workLink: link, area: area || undefined });
    }
    Object.assign(p, { answer: yes ? "in" : "out", askedAt: p.askedAt ?? new Date().toISOString(), customerAskedAt: undefined });
    return { kind: "answered", id: p.id };
  }
  const { data, error } = await adminClient().rpc("answer_pass", { p_token: token, p_in: yes, p_link: link, p_area: area || null });
  return error || !data ? { kind: "error" } : (data as { kind: string; id?: string });
}

/** Their side of the money, on their own business's Money. Real businesses only. */
export async function passToMoney(user: Owner, b: Pick<Business, "id">, token: string): Promise<boolean> {
  if (user.role !== "owner" || !isDbId(b.id) || !TOKEN.test(token)) return false;
  const sb = await createClient();
  const { data, error } = await sb.rpc("pass_to_money", { p_business: b.id, p_token: token });
  return !error && data === "done";
}

/* ------------------------------------------------------------ the customer, on their booking pass */

const demoByPass = (bookingToken: string) => {
  const b = demoAllowed ? demoBookingByToken(bookingToken) : null;
  return b ? demoPass((p) => p.bookingId === b.booking.id && p.ownerId === b.ownerId && !p.cancelled) : null;
};

export async function getPassOffer(bookingToken: string): Promise<PassOffer | null> {
  await connection();
  if (demoAllowed && demoBookingByToken(bookingToken)) {
    const x = await demoByPass(bookingToken);
    if (!x) return null;
    const state = stateOf(x.p, x.b);
    if (state !== "accepted" && state !== "customer" && state !== "refused" && state !== "moved") return null;
    const m = moneyOf(x.p, x.b);
    return {
      state: state === "refused" || state === "moved" ? state : "ask", name: x.p.name, home: !!x.b.homeArea, workLink: x.p.workLink, area: x.p.area,
      phone: state === "moved" ? x.p.phone : undefined, totalKobo: m.totalKobo, paidKobo: m.paidKobo, leftKobo: m.leftKobo,
    };
  }
  const { data, error } = await adminClient().rpc("pass_offer", { p_booking_token: bookingToken });
  if (error || !data) return null;
  const o = data as Record<string, unknown>;
  return {
    state: o.state as PassOffer["state"], name: String(o.name), home: o.home === true, workLink: str(o.work_link), area: str(o.area), slug: str(o.slug), phone: str(o.phone),
    newToken: str(o.new_token), totalKobo: Number(o.total_kobo), paidKobo: Number(o.paid_kobo), leftKobo: Number(o.left_kobo),
  };
}

export async function answerPassOffer(bookingToken: string, yes: boolean): Promise<{ kind: string; id?: string; newBooking?: string }> {
  if (demoAllowed && demoBookingByToken(bookingToken)) {
    const x = await demoByPass(bookingToken);
    if (!x) return { kind: "off" };
    const state = stateOf(x.p, x.b);
    if (state === "moved") return { kind: "moved" };
    if (state !== "accepted" && state !== "customer") return { kind: "off" };
    if (!yes) {
      x.p.customerAnswer = "no";
      return { kind: "refused" };
    }
    const m = moneyOf(x.p, x.b);
    Object.assign(x.p, { customerAnswer: "yes", totalKobo: m.totalKobo, paidKobo: m.paidKobo, movedAt: new Date().toISOString() });
    await cancelBooking(demoOwner(x.p.ownerId), x.b.id);
    const q = demoQuotes.get(quoteOf(x.b) ?? "");
    if (q) q.cancelledAt = new Date().toISOString();
    return { kind: "moved" };
  }
  const { data, error } = await adminClient().rpc("answer_pass_offer", { p_booking_token: bookingToken, p_yes: yes });
  if (error || !data) return { kind: "error" };
  const r = data as { kind: string; id?: string; new_booking?: string | null };
  return { kind: r.kind, id: r.id, newBooking: r.new_booking ?? undefined };
}
