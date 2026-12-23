import "server-only";

// Team pay (docs/TEAM_PAY.md). Real businesses: 20261231830000_team_pay.sql, owners only. The demo: in memory.

import { randomBytes } from "node:crypto";
import { getBookingPeople, getBookings } from "./bookings-data";
import { isDbId, memberBusinessId } from "./data";
import { addExpense, getLedger, removeExpense, tagExpense } from "./ledger-data";
import { getPackages } from "./packages-data";
import { createClient } from "./supabase/server";
import { TEAM_PAY_DAYS, teamPay, type Payout, type PayRule, type PersonPay, type TeamPayBook } from "./team-pay";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;
interface DemoPay {
  rules: Record<string, PayRule>;
  payouts: (Payout & { jobIds: string[]; expenseId?: string })[];
}
const store: Map<string, DemoPay> = ((globalThis as { __tikkaTeamPay?: Map<string, DemoPay> }).__tikkaTeamPay ??= new Map());
function demoOf(id: string): DemoPay {
  let d = store.get(id);
  if (!d) store.set(id, (d = { rules: {}, payouts: [] }));
  return d;
}

async function key(user: Owner): Promise<string | null> {
  return user.role === "owner" ? memberBusinessId(user) : null;
}

async function getBook(user: Owner): Promise<TeamPayBook> {
  const k = await key(user);
  if (!k) return { people: [], paidJobs: [], payouts: [] };
  if (!isDbId(k)) {
    const d = demoOf(k);
    return {
      people: (await getBookingPeople(user)).map((p) => ({ ...p, pay: d.rules[p.id] })),
      paidJobs: d.payouts.flatMap((x) => x.jobIds),
      payouts: d.payouts.map(({ id, personId, name, at, kobo, jobs, spent }) => ({ id, personId, name, at, kobo, jobs, spent })).reverse(),
    };
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("team_pay", { p_business: k });
  if (error) throw new Error(error.message);
  const r = data as { people: Record<string, unknown>[]; paid: string[]; payouts: Record<string, unknown>[] };
  return {
    people: r.people.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      userId: (p.user_id as string | null) ?? undefined,
      removed: p.removed === true,
      pay: p.kind === "share" ? { kind: "share", percent: Number(p.percent) } : p.kind === "job" ? { kind: "job", kobo: Number(p.kobo) } : undefined,
    })),
    paidJobs: r.paid,
    payouts: r.payouts.map((x) => ({ id: String(x.id), personId: String(x.person_id), name: String(x.name), at: String(x.at), kobo: Number(x.kobo), jobs: Number(x.jobs), spent: x.spent === true })),
  };
}

/** Everyone's jobs and what they're owed now, and the payments so far. Owners only. */
export async function getTeamPay(user: Owner, b: Business): Promise<{ people: PersonPay[]; payouts: Payout[] }> {
  const now = Date.now();
  const [book, bookings, ledger, packages] = await Promise.all([
    getBook(user),
    getBookings(user, new Date(now - TEAM_PAY_DAYS * 86_400_000), new Date(now + 86_400_000)),
    getLedger(user),
    getPackages(user, b).catch(() => ({ offers: [], sold: [] })),
  ]);
  return { people: teamPay(book, bookings, ledger.sales, packages.sold, user.id), payouts: book.payouts };
}

export async function setPersonPay(user: Owner, personId: string, rule: PayRule | null): Promise<string> {
  const k = await key(user);
  if (!k) return "no_access";
  if (!isDbId(k)) {
    if (!(await getBookingPeople(user)).some((p) => p.id === personId)) return "not_found";
    const d = demoOf(k);
    if (rule) d.rules[personId] = rule;
    else delete d.rules[personId];
    return "saved";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_person_pay", { p_business: k, p_person: personId, p_kind: rule?.kind ?? null, p_value: rule ? (rule.kind === "share" ? rule.percent : rule.kobo) : null });
  return error || !data ? "error" : String(data);
}

export async function payPerson(user: Owner, x: PersonPay, kobo: number, spent: boolean): Promise<string> {
  const k = await key(user);
  if (!k) return "no_access";
  if (!isDbId(k)) {
    const d = demoOf(k);
    let expenseId: string | undefined;
    if (spent && (await addExpense(user, { kind: "Helper", naira: kobo / 100 }, new Date()))) expenseId = tagExpense(user, x.person.name);
    d.payouts.push({ id: `pay_${randomBytes(5).toString("hex")}`, personId: x.person.id, name: x.person.name, at: new Date().toISOString(), kobo, jobs: x.ready.length, spent, jobIds: x.ready.map((j) => j.bookingId), expenseId });
    return "paid";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("pay_person", { p_business: k, p_person: x.person.id, p_jobs: x.ready.map((j) => ({ id: j.bookingId, kobo: j.earnKobo })), p_kobo: kobo, p_spent: spent });
  return error || !data ? "error" : String((data as { kind: string }).kind);
}

export async function undoTeamPay(user: Owner, payoutId: string): Promise<boolean> {
  const k = await key(user);
  if (!k) return false;
  if (!isDbId(k)) {
    const d = demoOf(k);
    const i = d.payouts.findIndex((p) => p.id === payoutId);
    if (i < 0) return false;
    const [p] = d.payouts.splice(i, 1);
    if (p.expenseId) await removeExpense(user, "once", p.expenseId);
    return true;
  }
  if (!isDbId(payoutId)) return false;
  const sb = await createClient();
  const { data, error } = await sb.rpc("undo_team_pay", { p_business: k, p_payout: payoutId });
  return !error && data === true;
}
