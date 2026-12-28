import { NextResponse } from "next/server";
import { cronAllowed } from "@/lib/cron-auth";
import { dbPurgeBookingStarts } from "@/lib/booking-starts-db";
import { runDailySummaries } from "@/lib/data";
import { removeOrphanMedia } from "@/lib/media-cleanup";
import { removeOrphanStreamVideos } from "@/lib/stream";
import { dbQueueDailySummaries } from "@/lib/summary-db";
import { processQueue } from "@/lib/whatsapp/send";
import { dbRewardReferrals } from "@/lib/pilot-db";
import { isMondayWat } from "@/lib/page-visits";
import { sendFilesEnding, sendVisitDigests } from "@/lib/push";
import { purgeDeliveries } from "@/lib/client-files-data";
import { closeUnpaidPackages } from "@/lib/packages-data";
import { deleteOldLooks } from "@/lib/looks-data";
import { sendFilesWarnings } from "@/lib/files-warnings-data";
import { sendPlusReminders } from "@/lib/plus-reminder-data";

// The scheduler (Supabase pg_cron, see the scheduler migration) at 07:00 UTC (8:00 WAT): owner
// daily summaries with the seasonal "Run it again" line (TECH_PLAN §5). In production only the
// scheduler can call it (CRON_SECRET).
export async function GET(request: Request) {
  if (!cronAllowed(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const now = new Date();
  // Real businesses go through the queue (sent now, and by the outbound cron if any are left).
  const queued = await dbQueueDailySummaries(now);
  const sent = await processQueue(100);
  // DEMO: the demo store's summaries.
  const demo = await runDailySummaries(now);
  // Files nothing points at any more (a week after upload), so storage doesn't fill up.
  const filesRemoved = await removeOrphanMedia().catch(() => -1);
  // And videos on Bunny nothing points at, a day after upload.
  const videosRemoved = await removeOrphanStreamVideos().catch(() => -1);
  // Invites: each invited business now active earns its inviter a free month of Plus.
  const referralsRewarded = await dbRewardReferrals().catch(() => -1);
  // Mondays: each owner with alerts on hears how many people opened their page last week.
  const visitDigests = isMondayWat(now) ? await sendVisitDigests() : 0;
  // Bookings people started and didn't finish: deleted after 30 days.
  const startsPurged = await dbPurgeBookingStarts().catch(() => -1);
  // Packages customers started on a business page and never paid: closed after a week.
  const packagesClosed = await closeUnpaidPackages().catch(() => -1);
  // Tikka Plus ends in 3 days, or today: a reminder to the owners' phones.
  const plusReminders = await sendPlusReminders();
  // The gallery: a plan that ended warns four times, then (day 30) its files are deleted with everything else
  // storage should lose. Owners also hear about links ending soon.
  const filesWarned = await sendFilesWarnings(now);
  const filesDeleted = await purgeDeliveries().catch(() => -1);
  const filesEnding = await sendFilesEnding(now);
  // Pictures clients sent of the look they want: gone 60 days after the visit.
  const looksDeleted = await deleteOldLooks().catch(() => -1);
  return NextResponse.json({ ok: true, queued, sent, demo, filesRemoved, videosRemoved, referralsRewarded, visitDigests, plusReminders, startsPurged, packagesClosed, filesWarned, filesDeleted, filesEnding, looksDeleted });
}
