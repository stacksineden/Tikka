"use server";

import { revalidatePath } from "next/cache";
import { addToTeam, connectTeamJob, getCircleLink, markTeamSent, payTeamMember, removeCircleMember, removeFromTeam, saveCircleMember, teamPayToMoney } from "@/lib/circle-data";
import { PHONE_HINT } from "@/lib/phone";
import { CIRCLE_LIMITS } from "@/lib/circle";
import { phoneKey } from "@/lib/clients";
import { getBusiness } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";

// Vendor circle, Bring a team (lib/circle.ts). Owners only; the database checks it again, and Tikka Plus.

type Result = { ok: true; id?: string } | { ok: false; error: string };
const PROBLEM: Record<string, string> = {
  needs_plus: "Your circle is part of Tikka Plus.",
  bad_name: "Type their name.",
  bad_does: "Say what they do, like Gele.",
  bad_phone: PHONE_HINT,
  bad_amount: "Type what they get.",
  too_much: "That's more than your customer is paying for the whole job.",
  full: "That's as many as fit. Remove someone first.",
  already: "They're already on this job.",
  team_paid: "You've marked them as paid. Undo that first.",
  not_in: "They haven't said yes yet.",
  not_booked: "The job isn't booked yet.",
  not_found: "That's changed. Refresh and try again.",
};
const fail = (kind: string): Result => ({ ok: false, error: PROBLEM[kind] ?? "That didn't work. Try again." });

async function me() {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  return user && b ? { user, b } : null;
}
function refresh() {
  for (const p of ["/app/quotes", "/app/circle", "/app/money", "/app"]) revalidatePath(p, p === "/app/quotes" ? "layout" : "page");
}
const clean = (s: unknown, max: number) => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

export async function saveMemberAction(id: string | null, m: { name: string; does: string; phone: string }): Promise<Result> {
  const x = await me();
  if (!x) return fail("");
  const name = clean(m.name, CIRCLE_LIMITS.name);
  const does = clean(m.does, CIRCLE_LIMITS.does);
  const phone = phoneKey(String(m.phone ?? ""));
  if (name.length < 2) return fail("bad_name");
  if (does.length < 2) return fail("bad_does");
  if (!phone) return fail("bad_phone");
  const r = await saveCircleMember(x.user, x.b, id, { name, does, phone });
  if (r.kind === "already") return { ok: false, error: `That number is already in your circle as ${r.name}.` };
  if (r.kind !== "saved") return fail(r.kind);
  refresh();
  return { ok: true, id: r.id };
}

export async function removeMemberAction(id: string): Promise<Result> {
  const x = await me();
  if (!x || !(await removeCircleMember(x.user, x.b, String(id)))) return fail("");
  refresh();
  return { ok: true };
}

/** A new link; the old one stops working. People already in stay. */
export async function newCircleLinkAction(): Promise<Result> {
  const x = await me();
  if (!x) return fail("");
  if (!(await getCircleLink(x.user, x.b, true))) return fail("needs_plus");
  refresh();
  return { ok: true };
}

export async function teamSentAction(rowId: string, what: "ask" | "told"): Promise<void> {
  const x = await me();
  if (!x) return;
  await markTeamSent(x.user, x.b, String(rowId), what === "told" ? "told" : "ask");
  refresh();
}

export async function addToTeamAction(quoteId: string, memberId: string, naira: number, replaces: string | null): Promise<Result> {
  const x = await me();
  if (!x) return fail("");
  const n = Math.round(Number(naira));
  if (!(n >= 1 && n <= 10_000_000)) return fail("bad_amount");
  const r = await addToTeam(x.user, x.b, String(quoteId), String(memberId), n * 100, replaces ? String(replaces) : null);
  if (r !== "added") return fail(r);
  refresh();
  return { ok: true };
}

export async function removeFromTeamAction(rowId: string): Promise<Result> {
  const x = await me();
  if (!x) return fail("");
  const r = await removeFromTeam(x.user, x.b, String(rowId));
  if (r !== "removed") return fail(r);
  refresh();
  return { ok: true };
}

export async function payTeamAction(rowId: string, paid: boolean): Promise<Result> {
  const x = await me();
  if (!x) return fail("");
  const r = await payTeamMember(x.user, x.b, String(rowId), paid === true);
  if (r !== "paid" && r !== "unpaid") return fail(r);
  refresh();
  return { ok: true };
}

/** On someone's own link, signed in to their own business. */
export async function connectJobAction(token: string, on: boolean): Promise<Result> {
  const x = await me();
  if (!x || !(await connectTeamJob(x.user, x.b, String(token), on === true))) return fail("");
  revalidatePath("/app/bookings");
  revalidatePath(`/job/${token}`);
  return { ok: true };
}

export async function jobToMoneyAction(token: string): Promise<Result> {
  const x = await me();
  if (!x || !(await teamPayToMoney(x.user, x.b, String(token)))) return fail("");
  revalidatePath("/app/money");
  revalidatePath(`/job/${token}`);
  return { ok: true };
}
