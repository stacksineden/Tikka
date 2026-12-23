import { NextResponse } from "next/server";
import { cronAllowed } from "@/lib/cron-auth";
import { runReminders } from "@/lib/data";
import { adminClient } from "@/lib/supabase/admin";
import { checkPaymentTries } from "@/lib/payment-tries";
import { paystackMode, verifyDetail } from "@/lib/paystack";
import { startAlertHours } from "@/lib/booking-starts";
import { dbStartAlerted, dbStartsToAlert } from "@/lib/booking-starts-db";
import { sendBookingStartAlert, sendTransferAlert, sendTransferNudge } from "@/lib/push";
import { dbTransferNudged, dbTransferReminded, dbTransfersToNudge, dbTransfersToRemind } from "@/lib/transfers-db";
import { processQueue } from "@/lib/whatsapp/send";

// The scheduler every 5 minutes (Supabase pg_cron, see the scheduler migration; TECH_PLAN §5). Queues what's due (expiry reminders, drop-live alerts), tidies
// payments left open, checks the guarantee for drops that are done, then sends the queue in
// priority order. Card replies don't wait for this: the webhook sends them straight away.
// In production only the scheduler can call it (CRON_SECRET).
export async function GET(request: Request) {
  if (!cronAllowed(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const admin = adminClient();
  const [reminders, alerts, abandoned, guarantees] = await Promise.all([
    admin.rpc("enqueue_due_reminders"),
    admin.rpc("enqueue_drop_alerts", { p_cap: 1000 }),
    admin.rpc("abandon_stale_payments"),
    admin.rpc("evaluate_due_guarantees"),
  ]);
  const sent = await processQueue(100);
  // The payment log: ask Paystack what happened to tries that didn't finish (paid, failed, abandoned).
  const paymentsChecked = await checkPaymentTries(paystackMode(), verifyDetail).catch(() => 0);
  // Transfers a customer says they sent and the owner hasn't answered: remind after 30 minutes, 3
  // hours and the next morning (docs/DIRECT_TRANSFERS.md). Marked first, so a slow push never repeats.
  let transferReminders = 0;
  for (const t of await dbTransfersToRemind().catch(() => [])) {
    await dbTransferReminded(t.kind, t.id).catch(() => undefined);
    await sendTransferAlert(t.kind, t.id, true);
    transferReminders++;
  }
  // Copied the account number 10 minutes ago and never tapped "I've sent it": tell the owner once, so a
  // customer who paid and left isn't missed (15 Dec 2026). Marked first, like the reminders.
  let transferNudges = 0;
  for (const t of await dbTransfersToNudge().catch(() => [])) {
    await dbTransferNudged(t.kind, t.id).catch(() => undefined);
    await sendTransferNudge(t.kind, t.id);
    transferNudges++;
  }
  // Gave their name and number 30 minutes ago and didn't finish booking: tell the owner once, in the day.
  let bookingStarts = 0;
  if (startAlertHours(new Date()))
    for (const id of await dbStartsToAlert().catch(() => [])) {
      if (!(await dbStartAlerted(id).catch(() => false))) continue;
      await sendBookingStartAlert(id);
      bookingStarts++;
    }
  // DEMO: the demo store's reminders.
  const demoReminders = await runReminders(new Date());
  return NextResponse.json({
    transferReminders,
    transferNudges,
    bookingStarts,
    ok: true,
    queued: { reminders: reminders.data, alerts: alerts.data },
    abandoned: abandoned.data,
    guarantees: guarantees.data,
    sent,
    paymentsChecked,
    demoReminders,
  });
}
