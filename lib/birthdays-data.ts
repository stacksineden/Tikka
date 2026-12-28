import "server-only";

// Birthdays' data (lib/birthdays.ts has the rules; supabase/migrations/20261231980000_birthdays.sql).
// The owner's reward is read with the other rewards (getLoyalty().birthday); each person's birthday is
// on their client note. Real businesses go through the database's functions; the demo is in memory.

import { BIRTHDAY_WINDOWS, birthdayOk, toGift, type BirthdayGift, type BirthdayProgram } from "./birthdays";
import { passPhone } from "./bookings-data";
import { demoNotes, getClients } from "./clients-data";
import { getBusinessBySlug, isDbId } from "./data";
import { demoOf } from "./loyalty-data";
import type { LoyaltyReward } from "./loyalty";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;

/** Money off or their own words, tidied; null when it isn't one. */
function clean(r: LoyaltyReward): LoyaltyReward | null {
  if (r.kind === "amount") return Number.isInteger(r.kobo) && r.kobo >= 10_000 && r.kobo <= 100_000_000 ? { kind: "amount", kobo: r.kobo } : null;
  if (r.kind !== "own") return null;
  const text = r.text.trim().replace(/\s+/g, " ").slice(0, 40);
  return text.length >= 3 ? { kind: "own", text } : null;
}

export async function saveBirthdayProgram(user: Owner, b: Business, gift: BirthdayGift, on: boolean): Promise<"saved" | "bad_reward" | "error"> {
  const reward = clean(gift.reward);
  if (user.role !== "owner" || !BIRTHDAY_WINDOWS.some((w) => w.days === gift.days)) return "error";
  if (!reward) return "bad_reward";
  if (!isDbId(b.id)) {
    const s = demoOf(user.id);
    s.birthday = { reward, days: gift.days, on, startedAt: s.birthday?.startedAt ?? new Date().toISOString() };
    return "saved";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_birthday_program", { p_business: b.id, p_reward: reward, p_days: gift.days, p_on: on });
  const kind = (data as { kind?: string } | null)?.kind;
  return error ? "error" : kind === "saved" || kind === "bad_reward" ? kind : "error";
}

export async function setBirthdaysOn(user: Owner, b: Business, on: boolean): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(b.id)) {
    const s = demoOf(user.id);
    if (!s.birthday) return false;
    s.birthday = { ...s.birthday, on };
    return true;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_birthdays_on", { p_business: b.id, p_on: on });
  return !error && data === true;
}

/** Only the birthday (asked after a payment on Today); their notes stay as they are. */
export async function saveClientBirthday(user: Owner, b: Business, phone: string, birthday: string): Promise<boolean> {
  if (user.role !== "owner" || !birthdayOk(birthday)) return false;
  if (!isDbId(b.id)) {
    const n = demoNotes(user.id);
    n[phone] = { ...n[phone], birthday };
    return true;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_client_birthday", { p_business: b.id, p_phone: phone, p_birthday: birthday });
  return !error && data === true;
}

export async function setBirthdayRewardOff(user: Owner, b: Business, phone: string, off: boolean): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(b.id)) {
    const n = demoNotes(user.id);
    if (!n[phone]?.birthday) return false;
    n[phone] = { ...n[phone], birthdayOff: off || undefined };
    return true;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_birthday_reward_off", { p_business: b.id, p_phone: phone, p_off: off });
  return !error && data === true;
}

/* ------------------------------------------------------------------ the link (no sign-in) */

/** What a business's birthday link offers now; gift null when it's off. Null: no such business. */
export async function birthdayPage(slug: string): Promise<{ business: Business; ownerId: string; gift: BirthdayGift | null } | null> {
  const found = await getBusinessBySlug(slug);
  if (!found) return null;
  return { ...found, gift: await offerOf(found.business.id, found.ownerId) };
}

async function offerOf(businessId: string, ownerId: string): Promise<BirthdayGift | null> {
  if (!isDbId(businessId)) {
    const p: BirthdayProgram | null | undefined = demoOf(ownerId).birthday;
    return p?.on ? { reward: p.reward, days: p.days } : null;
  }
  try {
    const { data } = await adminClient().rpc("birthday_offer", { p_business: businessId });
    return toGift(data) ?? null;
  } catch {
    return null;
  }
}

export type JoinResult = { kind: "saved"; gift: BirthdayGift } | { kind: "closed" | "bad_name" | "bad_phone" | "bad_birthday" | "error" };

/**
 * Someone adds their birthday. The answer never says whether the number is a customer already, and
 * nothing the business has saved is changed (join_birthday()).
 */
export async function joinBirthday(at: { businessId: string; ownerId: string }, p: { name: string; phone: string; birthday: string }): Promise<JoinResult> {
  if (!birthdayOk(p.birthday)) return { kind: "bad_birthday" };
  if (!isDbId(at.businessId)) {
    const gift = await offerOf(at.businessId, at.ownerId);
    if (!gift) return { kind: "closed" };
    const n = demoNotes(at.ownerId);
    const known = (await getClients({ id: at.ownerId, role: "owner" })).some((c) => c.phone === p.phone);
    const now = new Date().toISOString();
    const was = n[p.phone];
    const soon = !!was?.birthdayJoinedAt && Date.now() - new Date(was.birthdayJoinedAt).getTime() < 300 * 86_400_000;
    n[p.phone] = {
      ...was,
      name: was?.name ?? (known ? undefined : p.name),
      birthday: was?.birthday ?? p.birthday,
      birthdayPromise: soon ? was.birthdayPromise : gift,
      birthdayJoinedAt: soon ? was.birthdayJoinedAt : now,
      birthdayLinkAt: was?.birthdayLinkAt ?? (known ? undefined : now),
    };
    return { kind: "saved", gift };
  }
  const { data, error } = await adminClient().rpc("join_birthday", { p_business: at.businessId, p_name: p.name, p_phone: p.phone, p_birthday: p.birthday });
  const d = data as { kind: string; offer?: unknown } | null;
  if (error || !d) return { kind: "error" };
  const gift = toGift(d.offer);
  if (d.kind === "saved" && gift) return { kind: "saved", gift };
  return { kind: d.kind === "closed" || d.kind === "bad_name" || d.kind === "bad_phone" || d.kind === "bad_birthday" ? d.kind : "error" };
}

/* ------------------------------------------------------------------ the booking pass */

/** The small box on a booking pass: the reward, or null when it's off or their birthday is known. */
export async function passBirthdayAsk(token: string): Promise<BirthdayGift | null> {
  const p = await passPhone(token);
  if (!p) return null;
  const gift = await offerOf(p.businessId, p.ownerId);
  if (!gift) return null;
  if (!isDbId(p.businessId)) return demoNotes(p.ownerId)[p.phone]?.birthday ? null : gift;
  const { data, error } = await adminClient().from("client_notes").select("birthday").eq("business_id", p.businessId).eq("phone", p.phone).maybeSingle();
  return error || data?.birthday ? null : gift;
}

export async function joinFromPass(token: string, birthday: string): Promise<JoinResult> {
  const p = await passPhone(token);
  return p ? joinBirthday(p, { name: p.name, phone: p.phone, birthday }) : { kind: "error" };
}

