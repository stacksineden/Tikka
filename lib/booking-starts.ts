// Didn't finish booking (23 Dec 2026): a customer picked a service and a time, gave their name and
// number, then left. Pure words and rules; lib/booking-starts-db.ts reads and writes. Free for every
// business. Owners only: rows hold a number (rule 4). It's about this one booking, never offers (rule 12).

import { timeLabel, watParts } from "./bookings";

export interface BookingStart {
  id: string;
  firstName: string;
  phone: string;
  service: string;
  startsAt: string;
}

/** "Tue 29 Dec at 11:00am" */
export function startWhen(iso: string): string {
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso)).replace(",", "");
  return `${day} at ${timeLabel(iso)}`;
}

/** The owner's message: never promises the time is still free, and works once it has passed. */
export function startMessage(s: Pick<BookingStart, "firstName" | "service" | "startsAt">, business: string, link: string, now: Date): string {
  const past = new Date(s.startsAt).getTime() <= now.getTime();
  const ask = past ? "Would you like another time?" : "Do you still want to come in?";
  return `Hi ${s.firstName}, it's ${business}. I saw you wanted to book ${s.service} for ${startWhen(s.startsAt)} but didn't finish. ${ask} I can book you in. Or pick a time here: ${link}`;
}

/** The push, 30 minutes later: no number, one per person. */
export function startAlertText(a: { businessName: string; firstName: string; service: string; startsAt: string }): { title: string; body: string } {
  const who = a.firstName.trim() || "A customer";
  return { title: `${who} didn't finish booking · ${a.businessName}`, body: `They wanted ${a.service} on ${startWhen(a.startsAt)}. Tap to message them.` };
}

export const START_ALERT_URL = "/app";

/** Alerts wait for the day: 7am to 9pm WAT. Ones from the night go out at 7. */
export function startAlertHours(now: Date): boolean {
  const m = watParts(now).minute;
  return m >= 7 * 60 && m < 21 * 60;
}
