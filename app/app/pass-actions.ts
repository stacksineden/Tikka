"use server";

import { revalidatePath } from "next/cache";
import { getBusiness } from "@/lib/data";
import { MAX_SHARE } from "@/lib/pass-job";
import { cancelPass, markPassSent, passToMoney, settlePass, startPass } from "@/lib/pass-job-data";
import { getOwnerUser } from "@/lib/session";

// Pass a job (lib/pass-job.ts). Owners only; the database checks it again, and Tikka Plus.

type Result = { ok: true } | { ok: false; error: string };
const PROBLEM: Record<string, string> = {
  needs_plus: "Passing a job is part of Tikka Plus.",
  not_booked: "This booking can't be passed any more.",
  no_phone: "Add your client's number to this booking first, so they can agree.",
  no_price: "Add the price first: More, then Change total.",
  tikka: "They booked this with their Tikka, so it can only be used with you.",
  package: "It's already paid, one of their prepaid visits, so it can only be used with you.",
  has_team: "Your circle is already on this job. Take them off first.",
  bad_percent: `Your share can be 0 to ${MAX_SHARE}%.`,
  same_person: "That's your client's own number.",
  not_found: "That's changed. Refresh and try again.",
};
const fail = (kind: string): Result => ({ ok: false, error: PROBLEM[kind] ?? "That didn't work. Try again." });

async function me() {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  return user && b ? { user, b } : null;
}
function refresh() {
  for (const p of ["/app/bookings", "/app/money", "/app", "/app/circle"]) revalidatePath(p, p === "/app/bookings" ? "layout" : "page");
}

export async function startPassAction(bookingId: string, memberId: string, percent: number): Promise<Result> {
  const x = await me();
  if (!x) return fail("");
  const r = await startPass(x.user, x.b, String(bookingId), String(memberId), Math.round(Number(percent)));
  if (r !== "started") return fail(r);
  refresh();
  return { ok: true };
}

export async function passSentAction(id: string, what: "ask" | "customer"): Promise<void> {
  const x = await me();
  if (!x) return;
  await markPassSent(x.user, x.b, String(id), what === "customer" ? "customer" : "ask");
  refresh();
}

export async function cancelPassAction(id: string): Promise<Result> {
  const x = await me();
  if (!x || !(await cancelPass(x.user, x.b, String(id)))) return fail("not_found");
  refresh();
  return { ok: true };
}

export async function settlePassAction(id: string, done: boolean): Promise<Result> {
  const x = await me();
  if (!x) return fail("");
  const r = await settlePass(x.user, x.b, String(id), done === true);
  if (r !== "settled" && r !== "open") return fail(r);
  refresh();
  return { ok: true };
}

/** The new person, signed in to their own business. */
export async function passToMoneyAction(token: string): Promise<Result> {
  const x = await me();
  if (!x || !(await passToMoney(x.user, x.b, String(token)))) return fail("");
  revalidatePath("/app/money");
  revalidatePath(`/job/${token}`);
  return { ok: true };
}
