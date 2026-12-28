// Birthdays (27 Dec 2026): the owner sets one birthday reward and shares one link. Whoever opens it
// adds their name, WhatsApp number and birthday, and the reward is theirs with a paid visit on the day,
// or a few days either side of it if the owner allows, once a year. Birthdays also come from the counter and the booking pass. Tikka
// Plus reminds the owner about three weeks before, and once more in the last week. Pure: the link's
// page, the owner's screens, Take payment and the tests agree. The database keeps what was promised
// (20261231980000_birthdays.sql). Business-first words: no "Tikka".

import { daysToBirthday, type ClientNote } from "./clients";
import { rewardLabel, type LoyaltyReward, type LoyaltyUse, type ReadyReward } from "./loyalty";
import { offerWords } from "./offer-words";
import { templateCategory } from "./templates";

/** The owner's reward: something in their own words, or money off. Never a free visit on its own. */
export interface BirthdayGift {
  reward: LoyaltyReward;
  /** Good for this many days before the birthday, and as many after; 0 is the birthday itself only. */
  days: number;
}
export interface BirthdayProgram extends BirthdayGift {
  on: boolean;
  startedAt: string;
}

export const BIRTHDAY_WINDOWS = [
  { days: 0, label: "On their birthday only" },
  { days: 3, label: "3 days before to 3 days after" },
  { days: 7, label: "A week before to a week after" },
  { days: 14, label: "2 weeks before to 2 weeks after" },
] as const;

/** First reminder from this many days before; the last one from this many. */
export const REMIND_DAYS = 21;
export const LAST_REMIND_DAYS = 7;
/** The last one waits at least this long after the first. */
const REMIND_GAP_DAYS = 5;

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const daysInMonth = (month: string) => MONTH_DAYS[Number(month) - 1] ?? 31;

/** A real day of the year, "MM-DD" (the same rule as private.birthday_ok()). */
export function birthdayOk(b: unknown): b is string {
  if (typeof b !== "string" || !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(b)) return false;
  return Number(b.slice(3)) <= MONTH_DAYS[Number(b.slice(0, 2)) - 1];
}

/** "03-14" or "2027-03-14" → "14 March". */
export function dayMonth(d: string): string {
  const [m, day] = d.slice(-5).split("-");
  return `${Number(day)} ${MONTHS[Number(m) - 1]}`;
}

/** Ideas for the reward, by trade: small for the owner, special on the day. */
export function birthdayIdeas(category: string): string[] {
  return templateCategory(category) === "beauty_hair"
    ? ["Free lashes with your birthday glam", "Free photo shoot with your makeup", "Free nail art on your birthday set"]
    : ["Free add-on with your birthday visit", "Free drink and cake on your visit"];
}

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const shift = (day: string, n: number) => new Date(at(day) + n * DAY).toISOString().slice(0, 10);
const watDay = (iso: string) => new Date(new Date(iso).getTime() + 3_600_000).toISOString().slice(0, 10);

/** The birthday in a year; 29 February is kept on the 28th in other years. */
function birthdayIn(birthday: string, year: number): string {
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return `${year}-${birthday === "02-29" && !leap ? "02-28" : birthday}`;
}

export interface BirthdayReward extends BirthdayGift {
  label: string;
  /** The birthday's year: one reward for each. */
  year: number;
  /** YYYY-MM-DD */
  day: string;
  from: string;
  to: string;
}

type Note = Pick<ClientNote, "birthday" | "birthdayPromise" | "birthdayJoinedAt" | "birthdayOff">;

/**
 * The next birthday reward a customer can still use from this day: what they were promised for the
 * first birthday after they joined from the link, then whatever the owner gives now. Null when there's
 * none, the owner took it away, or this year's is used (then it's next year's).
 */
export function birthdayReward(note: Note, program: BirthdayProgram | null, day: string, uses: LoyaltyUse[] = []): BirthdayReward | null {
  if (!birthdayOk(note.birthday) || note.birthdayOff) return null;
  const y = Number(day.slice(0, 4));
  const promise = note.birthdayPromise ?? null;
  let first: number | null = null;
  if (promise && note.birthdayJoinedAt) {
    const joined = watDay(note.birthdayJoinedAt);
    const jy = Number(joined.slice(0, 4));
    first = [jy - 1, jy, jy + 1].find((n) => shift(birthdayIn(note.birthday!, n), promise.days) >= joined)!;
  }
  for (const year of [y - 1, y, y + 1, y + 2]) {
    if (first !== null && year < first) continue;
    const gift = promise && year === first ? promise : program?.on ? program : null;
    if (!gift || uses.some((u) => u.slot === "birthday" && u.card === year)) continue;
    const on = birthdayIn(note.birthday, year);
    const to = shift(on, gift.days);
    if (to >= day) return { reward: gift.reward, days: gift.days, label: rewardLabel(gift.reward), year, day: on, from: shift(on, -gift.days), to };
  }
  return null;
}

/** Their birthday reward on the day of a visit (today at Take payment, or a booking's day); null outside its days. */
export function birthdayRewardOn(note: Note, program: BirthdayProgram | null, day: string, uses: LoyaltyUse[] = []): BirthdayReward | null {
  const r = birthdayReward(note, program, day, uses);
  return r && r.from <= day ? r : null;
}

/** As Take payment offers it, next to the loyalty card's rewards. */
export function readyBirthday(r: BirthdayReward): ReadyReward {
  return { slot: "birthday", card: r.year, reward: r.reward, label: r.label, until: new Date(`${r.to}T23:59:59+01:00`).toISOString() };
}

/** "7 to 21 March", "28 December to 11 January". */
export function daysText(r: Pick<BirthdayReward, "from" | "to">): string {
  return r.from.slice(5, 7) === r.to.slice(5, 7) ? `${Number(r.from.slice(8))} to ${dayMonth(r.to)}` : `${dayMonth(r.from)} to ${dayMonth(r.to)}`;
}

/** When it's good, for the client: "Only on 14 March", "Any time from 7 to 21 March". */
export function whenText(r: Pick<BirthdayReward, "from" | "to">): string {
  return r.from === r.to ? `Only on ${dayMonth(r.to)}` : `Any time from ${daysText(r)}`;
}

/** "today", "tomorrow", "in 12 days", "in 3 weeks". */
export function birthdaySoon(days: number): string {
  return days === 0 ? "today" : days === 1 ? "tomorrow" : days < 14 ? `in ${days} days` : `in ${Math.round(days / 7)} weeks`;
}

/**
 * Which reminder is due today: "21" (about three weeks before) or "7" (the last week), else null. The
 * ref it's recorded under holds the birthday and which one, so each goes once a year.
 */
export function reminderDue(birthday: string, today: string, sent: { ref: string; at: string }[]): { ref: string; days: number; day: string } | null {
  if (!birthdayOk(birthday)) return null;
  const days = daysToBirthday(birthday, today);
  if (days > REMIND_DAYS) return null;
  const day = shift(today, days);
  const mine = sent.filter((m) => m.ref.startsWith(`${day}:`));
  const ref = `${day}:${days > LAST_REMIND_DAYS ? REMIND_DAYS : LAST_REMIND_DAYS}`;
  if (mine.some((m) => m.ref === ref)) return null;
  if (mine.some((m) => at(today) - at(watDay(m.at)) < REMIND_GAP_DAYS * DAY)) return null;
  return { ref, days, day };
}

/** The reminder, from the owner's own WhatsApp: a question they can answer in a word, the link last. */
export function birthdayMessage(a: { name: string; business: string; days: number; day: string; reward: BirthdayReward | null; link: string; /** Goes with a photo (lib/birthday-memory.ts): "Remember this look?" */ remember?: string }): string {
  const name = a.name.trim().split(/\s+/)[0] || "there";
  const hi = a.days === 0 ? `Happy birthday ${name}! 🎉 It's ${a.business}.` : `Hi ${name}! It's ${a.business} 😊 Your birthday is coming up on ${dayMonth(a.day)} 🎉`;
  const good = a.reward && (a.reward.from !== a.reward.to ? `, any time from ${daysText(a.reward)}` : a.days === 0 ? " today" : " on the day itself");
  const gift = a.reward ? ` We have ${offerWords(a.reward.label)} saved for you${good}.` : a.days === 0 ? " Come and treat yourself." : " We'd love to get you ready for it.";
  if (a.remember) return `${hi} ${a.remember}${a.reward ? gift : ""} Shall we do it again, or try something new? Pick a time here: ${a.link}`;
  return `${hi}${gift} Shall I keep a time for you? Or pick a time here: ${a.link}`;
}

/** What the owner posts on their status or sends to customers. */
export function birthdayShareText(gift: BirthdayGift, link: string): string {
  return `When's your birthday? 🎉 Add it here and get ${giftOffer(gift)}: ${link}`;
}

/** For the middle of a sentence: "free lashes with your birthday glam". */
export const giftWords = (r: LoyaltyReward) => offerWords(rewardLabel(r));


/** The same before anyone joins, so a reward for the day only says so: "free lashes, on the day itself". */
export const giftOffer = (g: BirthdayGift) => `${giftWords(g.reward)}${g.days === 0 ? ", on the day itself" : ""}`;

/** birthday_reward as the database keeps it. */
export function toGift(x: unknown): BirthdayGift | undefined {
  const g = x as { reward?: { kind?: string; text?: string; kobo?: number }; days?: number } | null;
  if (!g?.reward || typeof g.days !== "number") return undefined;
  if (g.reward.kind === "own" && g.reward.text) return { reward: { kind: "own", text: g.reward.text }, days: g.days };
  if (g.reward.kind === "amount" && g.reward.kobo) return { reward: { kind: "amount", kobo: g.reward.kobo }, days: g.days };
  return undefined;
}
