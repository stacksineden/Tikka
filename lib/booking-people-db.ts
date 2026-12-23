import "server-only";
import type { CalendarPerson } from "./staff-calendar";
import { createClient } from "./supabase/server";

// The people who do the work, for real businesses (20261231820000_staff_calendars.sql). Who may do what is checked in SQL.

export interface PersonResult {
  kind: string;
  id?: string;
  /** Taken off: how many bookings to come now have nobody on them. */
  cleared?: number;
  /** Busy: the booking they already have then. */
  clash?: { firstName: string; service: string; startsAt: string };
}

async function call(fn: string, args: Record<string, unknown>): Promise<PersonResult> {
  const sb = await createClient();
  const { data, error } = await sb.rpc(fn, args);
  if (error || !data) return { kind: "error" };
  const r = data as Record<string, unknown>;
  return {
    kind: String(r.kind),
    id: (r.id as string | null) ?? undefined,
    cleared: r.cleared == null ? undefined : Number(r.cleared),
    clash: r.kind === "busy" ? { firstName: String(r.first_name), service: String(r.service), startsAt: String(r.starts_at) } : undefined,
  };
}

export async function dbBookingPeople(businessId: string): Promise<CalendarPerson[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("booking_people", { p_business: businessId });
  if (error) throw new Error(error.message);
  return ((data as { id: string; name: string; user_id: string | null }[] | null) ?? []).map((p) => ({ id: p.id, name: p.name, userId: p.user_id ?? undefined }));
}

export const dbSaveBookingPerson = (businessId: string, id: string | null, name: string, userId: string | null) =>
  call("save_booking_person", { p_business: businessId, p_person: id, p_name: name, p_user: userId });
export const dbRemoveBookingPerson = (businessId: string, id: string) => call("remove_booking_person", { p_business: businessId, p_person: id });
export const dbSetBookingPerson = (businessId: string, bookingId: string, personId: string | null, force: boolean) =>
  call("set_booking_person", { p_business: businessId, p_booking: bookingId, p_person: personId, p_force: force });

export async function dbMyBookingPerson(businessId: string): Promise<string | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_booking_person", { p_business: businessId });
  return error ? null : ((data as string | null) ?? null);
}
