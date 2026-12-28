"use server";

import { revalidatePath } from "next/cache";
import { BEFORE_MAX, beforeKey } from "@/lib/before-visit";
import { getBefore, saveBefore } from "@/lib/before-visit-data";
import { getBusiness } from "@/lib/data";
import { getOwnerUser } from "@/lib/session";

// "Before you come" (lib/before-visit.ts). Owners only; the database checks again.

type Done = { ok: true } | { ok: false; error: string };

async function me() {
  const user = await getOwnerUser();
  const b = user ? await getBusiness(user) : null;
  return user && b ? { user, b } : null;
}

export async function saveBeforeAction(list: { service: string; notes: string }[]): Promise<Done> {
  const m = await me();
  if (!m) return { ok: false, error: "Sign in again." };
  const clean = list.slice(0, 100).map((x) => ({ service: String(x.service), notes: String(x.notes).trim() }));
  if (clean.some((x) => x.notes.length > BEFORE_MAX)) return { ok: false, error: "That's too long. Shorten it a little." };
  if (!(await saveBefore(m.user, m.b, clean))) return { ok: false, error: "That didn't save. Try again." };
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** A service got a new name: its note goes with it. The old one stays for bookings already made. */
export async function renameBeforeAction(was: string, now: string): Promise<void> {
  const m = await me();
  const notes = m ? (await getBefore(m.user, m.b))?.[beforeKey(String(was))] : undefined;
  if (m && notes !== undefined) await saveBefore(m.user, m.b, [{ service: String(now), notes }]);
}
