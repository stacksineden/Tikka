import { NextResponse } from "next/server";
import { cronAllowed } from "@/lib/cron-auth";
import { reminderDue } from "@/lib/tomorrow-reminder";
import { sendTomorrowReminders } from "@/lib/tomorrow-reminder-data";

// Tomorrow's appointments, the evening before: the scheduler calls this at 18:00 WAT (17:00 UTC,
// supabase/migrations/20261229100000_tomorrow_reminder.sql) and each owner with alerts on hears about
// tomorrow's bookings, once per business per day. In development, ?now=1 sends it now, even if it
// already went today. In production only the scheduler can call it (CRON_SECRET).
export async function GET(request: Request) {
  if (!cronAllowed(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const now = new Date();
  const asked = process.env.NODE_ENV !== "production" && new URL(request.url).searchParams.get("now") === "1";
  if (!asked && !reminderDue(now)) return NextResponse.json({ ok: true, due: false, sent: 0 });
  return NextResponse.json({ ok: true, due: true, sent: await sendTomorrowReminders({ again: asked, now }) });
}
