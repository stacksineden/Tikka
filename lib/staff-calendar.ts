// Staff calendars (docs/STAFF_CALENDARS.md): who is doing each booking, and who is free then. Pure rules;
// the same clash rule is in set_booking_person() (20261231820000_staff_calendars.sql).

import { dayLabel, timeLabel, watInstant, watParts } from "./bookings";

/** When someone can't work: whole days (midnight to midnight, WAT) or part of one. */
export interface TimeOff {
  id: string;
  startsAt: string;
  endsAt: string;
}

/** Someone who does the work: a name, and their sign-in when the owner has said which it is. */
export interface CalendarPerson {
  id: string;
  name: string;
  userId?: string;
  /** When they can't work, soonest first. */
  off?: TimeOff[];
  /** Sent an invite they haven't used yet. */
  invited?: boolean;
}

/** What a clash needs to know about a booking. */
export interface Slot {
  id: string;
  personId?: string;
  startsAt: string;
  endsAt: string;
  firstName: string;
  service: string;
  status: string;
}

export const PERSON_NAME = { min: 2, max: 30 } as const;

/** "  Bisi  A " → "Bisi A"; null when it's too short or too long. */
export function cleanPersonName(name: unknown): string | null {
  const n = String(name ?? "").trim().replace(/\s+/g, " ");
  return n.length >= PERSON_NAME.min && n.length <= PERSON_NAME.max ? n : null;
}

const holds = (s: Slot) => s.status === "booked" || s.status === "arrived";

/** The other booking this person has at that time, if any. Right after another isn't a clash. */
export function clashOf(personId: string, startsAt: string, endsAt: string, all: Slot[], ignoreId?: string): Slot | null {
  const from = Date.parse(startsAt);
  const to = Date.parse(endsAt);
  return (
    all
      .filter((s) => s.personId === personId && s.id !== ignoreId && holds(s) && Date.parse(s.startsAt) < to && Date.parse(s.endsAt) > from)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null
  );
}

/** What they have off at that time, if anything. */
export function offThen(person: Pick<CalendarPerson, "off"> | undefined, startsAt: string, endsAt: string): TimeOff | null {
  return person?.off?.find((o) => Date.parse(o.startsAt) < Date.parse(endsAt) && Date.parse(o.endsAt) > Date.parse(startsAt)) ?? null;
}

/** "Fri 26 Dec", "Fri 26 Dec to Sun 28 Dec", "Fri 26 Dec, 2:00pm to 5:00pm". */
export function offLabel(o: Pick<TimeOff, "startsAt" | "endsAt">): string {
  const a = watParts(o.startsAt);
  const b = watParts(o.endsAt);
  if (a.minute === 0 && b.minute === 0) {
    const last = new Date(Date.parse(o.endsAt) - 60_000);
    return watParts(last).day === a.day ? dayLabel(o.startsAt) : `${dayLabel(o.startsAt)} to ${dayLabel(last)}`;
  }
  return `${dayLabel(o.startsAt)}, ${timeLabel(o.startsAt)} to ${timeLabel(o.endsAt)}`;
}

/** A day off typed in the form: one day, several (`last`), or part of one (minutes from midnight). Null when it makes no sense or is over. */
export function offFrom(x: { day: string; last?: string; fromMin?: number; toMin?: number }, now: Date): { startsAt: string; endsAt: string } | null {
  const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  if (!ok(x.day) || (x.last !== undefined && !ok(x.last))) return null;
  const from = watInstant(x.day, x.fromMin ?? 0);
  const to = watInstant(x.last ?? x.day, x.toMin ?? 24 * 60);
  if (!(to > from) || to <= now.getTime() || to - from > 60 * 86_400_000) return null;
  return { startsAt: new Date(from).toISOString(), endsAt: new Date(to).toISOString() };
}

/** Everyone for a time, free people first (each group in the owner's own order), then busy, then off. */
export function whoIsFree(people: CalendarPerson[], startsAt: string, endsAt: string, all: Slot[], ignoreId?: string): { person: CalendarPerson; clash: Slot | null; off: TimeOff | null }[] {
  const list = people.map((person) => ({ person, clash: clashOf(person.id, startsAt, endsAt, all, ignoreId), off: offThen(person, startsAt, endsAt) }));
  return [...list.filter((x) => !x.clash && !x.off), ...list.filter((x) => x.clash && !x.off), ...list.filter((x) => x.off)];
}
