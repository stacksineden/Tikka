import "server-only";

// The 1pm check-in (lib/midday-checkin.ts has the words). Real businesses: midday_checkins() (server
// only) gives each business with an owner's phone that has it on, today's appointments and how many
// bookings customers made today; midday_checkin_sent() records it first, so it goes once per business
// per day. The demo: the phones kept in memory (turned on in Money) and the demo store's bookings.
// Sending needs the VAPID keys; without them nothing goes.

import webpush from "web-push";
import { getBookings } from "./bookings-data";
import { watInstant } from "./bookings";
import { getBusiness } from "./data";
import { middayCheckinText, todayKey, type CheckinBooking } from "./midday-checkin";
import { demoAlertPhones } from "./money-alert-data";
import { pushConfigured } from "./push";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { SessionUser } from "./types";

type Alert = ReturnType<typeof middayCheckinText>;
type Row = {
  business_id: string;
  business_name: string;
  day: string;
  today: { first_name: string; service: string; starts_at: string; came: boolean }[] | null;
  new_today: number;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null;
};

// The demo's "sent today" (owner id → day), so the demo also sends once per day unless asked again.
const demoSent: Map<string, string> = ((globalThis as { __tikkaMiddaySent?: Map<string, string> }).__tikkaMiddaySent ??= new Map());

/** The check-in as it would go out now for this owner (real or demo). */
export async function middayCheckinFor(user: Pick<SessionUser, "id" | "role">, now = new Date()): Promise<Alert | null> {
  if (user.role !== "owner") return null;
  const b = await getBusiness(user);
  if (!b) return null;
  const day = todayKey(now);
  const from = new Date(watInstant(day, 0));
  const to = new Date(from.getTime() + 86_400_000);
  // Bookings made today can be for any day ahead: look a year out for them.
  const list = await getBookings({ ...user, businessOwnerId: undefined }, from, new Date(from.getTime() + 366 * 86_400_000));
  const today: CheckinBooking[] = list
    .filter((x) => (x.status === "booked" || x.status === "arrived") && new Date(x.startsAt) >= from && new Date(x.startsAt) < to)
    .map((x) => ({ firstName: x.firstName, service: x.service, startsAt: x.startsAt, came: x.status === "arrived" }));
  const newToday = list.filter((x) => x.source !== "owner" && x.status !== "cancelled" && x.createdAt && new Date(x.createdAt) >= from).length;
  return middayCheckinText({ businessName: b.name, day, today, newToday, now });
}

/**
 * The scheduled send (13:00 WAT): one notification per business, every day. `again` (development's
 * "send it now") sends even if it already went today. Returns how many businesses got one. Never throws.
 */
export async function sendMiddayCheckins({ again = false, now = new Date() }: { again?: boolean; now?: Date } = {}): Promise<number> {
  if (!pushConfigured()) return 0;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let sent = 0;

  // Real businesses.
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("midday_checkins", { p_again: again });
    for (const r of (data ?? []) as Row[]) {
      if (!r.subscriptions?.length) continue;
      const day = String(r.day).slice(0, 10);
      const alert = middayCheckinText({
        businessName: r.business_name,
        day,
        today: (r.today ?? []).map((k) => ({ firstName: k.first_name, service: k.service, startsAt: k.starts_at, came: !!k.came })),
        newToday: Number(r.new_today) || 0,
        now,
      });
      // Recorded before it goes: a second call the same day sends nothing.
      if (!again) {
        const { data: fresh } = await admin.rpc("midday_checkin_sent", { p_business: r.business_id, p_day: day });
        if (fresh !== true) continue;
      }
      let got = 0;
      for (const s of r.subscriptions) {
        try {
          // TTL: the afternoon; by evening the 6pm and 8pm ones take over.
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(alert), { TTL: 4 * 3600 });
          got++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await admin.rpc("forget_push_endpoint", { p_endpoint: s.endpoint });
        }
      }
      if (got) sent++;
    }
  } catch {
    // A failed send never breaks the job; tomorrow tries again.
  }

  // The demo (development only: production has no demo phones).
  const day = todayKey(now);
  const phones = demoAlertPhones();
  for (const [id, subs] of phones) {
    if (!again && demoSent.get(id) === day) continue;
    const alert = await middayCheckinFor({ id, role: "owner" }, now).catch(() => null);
    if (!alert) continue;
    demoSent.set(id, day);
    let got = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(s, JSON.stringify(alert), { TTL: 4 * 3600 });
        got++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) phones.set(id, (phones.get(id) ?? []).filter((x) => x.endpoint !== s.endpoint));
      }
    }
    if (got) sent++;
  }
  return sent;
}

/* ------------------------------------------------- the switch on this phone (real accounts) */

export async function dbMiddayCheckinOn(endpoint: string): Promise<boolean> {
  const { data } = await (await createClient()).rpc("midday_checkin_on", { p_endpoint: endpoint });
  return data === true;
}

export async function dbSetMiddayCheckin(endpoint: string, on: boolean): Promise<boolean> {
  const { data, error } = await (await createClient()).rpc("set_midday_checkin", { p_endpoint: endpoint, p_on: on });
  return !error && data === true;
}
