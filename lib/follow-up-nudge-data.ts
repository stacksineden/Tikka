import "server-only";

// The 6pm Follow up push (words in lib/follow-up.ts). Real businesses only: follow_up_nudges()
// (server only) names the people waiting (claimed today, a reward that runs out tomorrow, a
// next-visit reward waiting a week with nothing booked), never a number; follow_up_nudge_sent()
// records it first, so it goes once per business per day. Needs the VAPID keys.

import webpush from "web-push";
import { followUpNudgeText } from "./follow-up";
import { pushConfigured } from "./push";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

type Row = { business_id: string; day: string; names: string[] | null; subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null };

export async function sendFollowUpNudges({ again = false }: { again?: boolean } = {}): Promise<number> {
  if (!pushConfigured()) return 0;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let sent = 0;
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("follow_up_nudges", { p_again: again });
    for (const r of (data ?? []) as Row[]) {
      const day = String(r.day).slice(0, 10);
      const alert = followUpNudgeText({ day, names: r.names ?? [] });
      if (!alert || !r.subscriptions?.length) continue;
      if (!again) {
        const { data: fresh } = await admin.rpc("follow_up_nudge_sent", { p_business: r.business_id, p_day: day });
        if (fresh !== true) continue;
      }
      let got = 0;
      for (const s of r.subscriptions) {
        try {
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
  return sent;
}

export async function dbFollowUpNudgeOn(endpoint: string): Promise<boolean> {
  const { data } = await (await createClient()).rpc("follow_up_nudge_on", { p_endpoint: endpoint });
  return data === true;
}

export async function dbSetFollowUpNudge(endpoint: string, on: boolean): Promise<boolean> {
  const { data, error } = await (await createClient()).rpc("set_follow_up_nudge", { p_endpoint: endpoint, p_on: on });
  return !error && data === true;
}
