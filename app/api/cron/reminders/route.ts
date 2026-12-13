import { NextResponse } from "next/server";
import { cronAllowed } from "@/lib/cron-auth";
import { sendFollowUpNudges } from "@/lib/follow-up-nudge-data";
import { checkinDue } from "@/lib/midday-checkin";
import { sendMiddayCheckins } from "@/lib/midday-checkin-data";
import { reminderDue } from "@/lib/tomorrow-reminder";
import { sendTomorrowReminders } from "@/lib/tomorrow-reminder-data";

// The owners' reminders during the day. The scheduler calls this at 13:00 WAT and 18:00 WAT (12:00
// and 17:00 UTC, supabase/migrations/20261231250000_midday_checkin.sql):
// - 13:00: the check-in, their day so far (once per business per day);
// - 18:00: tomorrow's appointments, and Follow up's "N messages to send" (each once per business per day).
// In development, ?now=1 sends tomorrow's reminder now and ?now=1&kind=midday the check-in (&kind=follow-up the Follow up push), even if it
// already went today. In production only the scheduler can call it (CRON_SECRET).
export async function GET(request: Request) {
  if (!cronAllowed(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const now = new Date();
  const params = new URL(request.url).searchParams;
  const asked = process.env.NODE_ENV !== "production" && params.get("now") === "1";
  if (asked) {
    const kind = params.get("kind");
    const sent =
      kind === "midday" ? await sendMiddayCheckins({ again: true, now }) : kind === "follow-up" ? await sendFollowUpNudges({ again: true }) : await sendTomorrowReminders({ again: true, now });
    return NextResponse.json({ ok: true, due: true, sent });
  }
  if (checkinDue(now)) return NextResponse.json({ ok: true, due: "midday", sent: await sendMiddayCheckins({ now }) });
  if (reminderDue(now)) {
    const [sent, followUp] = await Promise.all([sendTomorrowReminders({ now }), sendFollowUpNudges()]);
    return NextResponse.json({ ok: true, due: "tomorrow", sent, followUp });
  }
  return NextResponse.json({ ok: true, due: false, sent: 0 });
}
