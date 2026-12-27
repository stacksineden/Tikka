// Who Spark asks to fill a free time, most likely to come first, each with why now and the words that
// say it. Every customer is looked at: Follow up's people, open Tikkas, birthdays coming up, regulars
// who've gone quiet. Never someone already booked, or who only just came in. Pure: tests beside it.
import { watParts } from "./bookings";
import { daysToBirthday, type Client } from "./clients";
import { kindLabel, offerWords, type FollowUp, type FollowUpKind } from "./follow-up";
import type { SparkPerson } from "./spark";

const DAY = 86_400_000;
/** A birthday is a reason to come from this many days before it. */
export const BIRTHDAY_DAYS = 14;
/** Nobody is asked back this soon after a visit for their birthday alone. */
const JUST_CAME_DAYS = 7;
/** A regular (2+ visits) has gone quiet after this many days. */
const QUIET_DAYS = 35;

/** The reasons, most worth a free time first. */
const RANK: Partial<Record<FollowUpKind, number>> = { started: 0, due: 1, next_visit: 2, expiring: 2, unused: 2, birthday: 2, friend: 3, back: 4, claimed: 5 };
const BIRTHDAY_RANK = 2;
/** Not a reason to come in: tips for a visit just gone, a review to ask for, a card to send. */
const NOT_A_REASON: FollowUpKind[] = ["aftercare", "review", "card"];

const birthdayText = (days: number, now: Date) =>
  days === 0 ? "today" : new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" }).format(new Date(now.getTime() + days * DAY)).replace(",", "");
const birthdayWords = (days: number) => (days === 0 ? "Happy birthday 🎉 Come and treat yourself." : "Your birthday is coming up 🎉 Come and treat yourself.");

export function sparkPeople(input: { followUps: FollowUp[]; clients: Client[]; upcoming: Set<string | undefined>; currentDrop: string | null; now: Date }): SparkPerson[] {
  const { clients, upcoming, currentDrop, now } = input;
  const today = watParts(now).day;
  const people: SparkPerson[] = [];
  const seen = new Set<string>();
  const birthdays = new Map<string, number>();
  for (const c of clients) {
    const days = c.phone && c.note.birthday ? daysToBirthday(c.note.birthday, today) : null;
    if (days !== null && days <= BIRTHDAY_DAYS) birthdays.set(c.phone!, days);
  }
  const add = (p: SparkPerson & { phone: string }) => {
    seen.add(p.phone);
    const days = birthdays.get(p.phone);
    // Two reasons at once is the best time to ask: ahead of others with the same first reason.
    if (days !== undefined && p.ask) people.push({ ...p, why: `${p.why} · Birthday ${birthdayText(days, now)}`, rank: p.rank - 0.5, ask: { ...p.ask, words: `${days === 0 ? "Happy birthday 🎉" : "Your birthday is coming up 🎉"} ${p.ask.words}` } });
    else people.push(p);
  };

  for (const f of input.followUps) {
    if (!f.phone || seen.has(f.phone) || upcoming.has(f.phone) || NOT_A_REASON.includes(f.kind)) continue;
    if (f.kind === "birthday") {
      // Its own words say the birthday already.
      seen.add(f.phone);
      people.push({ name: f.name, phone: f.phone, why: `Birthday ${f.why}`, rank: BIRTHDAY_RANK, ask: f.ask });
      continue;
    }
    add({ name: f.name, phone: f.phone, why: `${kindLabel(f.kind)} · ${f.why}`, rank: RANK[f.kind] ?? 7, ask: f.ask });
  }
  for (const c of clients) {
    if (!c.phone || seen.has(c.phone) || upcoming.has(c.phone) || c.next || c.owedKobo > 0) continue;
    const since = c.lastVisit ? (now.getTime() - new Date(c.lastVisit).getTime()) / DAY : null;
    const days = birthdays.get(c.phone);
    if (c.openTikka && !c.openTikka.booked && !!currentDrop && c.openTikka.dropId === currentDrop) {
      add({ name: c.name, phone: c.phone, why: `Hasn't used their Tikka · ${c.openTikka.reward}`, rank: 2, ask: { words: `You still have ${offerWords(c.openTikka.reward)} with us.`, until: c.openTikka.expiresAt ? watParts(c.openTikka.expiresAt).day : undefined } });
    } else if (days !== undefined && (since === null || since >= JUST_CAME_DAYS)) {
      seen.add(c.phone);
      people.push({ name: c.name, phone: c.phone, why: `Birthday ${birthdayText(days, now)}${c.visits ? ` · ${c.visits} ${c.visits === 1 ? "visit" : "visits"}` : ""}`, rank: BIRTHDAY_RANK, ask: { words: birthdayWords(days) } });
    } else if (c.visits >= 2 && since !== null && since > QUIET_DAYS) {
      const weeks = Math.round(since / 7);
      add({ name: c.name, phone: c.phone, why: `${c.visits} visits · last one ${weeks} weeks ago`, rank: 4, ask: { words: "It's been a while since your last visit, how are you?" } });
    }
  }
  return people;
}
