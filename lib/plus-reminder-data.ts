import "server-only";

// Sends "Your Tikka Plus ends soon" (lib/plus-reminder.ts has the words) from the daily job: 3 days
// before Plus ends and on its last day, once each (plus_reminder_sent() records it first). Needs the
// VAPID keys; without them nothing goes. Never throws.

import webpush from "web-push";
import { assistantName } from "./assistant-name";
import { pushConfigured } from "./push";
import { plusReminderText, type PlusReminderKind } from "./plus-reminder";
import { adminClient } from "./supabase/admin";

type Row = { business_id: string; kind: PlusReminderKind; plus_until: string; drops_left: number; plan?: "plus" | "pro"; subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null };

export async function sendPlusReminders(): Promise<number> {
  if (!pushConfigured()) return 0;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let sent = 0;
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("plus_reminders");
    for (const r of (data ?? []) as Row[]) {
      if (!r.subscriptions?.length) continue;
      const { data: fresh } = await admin.rpc("plus_reminder_sent", { p_business: r.business_id, p_kind: r.kind, p_until: r.plus_until });
      if (fresh !== true) continue;
      const { data: biz } = await admin.from("businesses").select("assistant_name").eq("id", r.business_id).maybeSingle();
      const alert = plusReminderText(r.kind, Number(r.drops_left ?? 0), assistantName({ assistantName: biz?.assistant_name ?? undefined }), r.plan ?? "plus");
      let got = 0;
      for (const s of r.subscriptions) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(alert), { TTL: 24 * 3600 });
          got++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await admin.rpc("forget_push_endpoint", { p_endpoint: s.endpoint });
        }
      }
      if (got) sent++;
    }
  } catch {
    // A reminder never breaks the daily job.
  }
  return sent;
}
