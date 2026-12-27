"use server";

// Birthdays (lib/birthdays.ts). Owners only: the database checks again for real businesses.

import { revalidatePath } from "next/cache";
import { birthdayOk, dayMonth, type BirthdayGift } from "@/lib/birthdays";
import { saveBirthdayProgram, saveClientBirthday, setBirthdayRewardOff, setBirthdaysOn } from "@/lib/birthdays-data";
import { phoneKey } from "@/lib/clients";
import { getBusiness } from "@/lib/data";
import type { LoyaltyReward } from "@/lib/loyalty";
import { applyRewards } from "@/lib/loyalty-data";
import { getOwnerUser } from "@/lib/session";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const FAILED = { ok: false as const, error: "That didn't save. Try again." };

async function owner() {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  return user && b ? { user, b } : null;
}
const done = (message?: string): Result => {
  revalidatePath("/app", "layout");
  return { ok: true, message };
};

export async function saveBirthdaysAction(input: { kind: string; text?: string; naira?: number; days: number; on: boolean }): Promise<Result> {
  const o = await owner();
  if (!o) return FAILED;
  const reward: LoyaltyReward = input.kind === "amount" ? { kind: "amount", kobo: Math.round(Number(input.naira) || 0) * 100 } : { kind: "own", text: String(input.text ?? "") };
  const r = await saveBirthdayProgram(o.user, o.b, { reward, days: Number(input.days) as BirthdayGift["days"] }, input.on === true);
  if (r === "bad_reward") return { ok: false, error: input.kind === "amount" ? "Money off is ₦100 or more." : "Say what they get, like Free lashes with your birthday glam." };
  return r === "saved" ? done() : FAILED;
}

export async function setBirthdaysOnAction(on: boolean): Promise<Result> {
  const o = await owner();
  return o && (await setBirthdaysOn(o.user, o.b, on === true)) ? done() : FAILED;
}

/** "When is Ada's birthday?" after a payment on Today. */
export async function saveClientBirthdayAction(phone: string, birthday: string): Promise<Result> {
  const o = await owner();
  const p = phoneKey(phone);
  if (!birthdayOk(birthday)) return { ok: false, error: "Pick the day and the month." };
  return o && p && (await saveClientBirthday(o.user, o.b, p, birthday)) ? done(dayMonth(birthday)) : FAILED;
}

/** Take one person's birthday reward away, or give it back. */
export async function birthdayRewardOffAction(phone: string, off: boolean): Promise<Result> {
  const o = await owner();
  const p = phoneKey(phone);
  return o && p && (await setBirthdayRewardOff(o.user, o.b, p, off === true)) ? done() : FAILED;
}

/** "They got it": a reward given on a visit already paid for (Take payment marks the rest). */
export async function gaveBirthdayAction(phone: string, year: number, bookingId?: string): Promise<Result> {
  const o = await owner();
  if (!o) return FAILED;
  const r = await applyRewards(o.user, o.b, phone, [{ slot: "birthday", card: Number(year) }], 0, bookingId);
  return r.labels.length ? done(r.labels[0]) : FAILED;
}
