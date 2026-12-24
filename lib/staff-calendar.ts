// Staff calendars (docs/STAFF_CALENDARS.md): who is doing each booking, and who is free then. Pure rules;
// the same clash rule is in set_booking_person() (20261231820000_staff_calendars.sql).

import type { BookingDay } from "./booking";
import { dayLabel, timeLabel, watInstant, watParts, whenLabel } from "./bookings";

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
  /** The business owner: first on the list, and on every booking unless someone else is picked. */
  owner?: boolean;
  /** When they can't work, soonest first. */
  off?: TimeOff[];
  /** What they do, by service name in lowercase; absent: everything (customers choosing who they want). */
  services?: string[];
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

/* ------------------------------------------ customers choose who they want (20261231910000_choose_person.sql) */

/** Someone a customer can choose: when they're taken, never why or by whom. */
export interface Chooser {
  id: string;
  name: string;
  /** The business owner: picked first on the booking sheet. */
  owner?: boolean;
  /** Lowercase service names; absent: everything. */
  services?: string[] | null;
  /** [start, end) ISO times. */
  busy: [string, string][];
}

export const serviceKey = (name: string) => name.trim().toLowerCase();

/** Do they do this service? */
export const doesService = (p: { services?: string[] | null }, service: string) => !p.services || p.services.includes(serviceKey(service));

/** The people to offer for a service: only when there's a real choice, two or more. Never for whole days. */
export function choosersFor(people: Chooser[] | null | undefined, service: { name: string; eventDay?: boolean } | null | undefined): Chooser[] {
  if (!service || service.eventDay) return [];
  const list = (people ?? []).filter((p) => doesService(p, service.name));
  return list.length >= 2 ? list : [];
}

/** Who's picked before the customer touches anything: the owner, else Anyone (null). */
export const firstChoice = (choosers: Chooser[]): Chooser | null => choosers.find((p) => p.owner) ?? null;

/** Only the owner on the list: there's nobody to pick, so names just show. */
export const worksAlone = (people: CalendarPerson[]) => people.length === 1 && !!people[0].owner;

/**
 * Who a booking goes to when nobody is picked, like private.default_person(): the owner; with others on
 * the list, only when they do that service and are free then.
 */
export function defaultPerson(people: CalendarPerson[], service: string, startsAt: string, endsAt: string, all: Slot[], ignoreId?: string): CalendarPerson | null {
  const owner = people.find((p) => p.owner);
  if (!owner || worksAlone(people)) return owner ?? null;
  return doesService(owner, service) && !clashOf(owner.id, startsAt, endsAt, all, ignoreId) && !offThen(owner, startsAt, endsAt) ? owner : null;
}

/** The business's free days with only the times this person is free too (the gap after included). */
export function daysFor(days: BookingDay[], busy: [string, string][], minutes: number, after = 0): BookingDay[] {
  const spans = busy.map(([a, b]) => [Date.parse(a), Date.parse(b)]);
  return days.map((d) => ({
    ...d,
    slots: d.slots.filter((t) => {
      const from = watInstant(d.key, t);
      const to = from + (minutes + after) * 60_000;
      return !spans.some(([a, b]) => a < to && b > from);
    }),
  }));
}

/** "Everything", "Braids, Cornrows and 2 more", or that customers can't choose them. */
export function doesLine(p: { services?: string[] | null }, services: string[]): string {
  if (!p.services) return "Does everything";
  const does = services.filter((s) => doesService(p, s));
  if (!does.length) return "Customers can't choose them yet";
  return `Does ${does.slice(0, 2).join(does.length === 2 ? " and " : ", ")}${does.length > 2 ? ` and ${does.length - 2} more` : ""}`;
}

/** The customer chose someone, the owner gave it to someone else, and nobody has told them yet. */
export function needsTelling(b: { askedId?: string; askedTold?: boolean; personId?: string; status: string; endsAt: string }, now: Date): boolean {
  return !!b.askedId && !!b.personId && b.personId !== b.askedId && !b.askedTold && b.status === "booked" && Date.parse(b.endsAt) > now.getTime();
}

/** From the owner's own WhatsApp. */
export function personChangedMessage(business: string, b: { firstName: string; service: string; startsAt: string }, asked: string, now: string): string {
  return `Hi ${b.firstName}, it's ${business}. You booked your ${b.service} with ${asked} on ${whenLabel(b.startsAt)}, but ${asked} can't do it this time. ${now} will take care of you instead, same day and time. Is that okay with you?`;
}
