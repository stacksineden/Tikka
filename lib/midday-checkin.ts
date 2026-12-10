// The 1pm check-in (web push to the owner's phone, 13:00 WAT): their day so far, so Tikka is with
// them while they work, not only in the evening. Pure, so the tests pin the words. Shows on the lock
// screen: first names, services and times only, never a phone number (rule 4). Plain words.

import { timeLabel, watParts } from "./bookings";

export interface CheckinBooking {
  firstName: string;
  service: string;
  startsAt: string;
  /** Marked Arrived (directly, or by taking payment on Today). */
  came: boolean;
}

/** The hour (WAT) it goes: 13:00, the middle of the working day. */
export const CHECKIN_HOUR_WAT = 13;

/** Whether the scheduled send is due at this moment. */
export function checkinDue(now: Date): boolean {
  return new Date(now.getTime() + 3_600_000).getUTCHours() === CHECKIN_HOUR_WAT;
}

/** An appointment this long past its start and not marked is "not marked yet". */
const LATE_MS = 30 * 60_000;

const who = (b: CheckinBooking) => b.firstName.trim() || "A customer";
const what = (b: CheckinBooking) => (b.service.trim() ? `${who(b)}, ${b.service.trim()}` : who(b));
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

const NUDGE = "Anyone walk in, or spent on supplies? Add it on Today.";

/**
 * "How's today going? · Glow Studio" /
 * "1 done, 2 to go. Next: Bisi, Braids at 3:00pm. 2 new bookings today. Anyone walk in, or spent on supplies? Add it on Today."
 * Every day: a quiet one gets a nudge to share their page instead. Tapping opens Today.
 */
export function middayCheckinText(a: { businessName: string; day: string; today: CheckinBooking[]; newToday: number; now: Date }): { title: string; body: string; url: string; tag: string } {
  const list = [...a.today].sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  const now = a.now.getTime();
  const parts: string[] = [];

  if (!list.length) {
    parts.push(a.newToday > 0 ? `No appointments today, but ${plural(a.newToday, "new booking")} came in.` : "No appointments today yet. Share your page on your WhatsApp status to fill the afternoon.");
    parts.push(a.newToday > 0 ? NUDGE : "Anyone walk in? Add them on Today.");
  } else {
    const done = list.filter((b) => b.came);
    const left = list.filter((b) => !b.came);
    if (!left.length) parts.push(done.length === 1 ? "Your 1 appointment today is done." : `All ${done.length} appointments today are done.`);
    else if (!done.length) parts.push(`${plural(list.length, "appointment")} today.`);
    else parts.push(`${done.length} done, ${left.length} to go.`);

    const late = left.filter((b) => new Date(b.startsAt).getTime() < now - LATE_MS);
    const next = left.find((b) => new Date(b.startsAt).getTime() >= now - LATE_MS);
    if (late.length === 1) parts.push(`${who(late[0])} at ${timeLabel(late[0].startsAt)} isn't marked yet.`);
    else if (late.length > 1) parts.push(`${late.length} earlier ones aren't marked yet.`);
    if (next) parts.push(`Next: ${what(next)} at ${timeLabel(next.startsAt)}.`);
    if (a.newToday > 0) parts.push(`${plural(a.newToday, "new booking")} today.`);
    parts.push(NUDGE);
  }

  return {
    title: `How's today going? · ${a.businessName}`,
    body: parts.join(" "),
    url: "/app",
    // One per day: a second send replaces it rather than stacking.
    tag: `midday-${a.day}`,
  };
}

/** Today's WAT day key ("2026-12-10"). */
export const todayKey = (now: Date) => watParts(now).day;
