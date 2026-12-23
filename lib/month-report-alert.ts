import "server-only";

// "Your December report is ready" (words in lib/month-report.ts reportAlertText()): one web push a
// month per business to its owner's phones, from /api/cron/reminders at 13:00 WAT on the 1st to 3rd.
// month_report_alerts() (server only) lists who recorded something last month; month_report_sent()
// records it before it goes. Real businesses only. Sending needs the VAPID keys.

import webpush from "web-push";
import { reportAlertDue, reportAlertText } from "./month-report";
import { pushConfigured } from "./push";
import { adminClient } from "./supabase/admin";

interface Row {
  business_id: string;
  business_name: string;
  month: string;
  plus: boolean;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[] | null;
}

/** Returns how many businesses got one. Never throws. */
export async function sendMonthReports(now = new Date()): Promise<number> {
  if (!reportAlertDue(now) || !pushConfigured()) return 0;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  let sent = 0;
  try {
    const admin = adminClient();
    const { data } = await admin.rpc("month_report_alerts");
    for (const r of (data ?? []) as Row[]) {
      if (!r.subscriptions?.length) continue;
      const { data: fresh } = await admin.rpc("month_report_sent", { p_business: r.business_id, p_month: r.month });
      if (fresh !== true) continue;
      const alert = JSON.stringify(reportAlertText({ businessName: r.business_name, month: String(r.month).slice(0, 7), plus: !!r.plus }));
      let got = 0;
      for (const s of r.subscriptions) {
        try {
          // TTL: 2 days, it's still news.
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, alert, { TTL: 48 * 3600 });
          got++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await admin.rpc("forget_push_endpoint", { p_endpoint: s.endpoint });
        }
      }
      if (got) sent++;
    }
  } catch {
    // A failed send never breaks the job; it stays on Things to do either way.
  }
  return sent;
}
