// Tomorrow's appointments, the evening before (web push to the owner's phone, 18:00 WAT). Pure, so
// the tests pin the words. Shows on the lock screen: first names, services and times only, never a
// phone number (rule 4). Plain words for owners.

import { dayLabel, timeLabel, watParts } from "./bookings";

export interface TomorrowBooking {
  firstName: string;
  service: string;
  startsAt: string;
}

/** The hour (WAT) it goes: 18:00, before Sunday's 19:00 money summary and the 20:00 evening alert. */
export const REMINDER_HOUR_WAT = 18;

/** Whether the scheduled send is due at this moment. */
export function reminderDue(now: Date): boolean {
  return new Date(now.getTime() + 3_600_000).getUTCHours() === REMINDER_HOUR_WAT;
}

/** The WAT day key for tomorrow ("2026-12-04"). */
export function tomorrowKey(now: Date): string {
  return watParts(new Date(now.getTime() + 86_400_000)).day;
}

/** Where a tap goes: Calendar, scrolled to that day. */
export function reminderUrl(day: string): string {
  return `/app/bookings#day-${day}`;
}

const who = (b: TomorrowBooking) => b.firstName.trim() || "A customer";
const what = (b: TomorrowBooking) => (b.service.trim() ? `${who(b)}, ${b.service.trim()}` : who(b));

/**
 * "Tomorrow: 3 appointments · Glow Studio" /
 * "First at 10:00am: Ada, Knotless braids. Last at 4:00pm. Tap to see your day."
 * Null with nothing booked (no notification).
 */
export function tomorrowReminderText(a: { businessName: string; day: string; bookings: TomorrowBooking[] }): { title: string; body: string; url: string; tag: string } | null {
  const list = [...a.bookings].sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  if (!list.length) return null;
  const n = list.length;
  const first = list[0];
  const last = list[n - 1];
  const body =
    n === 1
      ? `${what(first)} at ${timeLabel(first.startsAt)}, ${dayLabel(first.startsAt)}.`
      : n === 2
        ? `First at ${timeLabel(first.startsAt)}: ${what(first)}. Then ${timeLabel(last.startsAt)}: ${what(last)}.`
        : `First at ${timeLabel(first.startsAt)}: ${what(first)}. Last at ${timeLabel(last.startsAt)}.`;
  return {
    title: `Tomorrow: ${n} ${n === 1 ? "appointment" : "appointments"} · ${a.businessName}`,
    body: `${body} Tap to see your day.`,
    url: reminderUrl(a.day),
    // One per day: a second send replaces it rather than stacking.
    tag: `tomorrow-${a.day}`,
  };
}
