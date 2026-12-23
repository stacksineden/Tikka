"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { PersonResult } from "@/lib/booking-people-db";
import { addTimeOff, getBookingPeople, removeBookingPerson, removeTimeOff, saveBookingPerson, setBookingPerson } from "@/lib/bookings-data";
import { invitePerson, isDbId } from "@/lib/data";
import { sendStaffAlert, sendTimeOffAlert } from "@/lib/push";
import { getOwnerUser, getSessionUser } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";
import { cleanPersonName, offFrom } from "@/lib/staff-calendar";

// Staff calendars (docs/STAFF_CALENDARS.md). Owners only; the database checks it again, and Tikka Plus.

function refresh() {
  for (const p of ["/app", "/app/bookings", "/app/redeem", "/app/settings/team"]) revalidatePath(p);
}

export async function savePersonAction(id: string | null, name: string, userId: string | null): Promise<PersonResult> {
  const user = await getOwnerUser();
  if (!user) return { kind: "no_access" };
  const clean = cleanPersonName(name);
  if (!clean) return { kind: "bad_name" };
  const r = await saveBookingPerson(user, typeof id === "string" && id ? id : null, clean, typeof userId === "string" && userId ? userId : null);
  if (r.kind === "saved") refresh();
  return r;
}

export async function removePersonAction(id: string): Promise<PersonResult> {
  const user = await getOwnerUser();
  if (!user) return { kind: "no_access" };
  const r = await removeBookingPerson(user, String(id));
  if (r.kind === "removed") refresh();
  return r;
}

export async function setWhoAction(bookingId: string, personId: string | null, force: boolean): Promise<PersonResult> {
  const user = await getOwnerUser();
  if (!user) return { kind: "no_access" };
  const r = await setBookingPerson(user, String(bookingId), typeof personId === "string" && personId ? personId : null, force === true);
  if (r.kind === "saved") {
    refresh();
    // Tell the person who has it now, and the one who had it (their own phones, staff only).
    if (isDbId(user.id) && r.was !== (personId || undefined))
      after(async () => {
        if (personId) await sendStaffAlert("given", { bookingId: String(bookingId) }, String(personId));
        if (r.was) await sendStaffAlert("taken", { bookingId: String(bookingId) }, r.was);
      });
  }
  return r;
}

/** "Invite Tola": their own link, to send from the owner's WhatsApp. */
export async function invitePersonAction(id: string): Promise<{ ok: true; link: string } | { ok: false; error: string }> {
  const user = await getOwnerUser();
  const person = user ? (await getBookingPeople(user)).find((p) => p.id === id) : null;
  if (!user || !person) return { ok: false, error: "They're not on your list any more. Refresh and try again." };
  const r = await invitePerson(user, { id: person.id, name: person.name });
  if (!r.ok) return r;
  revalidatePath("/app/settings/team");
  return { ok: true, link: `${siteUrl()}/invite/${r.token}` };
}

/** A day off: staff for themself (personId null), the owner for anyone on the list. */
export async function addTimeOffAction(personId: string | null, x: { day: string; last?: string; fromMin?: number; toMin?: number }): Promise<{ kind: string; bookings?: number }> {
  const user = await getSessionUser();
  if (!user || (personId && user.role !== "owner")) return { kind: "no_access" };
  const min = (n: unknown) => n === undefined || (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1440);
  const when = x && typeof x === "object" && min(x.fromMin) && min(x.toMin) ? offFrom(x, new Date()) : null;
  if (!when) return { kind: "bad_time" };
  const r = await addTimeOff(user, typeof personId === "string" && personId ? personId : null, when.startsAt, when.endsAt);
  if (r.kind === "saved") {
    refresh();
    if (r.id && user.role === "staff" && isDbId(user.id)) after(() => sendTimeOffAlert(r.id!));
  }
  return { kind: r.kind, bookings: r.bookings };
}

export async function removeTimeOffAction(id: string): Promise<boolean> {
  const user = await getSessionUser();
  if (!user || !(await removeTimeOff(user, String(id)))) return false;
  refresh();
  return true;
}
