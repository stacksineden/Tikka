// Staff calendars (docs/STAFF_CALENDARS.md): who is doing each booking, and who is free then. Pure rules;
// the same clash rule is in set_booking_person() (20261231820000_staff_calendars.sql).

/** Someone who does the work: a name, and their sign-in when the owner has said which it is. */
export interface CalendarPerson {
  id: string;
  name: string;
  userId?: string;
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

/** Everyone for a time, free people first (each group in the owner's own order). */
export function whoIsFree(people: CalendarPerson[], startsAt: string, endsAt: string, all: Slot[], ignoreId?: string): { person: CalendarPerson; clash: Slot | null }[] {
  const list = people.map((person) => ({ person, clash: clashOf(person.id, startsAt, endsAt, all, ignoreId) }));
  return [...list.filter((x) => !x.clash), ...list.filter((x) => x.clash)];
}
