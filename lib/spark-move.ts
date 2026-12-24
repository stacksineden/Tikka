// "Move the appointment to the 28th" (24 Dec 2026): reads which booking the owner means and the day
// and time they want, the way people type it on a phone. Pure; lib/spark.ts turns it into an answer.
import { watParts } from "./bookings";

export interface MoveBookingFacts {
  id: string;
  name: string;
  service: string;
  startsAt: string;
  endsAt: string;
  status: string;
}

/** What's known so far when the assistant has asked "which one?" or "when to?" and waits for the answer. */
export interface MoveAsk {
  id?: string;
  day?: string;
  minute?: number;
}

export interface When {
  day?: string;
  minute?: number;
  /** "tomorrow morning": a part of the day without a time. */
  part?: "morning" | "afternoon" | "evening";
  /** The words left over. */
  rest: string;
}

const DAY = 86_400_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const WEEKDAY_RE = "(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)";

const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekdayOf = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();

/** The next time that date comes round (this month or a later one; a day that month doesn't have is skipped). */
function nextDate(date: number, month: number | null, today: string): string | undefined {
  const [y, m] = today.split("-").map(Number);
  for (let i = 0; i <= 12; i++) {
    const at = new Date(Date.UTC(y, m - 1 + i, date, 12));
    if (at.getUTCDate() !== date || (month !== null && at.getUTCMonth() !== month)) continue;
    const key = at.toISOString().slice(0, 10);
    if (key >= today) return key;
  }
  return undefined;
}

/** A day and a time in a few words. `sameDay`: the booking's own day, for "next week". */
export function readWhen(text: string, today: string, sameDay?: string): When {
  let s = ` ${text.toLowerCase().replace(/[’`]/g, "'").replace(/'s\b/g, "")} `;
  const out: When = { rest: "" };
  const take = (re: RegExp, found: (m: RegExpExecArray) => void) => {
    const m = re.exec(s);
    if (!m) return false;
    found(m);
    s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length);
    return true;
  };
  const month = (w: string) => MONTHS.indexOf(w.slice(0, 3));

  // A date first: "28 Dec", "Dec 28th", "28/12", "the 28th".
  const dated =
    take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`), (m) => (out.day = nextDate(Number(m[1]), month(m[2]), today))) ||
    take(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:am|pm|:))`), (m) => (out.day = nextDate(Number(m[2]), month(m[1]), today))) ||
    take(/\b(\d{1,2})\/(\d{1,2})\b/, (m) => (out.day = nextDate(Number(m[1]), Number(m[2]) - 1, today))) ||
    take(/\b(\d{1,2})\s?(?:st|nd|rd|th)\b/, (m) => (out.day = nextDate(Number(m[1]), null, today)));
  const nextWeek = !dated && take(/\bnext week\b/, () => {});
  const weekday = take(new RegExp(`\\b(next\\s+|this\\s+)?${WEEKDAY_RE}\\b`), (m) => {
    if (dated) return;
    const wd = WEEKDAYS.indexOf(m[2].slice(0, 3));
    let n = (wd - weekdayOf(today) + 7) % 7;
    if (n === 0 && m[1]?.trim() === "next") n = 7;
    // "Tuesday next week": the week that starts on the coming Monday.
    if (nextWeek) n = ((8 - weekdayOf(today)) % 7 || 7) + ((wd + 6) % 7);
    out.day = addDays(today, n);
  });
  if (nextWeek && !weekday) out.day = addDays(sameDay ?? today, 7);
  if (!out.day)
    void (
      take(/\bday after (?:tomorrow|tmrw|tmr)\b/, () => (out.day = addDays(today, 2))) ||
      take(/\b(?:tomorrow|tommorow|tomorow|tmrw|tmr|2moro)\b/, () => (out.day = addDays(today, 1))) ||
      take(/\b(?:today|tonight)\b/, () => (out.day = today))
    );

  // "by 2 hours" isn't a time of day.
  take(/\b\d+\s*(?:hours?|hrs?|minutes?|mins?)\b/, () => {});
  const clock = (h: number, m: number) => {
    if (h < 24 && m < 60) out.minute = h * 60 + m;
  };
  void (
    take(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.?|p\.m\.?)(?![a-z])/, (m) => {
      if (Number(m[1]) <= 12) clock((Number(m[1]) % 12) + (m[3][0] === "p" ? 12 : 0), Number(m[2] ?? 0));
    }) ||
    take(/\b(?:12\s+)?(?:noon|midday)\b/, () => clock(12, 0)) ||
    // "3:30" in a shop's day is the afternoon; "15:30" and "9:30" are themselves.
    take(/\b(\d{1,2}):(\d{2})\b/, (m) => clock(Number(m[1]) + (Number(m[1]) >= 1 && Number(m[1]) <= 7 ? 12 : 0), Number(m[2])))
  );
  take(/\b(morning|afternoon|evening)\b/, (m) => (out.part = m[1] as When["part"]));
  // A number on its own: "the 28", "to 28 at 3".
  for (let i = 0; i < 2; i++)
    take(/\b(the\s+)?(\d{1,2})\b/, (m) => {
      const n = Number(m[2]);
      if (!out.day && n >= 1 && n <= 31 && (m[1] || n > 12)) out.day = nextDate(n, null, today);
      else if (out.minute === undefined && n >= 1 && n <= 12) {
        const h = out.part === "morning" ? n % 12 : out.part ? (n % 12) + 12 : n <= 7 || n === 12 ? (n % 12) + 12 : n;
        clock(h, 0);
      }
    });
  if (out.minute !== undefined) delete out.part;
  if (out.day === undefined) delete out.day;
  out.rest = s.replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  return out;
}

/** Words that say nothing about which booking. */
const PLAIN = new Set(
  ("a an the my your our their his her him them it this that these one can could we you i me us to for from on at in by of and or is was be " +
    "please pls plz abeg kindly just now ok okay yes want wants need needs like would will should do how does lets let help " +
    "appointment appointments appt booking bookings booked session date time day client clients customer customers slot " +
    "instead o clock around about back up forward new another different later earlier next week morning afternoon evening not so then hi hey hello sam spark").split(" "),
);
const words = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
const tellingWords = (s: string) => words(s).filter((w) => w.length > 1 && !PLAIN.has(w));

const MOVE_RE = /\b(?:move|moving|shift|reschedule|rescheduling|re-schedule|postpone|postponing)\b/i;
/** These also mean other things ("change my price"), so they need a booking word or a customer's name. */
const MAYBE_MOVE_RE = /\b(?:change|changing|push|bring)\b/i;

export type MoveRead =
  | { kind: "none" }
  /** Nothing is booked. */
  | { kind: "nothing" }
  /** More than one could be meant (`unknown`: they named someone or something not booked). */
  | { kind: "which"; choices: MoveBookingFacts[]; unknown: boolean; when: When }
  | { kind: "one"; booking: MoveBookingFacts; when: When };

/** Which booking, and when to. `asked`: what the assistant already knows from the question it just asked. */
export function readMove(text: string, bookings: MoveBookingFacts[], now: string, asked?: MoveAsk): MoveRead {
  const today = watParts(now).day;
  const open = bookings
    .filter((b) => b.status === "booked" && watParts(b.startsAt).day >= today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const verb = MOVE_RE.exec(text) ?? MAYBE_MOVE_RE.exec(text);

  if (!verb) {
    // The answer to "which one?" or "when to?".
    if (!asked) return { kind: "none" };
    const known = open.find((b) => b.id === asked.id);
    if (known) {
      const when = readWhen(text, today, watParts(known.startsAt).day);
      if (tellingWords(when.rest).length || (!when.day && when.minute === undefined && !when.part)) return { kind: "none" };
      return { kind: "one", booking: known, when: { ...when, day: when.day ?? asked.day, minute: when.minute ?? asked.minute } };
    }
    const said = readWhen(text, today);
    const picked = pick(open, said, said.rest);
    const saidNothing = !tellingWords(said.rest).length && !said.day && said.minute === undefined;
    if (picked.unknown || saidNothing) return { kind: "none" };
    const when: When = { day: asked.day, minute: asked.minute, rest: "" };
    return picked.list.length === 1 ? { kind: "one", booking: picked.list[0], when } : { kind: "which", choices: picked.list, unknown: false, when };
  }

  const all = text.slice(verb.index + verb[0].length);
  if (!MOVE_RE.test(text)) {
    const names = new Set(open.flatMap((b) => words(b.name)));
    if (!/\b(?:appointment|appt|booking|session)s?\b/i.test(text) && !words(all).some((w) => names.has(w))) return { kind: "none" };
  }
  if (!open.length) return { kind: "nothing" };

  // "Ola's appointment | to | the 28th": before the last "to" says which, after it says when.
  let from = "";
  let to = all;
  const cut = [...all.matchAll(/\b(?:to|till|until)\b/gi)].at(-1) ?? [...all.matchAll(/\bfor\b/gi)].at(-1);
  if (cut) {
    from = all.slice(0, cut.index);
    to = all.slice(cut.index! + cut[0].length);
  } else {
    // "move tomorrow's appointment", "move the 1pm booking": that says which one, not when to.
    const own = /^.*\b(?:today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}(?::\d{2})?\s*[ap]m)(?:['’]?s)?\s+(?:appointment|appt|booking|session|client|customer|one)\b/i.exec(all);
    if (own) {
      from = own[0];
      to = all.slice(own[0].length);
    }
  }
  const source = readWhen(from, today);
  const first = readWhen(to, today);
  const got = pick(open, source, `${source.rest} ${first.rest}`);
  if (got.unknown || got.list.length !== 1) return { kind: "which", choices: got.list.length ? got.list : open, unknown: got.unknown, when: first };
  const booking = got.list[0];
  return { kind: "one", booking, when: readWhen(to, today, watParts(booking.startsAt).day) };
}

/** The bookings that fit a name, a service, a day and a time. */
function pick(open: MoveBookingFacts[], at: When, rest: string): { list: MoveBookingFacts[]; unknown: boolean } {
  const said = tellingWords(rest);
  let list = open;
  if (said.length) {
    const byName = open.filter((b) => words(b.name).some((w) => said.includes(w)));
    const byService = open.filter((b) => words(b.service).some((w) => said.includes(w)));
    list = byName.length ? byName : byService;
    if (!list.length) return { list: open, unknown: true };
  }
  const fits = list.filter((b) => {
    const p = watParts(b.startsAt);
    return (!at.day || p.day === at.day) && (at.minute === undefined || p.minute === at.minute);
  });
  return fits.length ? { list: fits, unknown: false } : { list, unknown: true };
}
