"use server";

import { revalidatePath } from "next/cache";
import { phoneKey } from "@/lib/clients";
import { getBusiness } from "@/lib/data";
import { afterVisit } from "@/lib/loyalty-data";
import { packageError, usedLine, type PackageInput } from "@/lib/packages";
import { cancelSoldPackage, extendPackage, removePackage, savePackage, sellPackage, showPackage, undoPackageVisit, countPackageVisit, type SellHow } from "@/lib/packages-data";
import { getOwnerUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";

// Prepaid packages (lib/packages.ts): the owner makes, sells and uses them. Owners only (rule 4); the
// database checks every one again.

type Done = { ok: true } | { ok: false; error: string };
const SIGN_IN = { ok: false as const, error: "Sign in again." };

async function me() {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  return user && b ? { user, b } : null;
}
const answer = (ok: boolean, kind: string, maxKobo?: number): Done => {
  if (!ok) return { ok: false, error: packageError(kind, maxKobo) };
  revalidatePath("/app", "layout");
  return { ok: true };
};

export async function savePackageAction(id: string | null, input: PackageInput): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  const r = await savePackage(m.user, m.b, id ? String(id) : null, {
    service: String(input.service ?? "").trim().slice(0, 60),
    option: input.option ? String(input.option).trim().slice(0, 60) : undefined,
    visits: Math.round(Number(input.visits) || 0),
    priceKobo: Math.round(Number(input.priceKobo) || 0),
    months: Math.round(Number(input.months) || 0),
  });
  return answer(r.kind === "saved", r.kind, r.maxKobo);
}

export async function removePackageAction(id: string): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  return answer(await removePackage(m.user, m.b, String(id)), "error");
}

/** Shown on the business page, or hidden from it. */
export async function showPackageAction(id: string, on: boolean): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  return answer(await showPackage(m.user, m.b, String(id), on === true), "error");
}

/** Sells one: a page with its payment link to send, or recorded as paid now. */
export async function sellPackageAction(offerId: string, who: { name: string; phone: string }, how: SellHow): Promise<{ ok: true; url: string; paid: boolean } | { ok: false; error: string }> {
  const m = await me();
  if (!m) return SIGN_IN;
  const name = String(who.name ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
  const phone = phoneKey(String(who.phone ?? ""));
  if (name.length < 2) return { ok: false, error: packageError("bad_name") };
  if (!phone) return { ok: false, error: packageError("bad_phone") };
  if (!["link", "cash", "transfer", "card"].includes(how)) return { ok: false, error: packageError("error") };
  const r = await sellPackage(m.user, m.b, String(offerId), { name, phone }, how);
  if (r.kind !== "sold" || !r.token) return { ok: false, error: packageError(r.kind, r.maxKobo) };
  revalidatePath("/app", "layout");
  return { ok: true, url: `${siteUrl()}/pk/${r.token}`, paid: !!r.paid };
}

export async function cancelSoldPackageAction(id: string): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  const r = await cancelSoldPackage(m.user, m.b, String(id));
  return answer(r.kind === "cancelled", r.kind);
}

export async function extendPackageAction(id: string, day: string): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  const r = await extendPackage(m.user, m.b, String(id), String(day));
  return answer(r === "saved", r);
}

/** One visit used, from Today (a booking) or Packages. A no-show is counted only when the owner says so. */
export async function countPackageVisitAction(id: string, opts: { name: string; phone?: string; bookingId?: string; missed?: boolean }): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const m = await me();
  if (!m) return SIGN_IN;
  const r = await countPackageVisit(m.user, m.b, String(id), opts.bookingId ? String(opts.bookingId) : undefined, opts.missed === true);
  if (r.kind !== "used") return { ok: false, error: packageError(r.kind) };
  const name = String(opts.name ?? "").slice(0, 40) || "Your customer";
  const left = r.left ?? 0;
  if (opts.missed) {
    revalidatePath("/app", "layout");
    return { ok: true, message: `Counted. ${name.split(" ")[0]} has ${left} ${left === 1 ? "visit" : "visits"} left.` };
  }
  const loyalty = r.dueKobo ? undefined : await afterVisit(m.user, m.b, phoneKey(opts.phone) ?? undefined).catch(() => undefined);
  revalidatePath("/app", "layout");
  return { ok: true, message: `${usedLine(name, left, r.dueKobo ?? 0)}${loyalty ? ` ${loyalty}` : ""}` };
}

export async function undoPackageVisitAction(useId: string): Promise<Done> {
  const m = await me();
  if (!m) return SIGN_IN;
  return answer(await undoPackageVisit(m.user, m.b, String(useId)), "error");
}
