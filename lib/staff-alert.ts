// Words for staff looking after their own day (docs/STAFF_CALENDARS.md): the invite the owner sends, and
// the notifications on a staff member's phone and the owner's. Never a customer's number or address.

import { offLabel } from "./staff-calendar";

/** From the owner's own WhatsApp. */
export function personInviteMessage(name: string, business: string, link: string): string {
  return `Hi ${name}, I've added you to ${business} on Tikka. You'll see your own bookings on your phone, get told when I give you a new one, and tell me when you're off.\n\nJoin here: ${link}\n\nThe link is only for you and works for 7 days.`;
}

export type StaffAlertKind = "given" | "moved" | "cancelled" | "taken";

export function staffAlertText(kind: StaffAlertKind, a: { businessName: string; firstName: string; service: string; when: string }): { title: string; body: string } {
  const who = a.firstName.trim() || "A customer";
  const line = `${who}, ${a.service}`;
  if (kind === "given") return { title: `New booking for you · ${a.businessName}`, body: `${line}, ${a.when}.` };
  if (kind === "moved") return { title: `Booking moved · ${a.businessName}`, body: `${line} is now ${a.when}.` };
  if (kind === "cancelled") return { title: `Booking cancelled · ${a.businessName}`, body: `${line}, ${a.when} is cancelled.` };
  return { title: `Not yours any more · ${a.businessName}`, body: `${line}, ${a.when} isn't on your list now.` };
}

/** To the owner, when someone on the team says they're off. */
export function timeOffText(a: { name: string; businessName: string; startsAt: string; endsAt: string; bookings: number }): { title: string; body: string } {
  const body = a.bookings === 0 ? "They have no bookings then." : `They have ${a.bookings} ${a.bookings === 1 ? "booking" : "bookings"} then. Tap to give ${a.bookings === 1 ? "it" : "them"} to someone else.`;
  return { title: `${a.name} is off ${offLabel(a)} · ${a.businessName}`, body };
}
