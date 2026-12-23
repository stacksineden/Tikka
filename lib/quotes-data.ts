import "server-only";

// Quotes' data (lib/quotes.ts has the rules). Owners make, send, cancel and book quotes; the bride
// reads and accepts hers by its link. Real businesses go through save_quote(), my_quotes(),
// mark_quote_sent(), cancel_quote(), book_quote() (owner only) and quote_page() / accept_quote()
// (server only). The demo keeps quotes in memory and books them in the demo booking store with a
// pretend deposit.

import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { demoBookQuote, demoQuoteBooking, demoQuoteTaken, getBookings } from "./bookings-data";
import { teamKobo, type TeamRow } from "./circle";
import { demoSetTeam, type DemoTeamRow } from "./circle-demo";
import { getBusiness, getBusinessBySlug, isDbId } from "./data";
import { naira } from "./format";
import { getLedger } from "./ledger-data";
import { paidOf } from "./ledger";
import type { QuotePart } from "./quote-parts";
import { paystackMode } from "./paystack";
import { demoAllowed } from "./session";
import { cleanLines, quoteProblem, quoteTotal, type Quote, type QuoteInput, type QuoteLine, type QuoteProblem, type QuoteStatus } from "./quotes";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role">;

export interface DemoQuote extends Omit<Quote, "status" | "bookingId" | "bookingToken" | "sentIt" | "team" | "job"> {
  rows: DemoTeamRow[];
  ownerId: string;
  phone: string;
  cancelledAt?: string;
}

export const demoQuotes: Map<string, DemoQuote> = ((globalThis as { __tikkaQuotes?: Map<string, DemoQuote> }).__tikkaQuotes ??= new Map());

const demo = demoQuotes;

export function demoStatus(q: DemoQuote): Pick<Quote, "status" | "bookingId" | "bookingToken"> {
  const b = demoQuoteBooking(q.ownerId, q.id);
  if (b) return { status: "booked", bookingId: b.id, bookingToken: b.token };
  if (q.cancelledAt) return { status: "cancelled" };
  if (Date.parse(q.validUntil) <= Date.now()) return { status: "ended" };
  return { status: "waiting" };
}

const live = (q: DemoQuote) => q.rows.filter((r) => !r.removed);
/** A team is one price: what's included is listed without anyone's amount. */
const detailOf = (q: DemoQuote) => (live(q).length ? [...q.lines.map((l) => l.label), ...live(q).map((r) => r.does)] : q.lines.map((l) => `${l.label} ${naira(l.kobo / 100)}`)).join(" · ");

/** The demo's quote as the owner sees it: the booking it became, and answers for that day only. */
async function demoView(user: Owner, q: DemoQuote): Promise<Quote> {
  const { rows, ...rest } = q;
  const st = demoStatus(q);
  let job: Quote["job"] = null;
  if (st.bookingId) {
    const [bookings, ledger] = await Promise.all([getBookings(user, new Date(Date.now() - 400 * 86_400_000), new Date(Date.now() + 1100 * 86_400_000)), getLedger(user)]);
    const b = bookings.find((x) => x.id === st.bookingId);
    if (b) job = { startsAt: b.startsAt, endsAt: b.endsAt, priceKobo: b.priceKobo ?? q.totalKobo, paidKobo: (b.depositPaidKobo ?? 0) + ledger.sales.filter((s) => s.bookingId === b.id).reduce((n, s) => n + paidOf(s), 0) };
  }
  const at = job?.startsAt ?? q.startsAt;
  const team = rows
    .filter((r) => !r.removed)
    .map((r): TeamRow => {
      const again = !!r.answer && !r.paidAt && r.answerFor !== at;
      return { id: r.id, memberId: r.memberId, name: r.name, does: r.does, phone: r.phone, kobo: r.kobo, token: r.token, paidAt: r.paidAt, onTikka: r.onTikka, ...(again ? {} : { askedAt: r.askedAt, answer: r.answer, toldAt: r.toldAt }) };
    });
  return { ...rest, ...st, team, job };
}

interface QuoteRow {
  id: string;
  token: string;
  first_name: string;
  phone?: string;
  title: string;
  starts_at: string;
  whole_day: boolean;
  minutes: number;
  place: string | null;
  lines: QuoteLine[];
  total_kobo: number;
  deposit_kobo: number;
  parts?: QuotePart[] | null;
  note: string | null;
  valid_until: string;
  sent_at: string | null;
  created_at: string;
  status: QuoteStatus;
  booking_id?: string;
  booking_token?: string;
  sent_it?: boolean;
  taken?: boolean;
  team?: { id: string; member_id: string; name: string; does: string; phone: string; kobo: number; token: string; asked_at: string | null; answer: "in" | "out" | null; told_at: string | null; paid_at: string | null; on_tikka: boolean }[];
  show_team?: boolean;
  job?: { starts_at: string; ends_at: string; price_kobo: number; paid_kobo: number } | null;
}

function fromRow(r: QuoteRow): Quote {
  return {
    id: r.id, token: r.token, firstName: r.first_name, phone: r.phone, title: r.title, startsAt: r.starts_at, wholeDay: r.whole_day,
    minutes: r.minutes, place: r.place ?? undefined, lines: Array.isArray(r.lines) ? r.lines : [], totalKobo: r.total_kobo,
    depositKobo: r.deposit_kobo, parts: Array.isArray(r.parts) ? r.parts : [], note: r.note ?? undefined, validUntil: r.valid_until, sentAt: r.sent_at ?? undefined,
    createdAt: r.created_at, status: r.status, bookingId: r.booking_id, bookingToken: r.booking_token, sentIt: !!r.sent_it, taken: !!r.taken,
    showTeam: r.show_team !== false,
    team: (Array.isArray(r.team) ? r.team : []).map((t) => ({
      id: t.id, memberId: t.member_id, name: t.name, does: t.does, phone: t.phone, kobo: t.kobo, token: t.token, askedAt: t.asked_at ?? undefined,
      answer: t.answer ?? undefined, toldAt: t.told_at ?? undefined, paidAt: t.paid_at ?? undefined, onTikka: t.on_tikka,
    })),
    job: r.job ? { startsAt: r.job.starts_at, endsAt: r.job.ends_at, priceKobo: r.job.price_kobo, paidKobo: r.job.paid_kobo } : null,
  };
}

/* ------------------------------------------------------------ the owner */

export async function getQuotes(user: Owner, b: Pick<Business, "id">): Promise<Quote[]> {
  if (user.role !== "owner") return [];
  if (!isDbId(b.id)) {
    await connection();
    const business = await getBusiness({ id: user.id });
    return Promise.all(
      [...demo.values()]
        .filter((q) => q.ownerId === user.id)
        .map(async (q) => {
          const v = await demoView(user, q);
          return { ...v, taken: v.status === "waiting" && !!business && demoQuoteTaken(q.ownerId, business, q) };
        }),
    );
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_quotes", { p_business: b.id });
  if (error || !Array.isArray(data)) return [];
  return (data as QuoteRow[]).map(fromRow);
}

export async function getQuote(user: Owner, b: Pick<Business, "id">, id: string): Promise<Quote | null> {
  return (await getQuotes(user, b)).find((q) => q.id === id) ?? null;
}

export type SaveQuoteResult = { kind: "saved"; id: string; token: string } | { kind: QuoteProblem | "locked" | "not_found" | "error" };

export async function saveQuote(user: Owner, b: Pick<Business, "id">, id: string | null, input: QuoteInput): Promise<SaveQuoteResult> {
  if (user.role !== "owner") return { kind: "not_found" };
  const problem = quoteProblem(input, new Date());
  if (problem) return { kind: problem };
  const lines = cleanLines(input.lines);
  const days = Math.min(30, Math.max(1, Math.round(input.days)));
  if (!isDbId(b.id)) {
    const was = id ? demo.get(id) : undefined;
    if (id && (!was || was.ownerId !== user.id)) return { kind: "not_found" };
    if (was && demoStatus(was).status === "booked") return { kind: "locked" };
    const startsAt = new Date(input.startsAt).toISOString();
    const place = input.place?.trim().slice(0, 120) || undefined;
    const minutes = input.wholeDay ? 60 : input.minutes;
    const changed = !!was && (was.startsAt !== startsAt || was.wholeDay !== input.wholeDay || was.minutes !== minutes || was.place !== place);
    const rows = input.team ? demoSetTeam(user.id, was?.rows ?? [], input.team, changed) : (was?.rows ?? []);
    if (typeof rows === "string") return { kind: rows };
    const q: DemoQuote = {
      id: was?.id ?? `qt_${randomBytes(6).toString("hex")}`, token: was?.token ?? `demo-${randomBytes(10).toString("hex")}`, ownerId: user.id,
      firstName: input.firstName.trim().slice(0, 30), phone: input.phone, title: input.title.trim().slice(0, 60), startsAt,
      wholeDay: input.wholeDay, minutes, place, lines, rows, showTeam: input.showTeam ?? was?.showTeam ?? true,
      totalKobo: quoteTotal(lines) + teamKobo(rows.filter((r) => !r.removed)), depositKobo: input.depositKobo, parts: input.parts, note: input.note?.trim().slice(0, 300) || undefined,
      validUntil: new Date(Date.now() + days * 86_400_000).toISOString(), sentAt: was?.sentAt, createdAt: was?.createdAt ?? new Date().toISOString(),
    };
    demo.set(q.id, q);
    return { kind: "saved", id: q.id, token: q.token };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_quote", {
    p_business: b.id,
    p_quote: id,
    p_data: {
      first_name: input.firstName, phone: input.phone, title: input.title, starts_at: input.startsAt, whole_day: input.wholeDay,
      minutes: input.minutes, place: input.place ?? null, lines, deposit_kobo: input.depositKobo, parts: input.parts, note: input.note ?? null, days,
      ...(input.team ? { team: input.team.map((t) => ({ member_id: t.memberId, kobo: t.kobo })), show_team: input.showTeam !== false } : {}),
    },
  });
  if (error || !data) return { kind: "error" };
  return data as SaveQuoteResult;
}

export async function markQuoteSent(user: Owner, b: Pick<Business, "id">, id: string): Promise<void> {
  if (user.role !== "owner") return;
  if (!isDbId(b.id)) {
    const q = demo.get(id);
    if (q && q.ownerId === user.id) q.sentAt = new Date().toISOString();
    return;
  }
  const sb = await createClient();
  await sb.rpc("mark_quote_sent", { p_quote: id });
}

export async function cancelQuote(user: Owner, b: Pick<Business, "id">, id: string): Promise<"cancelled" | "booked" | "not_found"> {
  if (user.role !== "owner") return "not_found";
  if (!isDbId(b.id)) {
    const q = demo.get(id);
    if (!q || q.ownerId !== user.id) return "not_found";
    if (demoStatus(q).status === "booked") return "booked";
    q.cancelledAt = new Date().toISOString();
    return "cancelled";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("cancel_quote", { p_quote: id });
  return error ? "not_found" : (data as "cancelled" | "booked" | "not_found");
}

export type BookQuoteResult = { kind: "booked" | "already"; token: string; id: string } | { kind: "bad_amount" | "bad_method" | "bad_date" | "not_found" };

/** "They paid me directly": books the quote with what they paid by hand (0 for nothing yet). */
export async function bookQuote(user: Owner, business: Business, id: string, paid: { kobo: number; method: "cash" | "transfer" | "card"; paidAt?: string }): Promise<BookQuoteResult> {
  if (user.role !== "owner") return { kind: "not_found" };
  if (!isDbId(business.id)) {
    const q = demo.get(id);
    if (!q || q.ownerId !== user.id) return { kind: "not_found" };
    const had = demoQuoteBooking(q.ownerId, q.id);
    if (had) return { kind: "already", ...had };
    if (paid.kobo < 0 || paid.kobo > q.totalKobo) return { kind: "bad_amount" };
    const b = demoBookQuote(q.ownerId, business, { ...q, detail: detailOf(q) }, { kobo: paid.kobo, method: paid.method, at: paid.paidAt });
    return b ? { kind: "booked", ...b } : { kind: "not_found" };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("book_quote", { p_quote: id, p_kobo: paid.kobo, p_method: paid.method, p_paid_at: paid.paidAt ?? null });
  if (error || !data) return { kind: "not_found" };
  return data as BookQuoteResult;
}

/* ------------------------------------------------------------ the bride */

export interface QuotePage extends Omit<Quote, "phone" | "sentAt" | "createdAt" | "id" | "team" | "showTeam" | "job"> {
  /** Bringing a team: one price, so the lines have none, and who's coming (named once they said yes). */
  onePrice: boolean;
  team: { does: string; name?: string }[];
  business: Business;
  /** How she pays the deposit: a transfer to the business, Paystack (with an email), or she messages the owner. */
  payBy: "transfer" | "paystack" | null;
  /** Another bride holds the day (or the time is full). */
  taken: boolean;
  demo: boolean;
}

export async function getQuotePage(token: string): Promise<QuotePage | null> {
  await connection();
  if (!/^[\w-]{10,60}$/.test(token)) return null;
  if (token.startsWith("demo-")) {
    const q = demoAllowed ? [...demo.values()].find((x) => x.token === token) : undefined;
    if (!q) return null;
    const business = await getBusiness({ id: q.ownerId });
    if (!business) return null;
    const st = demoStatus(q);
    return {
      token: q.token, firstName: q.firstName, title: q.title, startsAt: q.startsAt, wholeDay: q.wholeDay, minutes: q.minutes, place: q.place,
      lines: live(q).length ? q.lines.map((l) => ({ ...l, kobo: 0 })) : q.lines, onePrice: live(q).length > 0,
      team: live(q).map((r) => ({ does: r.does, name: q.showTeam !== false && r.answer === "in" ? r.name : undefined })),
      totalKobo: q.totalKobo, depositKobo: q.depositKobo, parts: q.parts, note: q.note, validUntil: q.validUntil, ...st,
      business, payBy: q.depositKobo > 0 ? "transfer" : null, taken: st.status === "waiting" && demoQuoteTaken(q.ownerId, business, q), demo: true,
    };
  }
  const { data, error } = await adminClient().rpc("quote_page", { p_token: token, p_mode: paystackMode() ?? "" });
  if (error || !data) return null;
  const r = data as QuoteRow & { slug: string; pay_by: "transfer" | "paystack" | null; taken: boolean; one_price?: boolean };
  const found = await getBusinessBySlug(r.slug);
  if (!found) return null;
  const team = ((r.team ?? []) as unknown as { does: string; name: string | null }[]).map((t) => ({ does: t.does, name: t.name ?? undefined }));
  const q = fromRow({ ...r, team: [], token, id: "", created_at: "", sent_at: null });
  return {
    token, firstName: q.firstName, title: q.title, startsAt: q.startsAt, wholeDay: q.wholeDay, minutes: q.minutes, place: q.place, lines: q.lines,
    totalKobo: q.totalKobo, depositKobo: q.depositKobo, parts: q.parts, note: q.note, validUntil: q.validUntil, status: q.status, bookingId: q.bookingId,
    bookingToken: q.bookingToken, sentIt: q.sentIt, business: found.business, payBy: r.pay_by, taken: !!r.taken, demo: false, onePrice: !!r.one_price, team,
  };
}

export type AcceptResult =
  | { kind: "booked"; token: string; id?: string; again?: boolean }
  | { kind: "pay"; token: string; id?: string; pay_by?: "transfer" | "paystack" }
  | { kind: "not_found" | "cancelled" | "ended" | "taken" | "no_pay" | "bad_email" | "off" | "error" };

export async function acceptQuote(token: string, email: string | null): Promise<AcceptResult> {
  if (token.startsWith("demo-")) {
    const q = demoAllowed ? [...demo.values()].find((x) => x.token === token) : undefined;
    if (!q) return { kind: "not_found" };
    const had = demoQuoteBooking(q.ownerId, q.id);
    if (had) return { kind: "booked", token: had.token, id: had.id, again: true };
    if (q.cancelledAt) return { kind: "cancelled" };
    if (Date.parse(q.validUntil) <= Date.now() || Date.parse(q.startsAt) <= Date.now()) return { kind: "ended" };
    const business = await getBusiness({ id: q.ownerId });
    if (!business) return { kind: "not_found" };
    if (demoQuoteTaken(q.ownerId, business, q)) return { kind: "taken" };
    // A pretend deposit, paid online.
    const b = demoBookQuote(q.ownerId, business, { ...q, detail: detailOf(q) }, { kobo: q.depositKobo });
    return b ? { kind: "booked", ...b } : { kind: "not_found" };
  }
  const { data, error } = await adminClient().rpc("accept_quote", { p_token: token, p_mode: paystackMode() ?? "", p_email: email });
  if (error || !data) return { kind: "error" };
  return data as AcceptResult;
}
