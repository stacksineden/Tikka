import "server-only";
import { READY_POSTS } from "./features";

// The morning brief (lib/morning-brief.ts has the words). Real businesses: morning_briefs() (server
// only) gives each business with an owner's phone that has it on: today's appointments, what's owed
// from earlier days and transfers to check; morning_brief_sent() records it first, so it goes once per
// business per day. The demo: the phones kept in memory (turned on in Money) and the demo store.
// Sending needs the VAPID keys; without them nothing goes.

import webpush from "web-push";
import { plusUnlocked } from "./plus";
import { watInstant } from "./bookings";
import { getBookings } from "./bookings-data";
import { getBusiness } from "./data";
import { owedList } from "./ledger";
import { getLedger } from "./ledger-data";
import { briefDay, morningBriefText } from "./morning-brief";
import { demoAlertPhones } from "./money-alert-data";
import { pushConfigured } from "./push";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import type { SessionUser } from "./types";

type Alert = ReturnType<typeof morningBriefText>;
type Row = {
  business_id: string;
  business_name: string;
  day: string;
  today: { first_name: string; service: string; starts_at: string }[] | null;
  owed_count: number;
  owed_kobo: number | string;
  to_check: number;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null;
};

// The demo's "sent today" (owner id → day), so the demo also sends once per day unless asked again.
const demoSent: Map<string, string> = ((globalThis as { __tikkaMorningSent?: Map<string, string> }).__tikkaMorningSent ??= new Map());

/** The brief as it would go out now for this owner (the demo's "Send it now"; real businesses read the database). */
export async function morningBriefFor(user: Pick<SessionUser, "id" | "role">, now = new Date()): Promise<Alert | null> {
  if (user.role !== "owner") return null;
  const b = await getBusiness(user);
  if (!b) return null;
  const day = briefDay(now);
  const from = new Date(watInstant(day, 0));
  const to = new Date(from.getTime() + 86_400_000);
  const [list, ledger] = await Promise.all([getBookings({ ...user, businessOwnerId: undefined }, from, to), getLedger(user)]);
  const today = list
    .filter((x) => (x.status === "booked" || x.status === "arrived") && new Date(x.startsAt) >= from && new Date(x.startsAt) < to)
    .map((x) => ({ firstName: x.firstName, service: x.service, startsAt: x.startsAt }));
  const owed = owedList(ledger).filter((o) => new Date(o.sale.at) < from);
  return morningBriefText({ businessName: b.name, day, today, owedCount: owed.length, owedKobo: owed.reduce((n, o) => n + o.owedKobo, 0), toCheck: 0, status: READY_POSTS && plusUnlocked(b) });
}

/**
 * The scheduled send (07:00 WAT): one notification per business, every day. `again` (development's
 * "send it now") sends even if it already went today. Returns how many businesses got one. Never throws.
 */
export async function sendMorningBriefs({ again = false, now = new Date() }: { again?: boolean; now?: Date } = {}): Promise<number> {
  if (!pushConfigured()) return 0;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let sent = 0;

  // Real businesses.
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("morning_briefs", { p_again: again });
    // Tikka Plus businesses get "Today's status is ready" (the status calendar).
    const ids = ((data ?? []) as Row[]).map((r) => r.business_id);
    const { data: plusRows } = ids.length ? await admin.from("businesses").select("id, plus_until").in("id", ids) : { data: [] };
    // And payments due on bookings paid in parts (Tikka Plus only; the function checks).
    const { data: dueRows } = await admin.rpc("parts_due_today");
    const due = new Map(((dueRows ?? []) as { business_id: string; n: number; kobo: number | string }[]).map((x) => [x.business_id, x]));
    const plus = new Set(((plusRows ?? []) as { id: string; plus_until: string | null }[]).filter((x) => x.plus_until && new Date(x.plus_until) > now).map((x) => x.id));
    for (const r of (data ?? []) as Row[]) {
      if (!r.subscriptions?.length) continue;
      const day = String(r.day).slice(0, 10);
      const alert = morningBriefText({
        businessName: r.business_name,
        day,
        today: (r.today ?? []).map((k) => ({ firstName: k.first_name, service: k.service, startsAt: k.starts_at })),
        owedCount: Number(r.owed_count) || 0,
        owedKobo: Number(r.owed_kobo) || 0,
        toCheck: Number(r.to_check) || 0,
        partsCount: due.get(r.business_id)?.n ?? 0,
        partsKobo: Number(due.get(r.business_id)?.kobo ?? 0),
        status: READY_POSTS && plus.has(r.business_id),
      });
      // Recorded before it goes: a second call the same day sends nothing.
      if (!again) {
        const { data: fresh } = await admin.rpc("morning_brief_sent", { p_business: r.business_id, p_day: day });
        if (fresh !== true) continue;
      }
      let got = 0;
      for (const s of r.subscriptions) {
        try {
          // TTL: the morning; by 1pm the check-in takes over.
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(alert), { TTL: 5 * 3600 });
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
  const day = briefDay(now);
  const phones = demoAlertPhones();
  for (const [id, subs] of phones) {
    if (!again && demoSent.get(id) === day) continue;
    const alert = await morningBriefFor({ id, role: "owner" }, now).catch(() => null);
    if (!alert) continue;
    demoSent.set(id, day);
    let got = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(s, JSON.stringify(alert), { TTL: 5 * 3600 });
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

export async function dbMorningBriefOn(endpoint: string): Promise<boolean> {
  const { data } = await (await createClient()).rpc("morning_brief_on", { p_endpoint: endpoint });
  return data === true;
}

export async function dbSetMorningBrief(endpoint: string, on: boolean): Promise<boolean> {
  const { data, error } = await (await createClient()).rpc("set_morning_brief", { p_endpoint: endpoint, p_on: on });
  return !error && data === true;
}
