import "server-only";

// Vendor circle's data (lib/circle.ts has the rules). Real businesses go through my_circle(),
// save_circle_member(), add_to_team(), pay_team_member() and the rest (owner only), and team_job() /
// answer_team_job() (server only); supabase/migrations/20261231850000_vendor_circle.sql. The demo keeps
// it in memory; connecting a business needs a real one.

import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { demoQuoteBooking, getBookings } from "./bookings-data";
import { jobStart, type CircleMember, type TeamJob } from "./circle";
import { demoCircle, demoCircleLink, demoCircleLinks, newDemoRow } from "./circle-demo";
import { getBusiness, getBusinessBySlug, isDbId } from "./data";
import { addExpense, removeExpense, tagExpense } from "./ledger-data";
import { demoQuotes, demoStatus, type DemoQuote } from "./quotes-data";
import { demoAllowed } from "./session";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role">;
type Biz = Pick<Business, "id">;

/* ------------------------------------------------------------ the circle */

export async function getCircle(user: Owner, b: Biz): Promise<CircleMember[]> {
  if (user.role !== "owner") return [];
  if (!isDbId(b.id)) {
    await connection();
    return demoCircle(user.id).filter((m) => !m.removed).map(({ id, name, does, phone, onTikka, joinedAt }) => ({ id, name, does, phone, onTikka, joinedAt }));
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_circle", { p_business: b.id });
  if (error || !Array.isArray(data)) return [];
  return (data as { id: string; name: string; does: string; phone: string; on_tikka: boolean; joined_at?: string | null }[]).map((m) => ({ id: m.id, name: m.name, does: m.does, phone: m.phone, onTikka: m.on_tikka, joinedAt: m.joined_at ?? undefined }));
}

export type MemberResult = { kind: string; id?: string; name?: string };

/** The action has cleaned the name, what they do and the number. */
export async function saveCircleMember(user: Owner, b: Biz, id: string | null, m: { name: string; does: string; phone: string }): Promise<MemberResult> {
  if (user.role !== "owner") return { kind: "not_found" };
  if (!isDbId(b.id)) {
    const c = demoCircle(user.id);
    const same = c.find((x) => !x.removed && x.phone === m.phone && x.id !== id);
    if (same) return { kind: "already", name: same.name };
    if (id) {
      const had = c.find((x) => x.id === id && !x.removed);
      if (!had) return { kind: "not_found" };
      Object.assign(had, m);
      return { kind: "saved", id };
    }
    const made = { id: `cm_${randomBytes(6).toString("hex")}`, ...m, onTikka: false };
    c.push(made);
    return { kind: "saved", id: made.id };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_circle_member", { p_business: b.id, p_id: id, p_name: m.name, p_does: m.does, p_phone: m.phone });
  return error || !data ? { kind: "error" } : (data as MemberResult);
}

export async function removeCircleMember(user: Owner, b: Biz, id: string): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(b.id)) {
    const m = demoCircle(user.id).find((x) => x.id === id);
    if (m) m.removed = true;
    return !!m;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("remove_circle_member", { p_business: b.id, p_id: id });
  return !error && data === true;
}

/* ------------------------------------------------------------ the circle's own link (20261231880000_circle_link.sql) */

/** The owner's link, made the first time. Null without Tikka Plus. `fresh`: a new one, so the old stops working. */
export async function getCircleLink(user: Owner, b: Biz, fresh = false): Promise<string | null> {
  if (user.role !== "owner") return null;
  if (!isDbId(b.id)) {
    await connection();
    return demoCircleLink(user.id, fresh);
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("circle_link", { p_business: b.id, p_new: fresh });
  return error || typeof data !== "string" ? null : data;
}

/** What the link opens to: whose circle, and whether anyone can still join. */
export async function getCircleInvite(token: string): Promise<{ lead: Business; open: boolean; ref?: string } | null> {
  await connection();
  if (!TOKEN.test(token)) return null;
  if (token.startsWith("demo-")) {
    const owner = demoAllowed ? demoCircleLinks.get(token) : undefined;
    const lead = owner ? await getBusiness({ id: owner }) : null;
    return lead ? { lead, open: true } : null;
  }
  const { data, error } = await adminClient().rpc("circle_invite", { p_token: token });
  if (error || !data) return null;
  const v = data as { slug: string; ref: string | null; open: boolean };
  const found = await getBusinessBySlug(v.slug);
  return found ? { lead: found.business, open: v.open === true, ref: v.ref ?? undefined } : null;
}

/** The route has cleaned the name, what they do and the number. A number already in answers "joined" too, without an id. */
export async function joinCircle(token: string, m: { name: string; does: string; phone: string }, viewer: Biz | null): Promise<{ kind: string; id?: string }> {
  if (!TOKEN.test(token)) return { kind: "not_found" };
  if (token.startsWith("demo-")) {
    const owner = demoAllowed ? demoCircleLinks.get(token) : undefined;
    if (!owner) return { kind: "not_found" };
    const c = demoCircle(owner);
    if (c.some((x) => !x.removed && x.phone === m.phone)) return { kind: "joined" };
    const id = `cm_${randomBytes(6).toString("hex")}`;
    c.push({ id, ...m, onTikka: false, joinedAt: new Date().toISOString() });
    return { kind: "joined", id };
  }
  const { data, error } = await adminClient().rpc("join_circle", { p_token: token, p_name: m.name, p_does: m.does, p_phone: m.phone, p_viewer: viewer && isDbId(viewer.id) ? viewer.id : null });
  return error || !data ? { kind: "error" } : (data as { kind: string; id?: string });
}

/* ------------------------------------------------------------ the team on a job */

function demoRow(user: Owner, rowId: string) {
  for (const q of demoQuotes.values()) {
    const row = q.ownerId === user.id ? q.rows.find((r) => r.id === rowId && !r.removed) : undefined;
    if (row) return { q, row };
  }
  return null;
}

export async function markTeamSent(user: Owner, b: Biz, rowId: string, what: "ask" | "told"): Promise<void> {
  if (user.role !== "owner") return;
  if (!isDbId(b.id)) {
    const r = demoRow(user, rowId)?.row;
    if (r) r[what === "ask" ? "askedAt" : "toldAt"] = new Date().toISOString();
    return;
  }
  const sb = await createClient();
  await sb.rpc("mark_team_sent", { p_business: b.id, p_row: rowId, p_what: what });
}

export async function addToTeam(user: Owner, b: Biz, quoteId: string, memberId: string, kobo: number, replaces: string | null): Promise<string> {
  if (user.role !== "owner") return "not_found";
  if (!isDbId(b.id)) {
    const q = demoQuotes.get(quoteId);
    const m = demoCircle(user.id).find((x) => x.id === memberId && !x.removed);
    if (!q || q.ownerId !== user.id || !m) return "not_found";
    const rest = q.rows.filter((r) => !r.removed && r.id !== replaces);
    if (rest.some((r) => r.memberId === m.id)) return "already";
    if (kobo < 100) return "bad_amount";
    if (rest.reduce((n, r) => n + r.kobo, 0) + kobo > q.totalKobo) return "too_much";
    q.rows = q.rows.map((r) => (r.id === replaces ? { ...r, removed: true } : r));
    q.rows.push(newDemoRow(m, kobo));
    return "added";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("add_to_team", { p_business: b.id, p_quote: quoteId, p_member: memberId, p_kobo: kobo, p_replaces: replaces });
  return error || !data ? "error" : String(data);
}

export async function removeFromTeam(user: Owner, b: Biz, rowId: string): Promise<string> {
  if (user.role !== "owner") return "not_found";
  if (!isDbId(b.id)) {
    const r = demoRow(user, rowId)?.row;
    if (!r) return "not_found";
    if (r.paidAt) return "team_paid";
    r.removed = true;
    return "removed";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("remove_from_team", { p_business: b.id, p_row: rowId });
  return error || !data ? "error" : String(data);
}

/** "I've paid them": on Money as spent, with their name; undoing takes it away. */
export async function payTeamMember(user: Owner, b: Biz, rowId: string, paid: boolean): Promise<string> {
  if (user.role !== "owner") return "not_found";
  if (!isDbId(b.id)) {
    const found = demoRow(user, rowId);
    if (!found) return "not_found";
    const { q, row } = found;
    if (!paid) {
      if (row.expenseId) await removeExpense(user, "once", row.expenseId);
      row.expenseId = undefined;
      row.paidAt = undefined;
      return "unpaid";
    }
    if (row.paidAt) return "paid";
    if (row.answer !== "in") return "not_in";
    if (demoStatus(q).status !== "booked") return "not_booked";
    if (await addExpense(user, { kind: "Helper", naira: row.kobo / 100 }, new Date())) row.expenseId = tagExpense(user, row.name);
    row.paidAt = new Date().toISOString();
    return "paid";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("pay_team_member", { p_business: b.id, p_row: rowId, p_paid: paid });
  return error || !data ? "error" : String(data);
}

/* ------------------------------------------------------------ the person's own link */

const TOKEN = /^[\w-]{10,60}$/;

async function demoJobStart(q: DemoQuote): Promise<string> {
  const had = demoQuoteBooking(q.ownerId, q.id);
  if (!had) return q.startsAt;
  const list = await getBookings({ id: q.ownerId, role: "owner" }, new Date(Date.now() - 400 * 86_400_000), new Date(Date.now() + 1100 * 86_400_000));
  return list.find((x) => x.id === had.id)?.startsAt ?? q.startsAt;
}

/** Their job, with the lead's business. `viewer`: the signed-in owner's business, for "Put it on my calendar". */
export async function getTeamJob(token: string, viewer: Biz | null): Promise<{ job: TeamJob; lead: Business } | null> {
  await connection();
  if (!TOKEN.test(token)) return null;
  if (token.startsWith("demo-")) {
    const q = demoAllowed ? [...demoQuotes.values()].find((x) => x.rows.some((r) => r.token === token)) : undefined;
    const lead = q ? await getBusiness({ id: q.ownerId }) : null;
    if (!q || !lead) return null;
    const r = q.rows.find((x) => x.token === token)!;
    const status = demoStatus(q).status;
    const startsAt = jobStart({ startsAt: await demoJobStart(q) });
    return {
      lead,
      job: {
        id: r.id, token, name: r.name, does: r.does, kobo: r.kobo, startsAt, wholeDay: q.wholeDay, minutes: q.minutes, place: q.place,
        answer: r.answer && (r.paidAt || r.answerFor === startsAt) ? r.answer : undefined, removed: !!r.removed, paidAt: r.paidAt,
        job: status === "booked" ? "booked" : status === "waiting" || status === "paying" ? "waiting" : "off", past: Date.parse(startsAt) < Date.now(),
        mine: false, connected: false, canConnect: false, inMoney: false, clashes: 0,
      },
    };
  }
  const { data, error } = await adminClient().rpc("team_job", { p_token: token, p_viewer: viewer && isDbId(viewer.id) ? viewer.id : null });
  if (error || !data) return null;
  const j = data as Record<string, unknown>;
  const found = await getBusinessBySlug(String(j.slug));
  if (!found) return null;
  return {
    lead: found.business,
    job: {
      id: String(j.id), token, name: String(j.name), does: String(j.does), kobo: Number(j.kobo), startsAt: String(j.starts_at), wholeDay: j.whole_day === true,
      minutes: Number(j.minutes), place: (j.place as string | null) ?? undefined, answer: (j.answer as "in" | "out" | null) ?? undefined, removed: j.removed === true,
      paidAt: (j.paid_at as string | null) ?? undefined, job: j.job as TeamJob["job"], past: j.past === true, mine: j.mine === true, connected: j.connected === true,
      canConnect: j.can_connect === true, inMoney: j.in_money === true, clashes: Number(j.clashes ?? 0), ref: (j.ref as string | null) ?? undefined,
    },
  };
}

export async function answerTeamJob(token: string, yes: boolean): Promise<{ kind: string; id?: string }> {
  if (!TOKEN.test(token)) return { kind: "not_found" };
  if (token.startsWith("demo-")) {
    const found = await getTeamJob(token, null);
    const q = [...demoQuotes.values()].find((x) => x.rows.some((r) => r.token === token));
    if (!found || !q) return { kind: "not_found" };
    const { job } = found;
    if (job.removed) return { kind: "removed" };
    if (job.paidAt) return { kind: "paid" };
    if (job.job === "off") return { kind: "off" };
    if (job.past) return { kind: "past" };
    const row = q.rows.find((r) => r.token === token)!;
    const answer = yes ? "in" : "out";
    if (job.answer === answer) return { kind: "same" };
    Object.assign(row, { answer, answerFor: job.startsAt, askedAt: row.askedAt ?? new Date().toISOString(), toldAt: undefined });
    return { kind: "answered", id: row.id };
  }
  const { data, error } = await adminClient().rpc("answer_team_job", { p_token: token, p_in: yes });
  return error || !data ? { kind: "error" } : (data as { kind: string; id?: string });
}

/** The signed-in owner: this link is mine (or stop it). Real businesses only. */
export async function connectTeamJob(user: Owner, b: Biz, token: string, on: boolean): Promise<boolean> {
  if (user.role !== "owner" || !isDbId(b.id) || !TOKEN.test(token)) return false;
  const sb = await createClient();
  const { data, error } = await sb.rpc("connect_team_job", { p_business: b.id, p_token: token, p_on: on });
  return !error && data === "done";
}

export async function teamPayToMoney(user: Owner, b: Biz, token: string): Promise<boolean> {
  if (user.role !== "owner" || !isDbId(b.id) || !TOKEN.test(token)) return false;
  const sb = await createClient();
  const { data, error } = await sb.rpc("team_pay_to_money", { p_business: b.id, p_token: token });
  return !error && data === "done";
}
