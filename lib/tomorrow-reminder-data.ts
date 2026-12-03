import "server-only";

// Tomorrow's appointments, the evening before (lib/tomorrow-reminder.ts has the words). Real
// businesses: tomorrow_reminders() (server only) gives each business with bookings tomorrow and its
// owners' phones with the reminder on; tomorrow_reminder_sent() records it first, so it goes once
// per business per day. The demo: the phones kept in memory (turned on in Money) and the demo store's
// bookings. Sending needs the VAPID keys; without them nothing goes.

import webpush from "web-push";
import { getBookings } from "./bookings-data";
import { watInstant } from "./bookings";
import { getBusiness } from "./data";
import { demoAlertPhones } from "./money-alert-data";
import { pushConfigured } from "./push";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import { tomorrowKey, tomorrowReminderText, type TomorrowBooking } from "./tomorrow-reminder";
import type { SessionUser } from "./types";

type Alert = NonNullable<ReturnType<typeof tomorrowReminderText>>;
type Row = { business_id: string; business_name: string; day: string; total: number; bookings: { first_name: string; service: string; starts_at: string }[] | null; subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null };

// The demo's "sent today" (owner id → day), so the demo also sends once per day unless asked again.
const demoSent: Map<string, string> = ((globalThis as { __tikkaTomorrowSent?: Map<string, string> }).__tikkaTomorrowSent ??= new Map());

/** The reminder as it would go out now for this owner (real or demo), or null with nothing booked tomorrow. */
export async function tomorrowReminderFor(user: Pick<SessionUser, "id" | "role">, now = new Date()): Promise<Alert | null> {
  if (user.role !== "owner") return null;
  const b = await getBusiness(user);
  if (!b) return null;
  const day = tomorrowKey(now);
  const from = new Date(watInstant(day, 0));
  const list = await getBookings({ ...user, businessOwnerId: undefined }, from, new Date(from.getTime() + 86_400_000));
  const bookings: TomorrowBooking[] = list
    .filter((x) => x.status === "booked" && new Date(x.startsAt) >= from && new Date(x.startsAt).getTime() < from.getTime() + 86_400_000)
    .map((x) => ({ firstName: x.firstName, service: x.service, startsAt: x.startsAt }));
  return tomorrowReminderText({ businessName: b.name, day, bookings });
}

/**
 * The scheduled send (18:00 WAT): one notification per business with bookings tomorrow. `again`
 * (development's "send it now") sends even if it already went today. Returns how many businesses
 * got one. Never throws.
 */
export async function sendTomorrowReminders({ again = false, now = new Date() }: { again?: boolean; now?: Date } = {}): Promise<number> {
  if (!pushConfigured()) return 0;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let sent = 0;

  // Real businesses.
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("tomorrow_reminders", { p_again: again });
    for (const r of (data ?? []) as Row[]) {
      const day = String(r.day).slice(0, 10);
      const alert = tomorrowReminderText({
        businessName: r.business_name,
        day,
        bookings: (r.bookings ?? []).map((k) => ({ firstName: k.first_name, service: k.service, startsAt: k.starts_at })),
      });
      if (!alert || !r.subscriptions?.length) continue;
      // Recorded before it goes: a second call the same evening sends nothing.
      if (!again) {
        const { data: fresh } = await admin.rpc("tomorrow_reminder_sent", { p_business: r.business_id, p_day: day });
        if (fresh !== true) continue;
      }
      let got = 0;
      for (const s of r.subscriptions) {
        try {
          // TTL: about the evening; tomorrow morning it's stale (Today shows the day then).
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(alert), { TTL: 12 * 3600 });
          got++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await admin.rpc("forget_push_endpoint", { p_endpoint: s.endpoint });
        }
      }
      if (got) sent++;
    }
  } catch {
    // A failed evening send never breaks the job; tomorrow evening tries again.
  }

  // The demo (development only: production has no demo phones).
  const day = tomorrowKey(now);
  const phones = demoAlertPhones();
  for (const [id, subs] of phones) {
    if (!again && demoSent.get(id) === day) continue;
    const alert = await tomorrowReminderFor({ id, role: "owner" }, now).catch(() => null);
    if (!alert) continue;
    demoSent.set(id, day);
    let got = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(s, JSON.stringify(alert), { TTL: 12 * 3600 });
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

export async function dbTomorrowReminderOn(endpoint: string): Promise<boolean> {
  const { data } = await (await createClient()).rpc("tomorrow_reminder_on", { p_endpoint: endpoint });
  return data === true;
}

export async function dbSetTomorrowReminder(endpoint: string, on: boolean): Promise<boolean> {
  const { data, error } = await (await createClient()).rpc("set_tomorrow_reminder", { p_endpoint: endpoint, p_on: on });
  return !error && data === true;
}
