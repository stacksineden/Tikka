import "server-only";

// Didn't finish booking: the database side (20261231740000_booking_starts.sql). Real businesses only.

import type { BookingStart } from "./booking-starts";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

/** Their details step, kept (server only: /api/book-v2/started). */
export async function dbRecordBookingStart(v: { businessId: string; serviceId: string; startsAt: string; firstName: string; phone: string }): Promise<boolean> {
  const { data, error } = await adminClient().rpc("record_booking_start", {
    p_business: v.businessId,
    p_service: v.serviceId,
    p_starts_at: v.startsAt,
    p_first_name: v.firstName,
    p_phone: v.phone,
  });
  return !error && data === true;
}

/** The last 7 days' unfinished ones, newest first (owner only, checked in the database). */
export async function dbBookingStarts(businessId: string): Promise<BookingStart[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_booking_starts", { p_business: businessId });
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    firstName: String(r.first_name),
    phone: String(r.phone),
    service: String(r.service),
    startsAt: String(r.starts_at),
  }));
}

export async function dbStartsToAlert(): Promise<string[]> {
  const { data, error } = await adminClient().rpc("booking_starts_to_alert");
  return error || !Array.isArray(data) ? [] : (data as string[]);
}

/** Marked before sending, so a slow push never repeats. False: don't send. */
export async function dbStartAlerted(id: string): Promise<boolean> {
  const { error } = await adminClient().rpc("booking_start_alerted", { p_id: id });
  return !error;
}

/** Older than 30 days: deleted (the daily job). */
export async function dbPurgeBookingStarts(): Promise<number> {
  const { data, error } = await adminClient().rpc("purge_booking_starts");
  return error ? -1 : Number(data) || 0;
}
