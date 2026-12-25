import "server-only";

import webpush from "web-push";
import { pushConfigured } from "./push";
import { adminClient } from "./supabase/admin";

// One time, 25 Dec 2026: "Merry Christmas" by web push to every business with alerts on. The 18:00 WAT
// run of /api/cron/reminders sends it, once; on any other day it does nothing. From the live site only,
// because only it has the keys owners' phones trust. Tikka's own phones go first; if none accepts it,
// nobody else is sent it. Never throws. Safe to delete after Christmas.

const OWN = "tikkastudio";
const words = (name: string) => ({
  title: `Merry Christmas, ${name} 🎄`,
  body: "Thank you for growing with us this year. You've earned some rest, so enjoy today. Tap to look back at your year. With love, Samuel and everyone at Tikka",
  tag: "christmas-2026",
  url: "/app/year",
});

type Row = { endpoint: string; p256dh: string; auth: string; businesses: { name: string; slug: string; is_demo: boolean; suspended: boolean } };

type Results = Record<string, { accepted: number; failed: number[] }>;

export async function sendChristmasGreeting(now: Date): Promise<{ sent: boolean; why?: string; results?: Results }> {
  try {
    return await greet(now.getTime());
  } catch {
    return { sent: false, why: "error" };
  }
}

async function greet(now: number): Promise<{ sent: boolean; why?: string; results?: Results }> {
  const left = Math.floor((Date.parse("2026-12-26T00:00:00+01:00") - now) / 1000);
  if (now < Date.parse("2026-12-25T00:00:00+01:00") || left < 60) return { sent: false, why: "not today" };
  if (!pushConfigured()) return { sent: false, why: "no keys" };
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);

  const { data, error } = await adminClient().from("push_subscriptions").select("endpoint, p256dh, auth, businesses!inner(name, slug, is_demo, suspended)");
  if (error) return { sent: false, why: "database" };
  const rows = (data as unknown as Row[]).filter((r) => !r.businesses.is_demo && !r.businesses.suspended);

  // Per business: how many of its phones accepted it, and why any didn't. Never a phone's address.
  const results: Results = {};
  const send = (list: Row[]) =>
    Promise.all(
      list.map(async (r) => {
        const x = (results[r.businesses.slug] ??= { accepted: 0, failed: [] });
        try {
          await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, JSON.stringify(words(r.businesses.name)), { TTL: left, urgency: "normal", timeout: 10_000 });
          x.accepted++;
        } catch (e) {
          x.failed.push((e as { statusCode?: number }).statusCode ?? 0);
        }
      }),
    );
  await send(rows.filter((r) => r.businesses.slug === OWN));
  if (!results[OWN]?.accepted) return { sent: false, why: "own phones refused", results };
  await send(rows.filter((r) => r.businesses.slug !== OWN));
  return { sent: true, results };
}
