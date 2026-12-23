"use server";

import { revalidatePath } from "next/cache";
import type { PersonResult } from "@/lib/booking-people-db";
import { removeBookingPerson, saveBookingPerson, setBookingPerson } from "@/lib/bookings-data";
import { getOwnerUser } from "@/lib/session";
import { cleanPersonName } from "@/lib/staff-calendar";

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
  if (r.kind === "saved") refresh();
  return r;
}
