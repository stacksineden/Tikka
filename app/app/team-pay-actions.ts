"use server";

import { revalidatePath } from "next/cache";
import { getBusiness } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";
import type { PayRule } from "@/lib/team-pay";
import { getTeamPay, payPerson, setPersonPay, undoTeamPay } from "@/lib/team-pay-data";

// Team pay (docs/TEAM_PAY.md). Owners only; the database checks it again, and Tikka Plus. What a job is
// worth is worked out here again, never taken from the browser.

type Result = { ok: true } | { ok: false; error: string };
const PROBLEM: Record<string, string> = {
  needs_plus: "Team pay is part of Tikka Plus.",
  bad_pay: "Check the amount.",
  bad_amount: "Check the amount.",
  not_found: "They're not on your list any more. Refresh and try again.",
  changed: "Their jobs have just changed. Check the new amount and try again.",
};
const fail = (kind: string): Result => ({ ok: false, error: PROBLEM[kind] ?? "That didn't work. Try again." });

function refresh() {
  for (const p of ["/app/team-pay", "/app/money"]) revalidatePath(p);
}

export async function setPayAction(personId: string, kind: "share" | "job" | null, value: number): Promise<Result> {
  const user = await getOwnerUser();
  if (!user) return fail("");
  const n = Math.round(Number(value));
  let rule: PayRule | null = null;
  if (kind === "share") {
    if (!(n >= 1 && n <= 100)) return fail("bad_pay");
    rule = { kind, percent: n };
  } else if (kind === "job") {
    if (!(n >= 1 && n <= 10_000_000)) return fail("bad_pay");
    rule = { kind, kobo: n * 100 };
  } else if (kind !== null) return fail("bad_pay");
  const r = await setPersonPay(user, String(personId), rule);
  if (r !== "saved") return fail(r);
  refresh();
  return { ok: true };
}

/** `jobs`: the bookings the owner saw. If they're not exactly what's owed now, nothing is saved. */
export async function payPersonAction(personId: string, jobs: string[], naira: number, spent: boolean): Promise<Result> {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  if (!user || !b) return fail("");
  const n = Math.round(Number(naira));
  if (!(n >= 1 && n <= 10_000_000)) return fail("bad_amount");
  const x = (await getTeamPay(user, b)).people.find((p) => p.person.id === personId);
  if (!x?.person.pay) return fail("not_found");
  const seen = new Set(Array.isArray(jobs) ? jobs : []);
  if (!x.ready.length || seen.size !== x.ready.length || !x.ready.every((j) => seen.has(j.bookingId))) {
    refresh();
    return fail("changed");
  }
  const r = await payPerson(user, x, n * 100, spent === true);
  if (r !== "paid") return fail(r);
  refresh();
  return { ok: true };
}

export async function undoPayAction(payoutId: string): Promise<Result> {
  const user = await getOwnerUser();
  if (!user || !(await undoTeamPay(user, String(payoutId)))) return fail("");
  refresh();
  return { ok: true };
}
