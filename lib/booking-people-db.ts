import "server-only";
import type { CalendarPerson, Chooser, TimeOff } from "./staff-calendar";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// The people who do the work, for real businesses (20261231820000_staff_calendars.sql). Who may do what is checked in SQL.

export interface PersonResult {
  kind: string;
  id?: string;
  /** Saved: who had the booking before. */
  was?: string;
  /** Taken off: how many bookings to come now have nobody on them. */
  cleared?: number;
  /** Taken off: how many went to the owner. */
  given?: number;
  /** Busy: the booking they already have then. */
  clash?: { firstName: string; service: string; startsAt: string };
}

type OffRow = { id: string; starts_at: string; ends_at: string };
const offOf = (rows?: OffRow[] | null): TimeOff[] => (rows ?? []).map((o) => ({ id: o.id, startsAt: o.starts_at, endsAt: o.ends_at }));

async function call(fn: string, args: Record<string, unknown>): Promise<PersonResult> {
  const sb = await createClient();
  const { data, error } = await sb.rpc(fn, args);
  if (error || !data) return { kind: "error" };
  const r = data as Record<string, unknown>;
  return {
    kind: String(r.kind),
    id: (r.id as string | null) ?? undefined,
    was: (r.was as string | null) ?? undefined,
    cleared: r.cleared == null ? undefined : Number(r.cleared),
    given: r.given == null ? undefined : Number(r.given),
    clash: r.kind === "busy" ? { firstName: String(r.first_name), service: String(r.service), startsAt: String(r.starts_at) } : undefined,
  };
}

export async function dbBookingPeople(businessId: string): Promise<CalendarPerson[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("booking_people", { p_business: businessId });
  if (error) throw new Error(error.message);
  return ((data as { id: string; owner?: boolean; name: string; user_id: string | null; services?: string[] | null; off?: OffRow[]; invited?: boolean }[] | null) ?? []).map((p) => ({ id: p.id, name: p.name, userId: p.user_id ?? undefined, owner: !!p.owner, services: p.services ?? undefined, off: offOf(p.off), invited: !!p.invited }));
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

/* ------------------------------------------ staff look after their own day (20261231840000_staff_own_day.sql) */

export async function dbMyTimeOff(businessId: string): Promise<TimeOff[]> {
  const sb = await createClient();
  const { data } = await sb.rpc("my_time_off", { p_business: businessId });
  return offOf(data as OffRow[] | null);
}

/** personId null: the reader themself. */
export async function dbAddTimeOff(businessId: string, personId: string | null, startsAt: string, endsAt: string): Promise<{ kind: string; id?: string; bookings?: number }> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("add_time_off", { p_business: businessId, p_person: personId, p_from: startsAt, p_to: endsAt });
  return error || !data ? { kind: "error" } : (data as { kind: string; id?: string; bookings?: number });
}

export async function dbRemoveTimeOff(businessId: string, id: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("remove_time_off", { p_business: businessId, p_off: id });
  return !error && data === true;
}

/* ------------------------------------------ customers choose who they want (20261231910000_choose_person.sql) */

/** The switch, and how many customers at once. Null when bookings aren't set up. */
export async function dbChooseState(businessId: string): Promise<{ on: boolean; capacity: number } | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("choose_person_state", { p_business: businessId });
  return error || !data ? null : (data as { on: boolean; capacity: number });
}

export async function dbSetChoose(businessId: string, on: boolean): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_choose_person", { p_business: businessId, p_on: on });
  return error ? "error" : String(data);
}

export async function dbSetPersonServices(businessId: string, personId: string, services: string[] | null): Promise<string> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_person_services", { p_business: businessId, p_person: personId, p_services: services });
  return error ? "error" : String(data);
}

export async function dbPersonChangeTold(businessId: string, bookingId: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("person_change_told", { p_business: businessId, p_booking: bookingId });
  return !error && data === true;
}

/** Who a customer can choose, for the booking sheet: names and taken times only. Null when it's off. */
export async function dbChoosers(businessId: string): Promise<Chooser[] | null> {
  const { data, error } = await adminClient().rpc("booking_choosers", { p_business: businessId });
  return error || !data ? null : (data as Chooser[]);
}
