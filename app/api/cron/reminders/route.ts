import { NextResponse } from "next/server";
import { sendChristmasGreeting } from "@/lib/christmas-greeting";
import { cronAllowed } from "@/lib/cron-auth";
import { sendFollowUpNudges } from "@/lib/follow-up-nudge-data";
import { checkinDue } from "@/lib/midday-checkin";
import { briefDue } from "@/lib/morning-brief";
import { sendMorningBriefs } from "@/lib/morning-brief-data";
import { sendMiddayCheckins } from "@/lib/midday-checkin-data";
import { sendMonthReports } from "@/lib/month-report-alert";
import { reminderDue } from "@/lib/tomorrow-reminder";
import { sendTomorrowReminders } from "@/lib/tomorrow-reminder-data";
import { sendWaitingNudges } from "@/lib/waiting-nudge-data";

// The owners' reminders during the day. The scheduler calls this at 07:00, 13:00 and 18:00 WAT (06:00,
// 12:00 and 17:00 UTC, supabase/migrations/20261231570000_morning_brief.sql):
// - 07:00: the morning brief, the day ahead (once per business per day);
// - 13:00: the assistant's nudge where something urgent has waited since yesterday (at most every 3 days,
//   in place of the check-in), else the check-in, their day so far (once per business per day), and in the first 3 days of a month
//   "Your December report is ready" (once per business per month);
// - 18:00: tomorrow's appointments, and Follow up's "N messages to send" (each once per business per day).
// In development, ?now=1 sends tomorrow's reminder now, ?now=1&kind=morning the brief and ?now=1&kind=midday the check-in (&kind=follow-up the Follow up push), even if it
// already went today. In production only the scheduler can call it (CRON_SECRET).
export async function GET(request: Request) {
  if (!cronAllowed(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const now = new Date();
  const params = new URL(request.url).searchParams;
  const asked = process.env.NODE_ENV !== "production" && params.get("now") === "1";
  if (asked) {
    const kind = params.get("kind");
    const sent =
      kind === "morning" ? await sendMorningBriefs({ again: true, now }) : kind === "midday" ? await sendMiddayCheckins({ again: true, now }) : kind === "follow-up" ? await sendFollowUpNudges({ again: true }) : await sendTomorrowReminders({ again: true, now });
    return NextResponse.json({ ok: true, due: true, sent });
  }
  if (briefDue(now)) return NextResponse.json({ ok: true, due: "morning", sent: await sendMorningBriefs({ now }) });
  if (checkinDue(now)) {
    // First: a business that gets the nudge doesn't get the check-in too.
    const nudges = await sendWaitingNudges();
    const [sent, reports] = await Promise.all([sendMiddayCheckins({ now }), sendMonthReports(now)]);
    return NextResponse.json({ ok: true, due: "midday", sent, reports, nudges });
  }
  if (reminderDue(now)) {
    // Christmas Day 2026 only (does nothing on any other day).
    const christmas = await sendChristmasGreeting(now);
    const [sent, followUp] = await Promise.all([sendTomorrowReminders({ now }), sendFollowUpNudges()]);
    return NextResponse.json({ ok: true, due: "tomorrow", sent, followUp, christmas });
  }
  return NextResponse.json({ ok: true, due: false, sent: 0 });
}
