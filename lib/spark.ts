// Spark, the owner's assistant (docs/SPARK.md, the 17 Dec 2026 build plan): the preview of 20 Dec 2026,
// made real without AI on 22 Dec 2026 (Tikka Plus phase 2). Spark's answers are worked out here from
// the business's own facts (lib/spark-data.ts) and written in plain words. When the AI comes, it
// writes the words; what it may do stays the same:
//   - it never messages anyone without the owner's tap (every message opens their own WhatsApp);
//   - it never changes anything without the owner's Approve (an approve card carries its `act`, which
//     app/app/spark-actions.ts checks and runs through the same functions as Today and Calendar);
//   - it never confirms a payment or promises a discount the owner didn't set;
//   - owners only (rule 4: staff never see numbers).
// Pure: no database, no clock of its own (facts.now).
import { openRange, watInstant, watParts } from "./bookings";
import { slotLabel } from "./booking";
import { SETUP_ASK, type SetupJob } from "./spark-setup";
import { bestLine, dayNames, fillDayAsk, type BestDaysResult } from "./best-days";
import { readMove, type MoveAsk } from "./spark-move";
import type { OpeningHours } from "./types";

export interface SparkBooking {
  id: string;
  name: string;
  phone?: string;
  service: string;
  startsAt: string;
  endsAt: string;
  status: string;
  /** Left to pay on it. */
  leftKobo: number;
  /** Its pass, for "Still good for you?". */
  token?: string;
  /** Its bill once it's marked paid (a payment goes onto it). */
  saleId?: string;
}

/** What an approve card does once the owner taps Approve. The server checks every part again. */
export type SparkAct =
  | { kind: "pay_sale"; saleId: string; kobo: number; method: "cash" | "transfer" | "card" }
  | { kind: "pay_booking"; bookingId: string; kobo: number; method: "cash" | "transfer" | "card" }
  | { kind: "move"; bookingId: string; startsAt: string; force: boolean }
  | { kind: "block"; startsAt: string; endsAt: string; note: string };

export interface SparkPerson {
  name: string;
  phone?: string;
  /** Why Spark would ask them: "Due back · knotless 6 weeks ago", "One visit from a free wash". */
  why: string;
  /** How sure a fit: lower first. */
  rank: number;
  /** Why now, said to them, for the message (lib/follow-up.ts, lib/spark-people.ts). */
  ask?: SlotAsk;
}

/** The reason to come in, in the owner's voice, for a message about one free time. */
export interface SlotAsk {
  /** "It's been 4 weeks since your classic lashes, so you might be due for the next one." */
  words: string;
  /** Its last day (YYYY-MM-DD), when it runs out: never said for a time after it. */
  until?: string;
  /** Its first day, when it isn't good yet (a birthday reward), and what to say for a time before it. */
  from?: string;
  early?: string;
  /** The card's link token, so booking from the message uses the reward. */
  tikka?: string;
}

export interface SparkFacts {
  business: string;
  /** The owner's first name, for "Good morning, Funmi". */
  owner: string;
  /** Their page: usetikka.com/<slug>. */
  link: string;
  now: string;
  hours?: OpeningHours;
  services: { name: string; price: string; minutes?: number }[];
  /** Today and the next 7 days, not cancelled. */
  bookings: SparkBooking[];
  /** Bookings after that, up to a year: only for finding one to move. */
  later?: SparkBooking[];
  /** Balances from earlier days. */
  owed: {
    name: string;
    phone?: string;
    item: string;
    owedKobo: number;
    at: string;
    saleId?: string;
  }[];
  /** People worth asking to fill a free time (Follow up's list, open Tikkas, not back). */
  people: SparkPerson[];
  money: {
    monthInKobo: number;
    monthSpentKobo: number;
    lastMonthInKobo: number;
    weekInKobo: number;
  };
  /** The demo has few past customers, so `people` holds made-up ones: say so. */
  examplePeople?: boolean;
  /** The assistant's name (lib/assistant-name.ts), for the words it leaves behind, like a block's note. */
  assistant?: string;
  /** Where the business is ("Lekki, Lagos"), and whether it goes to customers, for the saved answers. */
  place?: string;
  goesToCustomers?: boolean;
  /** The owner's own saved answers (20261231690000_spark_replies.sql). */
  saved?: SavedReply[];
  /** Which days and services bring in the most (lib/best-days.ts). */
  best?: BestDaysResult;
  /** What's worth setting up, most useful first (lib/spark-setup.ts). */
  setup?: SetupJob[];
}

/** An answer the owner keeps for what customers ask most. */
export interface SavedReply {
  id: string;
  title: string;
  body: string;
}

/** A line of a list card: a person and the message Spark wrote for them. */
export interface SparkRow {
  name: string;
  detail: string;
  /** The WhatsApp message, ready (the owner can change it before sending). */
  message?: string;
  phone?: string;
}

export type SparkCard =
  | {
      kind: "people";
      title: string;
      rows: SparkRow[];
      action: "Send" | "Remind";
    }
  | {
      kind: "day";
      title: string;
      rows: { time: string; name: string; service: string; money: string }[];
      /** That day's own screen. */
      open: { label: string; href: string };
    }
  | {
      kind: "numbers";
      title: string;
      items: { label: string; value: string }[];
      note?: string;
    }
  | {
      kind: "approve";
      title: string;
      lines: string[];
      approve: string;
      done: string;
      /** What Approve does (none: only a preview of it). */
      act?: SparkAct;
      /** After it's done: a message to the customer from the owner's WhatsApp. */
      tell?: { phone?: string; text: string };
    }
  | {
      kind: "draft";
      title: string;
      text: string;
      phone?: string;
      /** A saved answer: save the owner's version (no id: a ready one; id: their own, which can also be removed). */
      saved?: { id?: string };
    }
  /** One setting to save here instead of finding its screen. */
  | { kind: "setup"; job: SetupJob }
  /** Without Tikka Plus: what Spark would do, and the way to get it. */
  | { kind: "plus"; title: string; lines: string[] }
  | {
      kind: "gap";
      title: string;
      detail: string;
      rows: SparkRow[];
      status: string;
    };

export interface SparkReply {
  text: string;
  cards: SparkCard[];
  /** What to ask next, as tappable chips. */
  next: string[];
  /** It asked which booking or when to: the owner's next words may be the answer. */
  asked?: MoveAsk;
}

export const SPARK_ASKS = [
  "What's my day like?",
  "Who owes me?",
  "Fill my empty slots",
  "Saved answers",
  "Reply for me",
  "How much did I make this month?",
  "Which are my best days?",
  "Remind tomorrow's clients",
] as const;

const naira = (kobo: number) =>
  "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const DAY = 86_400_000;
const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const dayKey = (iso: string | Date) => watParts(iso).day;
const weekdayOf = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();
const addDays = (key: string, n: number) =>
  new Date(Date.parse(`${key}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** "today", "tomorrow", else "Thursday". */
export function dayName(key: string, today: string): string {
  if (key === today) return "today";
  if (key === addDays(today, 1)) return "tomorrow";
  return WEEKDAY_NAMES[weekdayOf(key)];
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "10am" or "2:30pm" (slotLabel without ":00"). */
const shortTime = (minute: number) => slotLabel(minute).replace(":00", "");

export interface Gap {
  day: string;
  from: number;
  to: number;
}

/**
 * Empty stretches of at least `min` minutes in the open hours of the next `days` days (today counts
 * from now): what's left after the bookings. Capacity is left out (one chair), so it's a hint for the
 * owner, not a promise of free times; the booking page still works those out itself.
 */
export function emptyStretches(
  f: Pick<SparkFacts, "hours" | "bookings" | "now">,
  days = 3,
  min = 120,
): Gap[] {
  const now = new Date(f.now);
  const today = dayKey(now);
  const out: Gap[] = [];
  for (let i = 0; i <= days; i++) {
    const day = addDays(today, i);
    const range = openRange(f.hours, weekdayOf(day));
    if (!range) continue;
    let [from] = range;
    const to = range[1];
    if (i === 0)
      from = Math.max(from, Math.ceil((watParts(now).minute + 30) / 30) * 30);
    const busy = f.bookings
      .filter(
        (b) =>
          dayKey(b.startsAt) === day &&
          b.status !== "cancelled" &&
          b.status !== "no_show",
      )
      .map(
        (b) =>
          [
            watParts(b.startsAt).minute,
            dayKey(b.endsAt) === day ? watParts(b.endsAt).minute : 24 * 60,
          ] as [number, number],
      )
      .sort((a, b) => a[0] - b[0]);
    let at = from;
    for (const [a, b] of busy) {
      if (a - at >= min && a <= to)
        out.push({ day, from: at, to: Math.min(a, to) });
      at = Math.max(at, b);
    }
    if (to - at >= min) out.push({ day, from: at, to });
  }
  return out;
}

/** "Thursday 10am–12pm" */
export function gapLabel(g: Gap, today: string): string {
  return `${capital(dayName(g.day, today))} ${shortTime(g.from)}–${shortTime(g.to)}`;
}

/** The message for asking someone to take a free time, as the owner would write it. */
export function slotMessage(
  p: SparkPerson,
  g: Gap,
  f: Pick<SparkFacts, "business" | "link" | "now">,
): string {
  const when = `${dayName(g.day, dayKey(f.now))} at ${shortTime(g.from)}`;
  // A reward that runs out before the free time isn't promised for it.
  const ask = p.ask && !(p.ask.until && p.ask.until < g.day) ? p.ask : undefined;
  const words = ask?.from && ask.early && g.day < ask.from ? ask.early : ask?.words;
  const lead = words ? `${words} ` : "";
  return `Hi ${first(p.name)}, it's ${f.business}. ${lead}I have ${when} free. Shall I book you in?\nOr pick a time here: ${f.link}${ask?.tikka ? `?tikka=${encodeURIComponent(ask.tikka)}` : ""}`;
}

/** The morning brief at the top of Spark: what today holds, in one breath, and what Spark found. */
/**
 * Without Tikka Plus (docs/PLUS_PHASES.md): Spark says what it found in counts, never names or
 * numbers, and what it would do with Tikka Plus. `asked`: what the owner typed or tapped.
 */
export function sparkLocked(f: SparkFacts, asked?: string): SparkReply {
  const today = dayKey(f.now);
  const todays = f.bookings.filter((b) => dayKey(b.startsAt) === today && b.status !== "cancelled").length;
  const owedTotal = f.owed.reduce((n, o) => n + o.owedKobo, 0);
  const gaps = emptyStretches(f);
  const people = f.examplePeople ? 0 : f.people.length;
  const found = [
    todays ? `${todays === 1 ? "1 appointment" : `${todays} appointments`} today` : "",
    f.owed.length ? `${naira(owedTotal)} owed to you from earlier days` : "",
    gaps.length ? `${gaps.length === 1 ? "1 empty stretch" : `${gaps.length} empty stretches`} in the next 3 days` : "",
    people ? `${people === 1 ? "1 client" : `${people} clients`} worth a message` : "",
  ].filter(Boolean);
  return {
    text: asked
      ? "I can do that with Tikka Plus. Here's what I'd find for you every day:"
      : found.length
        ? `I looked at your business: ${found.join(", ")}.`
        : "I'll find who to message, who owes you and your empty times, every day.",
    cards: [
      {
        kind: "plus",
        title: "Your assistant comes with Tikka Plus",
        lines: [
          "Your day each morning, and who to remind for tomorrow",
          "Who owes you, with a reminder written for each",
          "People to fill your empty times, with the message ready",
          "Replies to clients with your real prices and free times",
          "\"Bisi paid 5k cash\", \"Move Tola to 3pm\": done when you approve",
        ],
      },
    ],
    next: [],
  };
}

export function sparkBrief(f: SparkFacts): SparkReply {
  const now = new Date(f.now);
  const today = dayKey(now);
  const hour = watParts(now).minute / 60;
  const hello = `${hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, ${f.owner}.`;
  const todays = f.bookings.filter(
    (b) => dayKey(b.startsAt) === today && b.status !== "cancelled",
  );
  const owedTotal = f.owed.reduce((n, o) => n + o.owedKobo, 0);
  const gaps = emptyStretches(f);
  const parts = [
    todays.length
      ? `${todays.length === 1 ? "1 appointment" : `${todays.length} appointments`} today, first ${first(todays[0].name)} at ${shortTime(watParts(todays[0].startsAt).minute)}.`
      : "Nothing booked today.",
    f.owed.length
      ? `${f.owed.length === 1 ? "1 person owes" : `${f.owed.length} people owe`} you ${naira(owedTotal)}.`
      : "Nobody owes you money.",
    gaps.length
      ? `${gapLabel(gaps[0], today)} is empty: I can find people to ask.`
      : "",
  ].filter(Boolean);
  const setup = f.setup ?? [];
  if (setup.length) parts.push("\n\nAnd one quick thing when you have a minute:");
  const next = [
    gaps.length ? "Fill my empty slots" : "",
    f.owed.length ? "Who owes me?" : "",
    "What's my day like?",
    "Saved answers",
  ].filter(Boolean);
  return { text: `${hello} ${parts.join(" ").replace(" \n", "\n")}`, cards: setup.slice(0, 1).map((job) => ({ kind: "setup", job })), next };
}

/** "Help me set things up": one job at a time, saved in the chat. */
export function setUpNext(f: SparkFacts): SparkReply {
  const list = f.setup ?? [];
  if (!list.length)
    return { text: "Everything's set up. I'll tell you if I notice something else.", cards: [], next: ["What's my day like?", "Fill my empty slots"] };
  return {
    text: list.length === 1 ? "Just this one left." : list.length <= 3 ? `${list.length} quick things left. Here's the next one:` : "Let's do one at a time. This one helps most:",
    cards: [{ kind: "setup", job: list[0] }],
    next: ["What's my day like?"],
  };
}

/** "Who owes me?" */
export function whoOwes(f: SparkFacts): SparkReply {
  if (!f.owed.length)
    return {
      text: "Nobody owes you money right now. 🎉",
      cards: [],
      next: ["What's my day like?", "How much did I make this month?"],
    };
  const total = f.owed.reduce((n, o) => n + o.owedKobo, 0);
  return {
    text: `${f.owed.length === 1 ? "1 person owes" : `${f.owed.length} people owe`} you ${naira(total)}. I wrote each a gentle reminder. Tap Send and WhatsApp opens with it.`,
    cards: [
      {
        kind: "people",
        title: "Who owes you",
        action: "Remind",
        rows: f.owed.map((o) => ({
          name: o.name,
          phone: o.phone,
          detail: `${naira(o.owedKobo)} · ${o.item}`,
          message: `Hi ${first(o.name)}, it's ${f.business}. Thank you for coming in for ${o.item}. Just a reminder of the ${naira(o.owedKobo)} left. You can send it by transfer whenever you're ready. Thank you!`,
        })),
      },
    ],
    next: ["Fill my empty slots", "What's my day like?"],
  };
}

/** "What's my day like?" */
export function myDay(
  f: SparkFacts,
  which: "today" | "tomorrow" = "today",
): SparkReply {
  const today = dayKey(f.now);
  const day = which === "today" ? today : addDays(today, 1);
  const list = f.bookings
    .filter((b) => dayKey(b.startsAt) === day && b.status !== "cancelled")
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (!list.length) {
    return {
      text: `Nothing booked ${which}. Want me to find people to ask?`,
      cards: [],
      next: [
        "Fill my empty slots",
        which === "today" ? "What about tomorrow?" : "What's my day like?",
      ],
    };
  }
  const left = list.reduce((n, b) => n + b.leftKobo, 0);
  return {
    text: `${list.length === 1 ? "1 appointment" : `${list.length} appointments`} ${which}${left ? `, ${naira(left)} still to collect` : ", all paid"}.`,
    cards: [
      {
        kind: "day",
        title: capital(
          which === "today"
            ? "today"
            : `tomorrow, ${WEEKDAY_NAMES[weekdayOf(day)]}`,
        ),
        rows: list.map((b) => ({
          time: shortTime(watParts(b.startsAt).minute),
          name: b.name,
          service: b.service,
          money: b.leftKobo ? `${naira(b.leftKobo)} to collect` : "Paid",
        })),
        open: which === "today" ? { label: "Open Today", href: "/app" } : { label: "See it on your calendar", href: `/app/bookings#day-${day}` },
      },
    ],
    next:
      which === "today"
        ? ["Remind tomorrow's clients", "Who owes me?"]
        : ["Remind tomorrow's clients", "Fill my empty slots"],
  };
}

/** "Remind tomorrow's customers": "Still good for you?" with their pass. */
export function remindTomorrow(f: SparkFacts): SparkReply {
  const tomorrow = addDays(dayKey(f.now), 1);
  const list = f.bookings
    .filter((b) => dayKey(b.startsAt) === tomorrow && b.status === "booked")
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (!list.length)
    return {
      text: "Nobody is booked for tomorrow yet.",
      cards: [],
      next: ["Fill my empty slots"],
    };
  return {
    text: `${list.length === 1 ? "1 client" : `${list.length} clients`} tomorrow. A quick "still good?" cuts no-shows. Here they are, written for you.`,
    cards: [
      {
        kind: "people",
        title: "Tomorrow",
        action: "Send",
        rows: list.map((b) => ({
          name: b.name,
          phone: b.phone,
          detail: `${shortTime(watParts(b.startsAt).minute)} · ${b.service}${b.leftKobo ? ` · ${naira(b.leftKobo)} to pay` : ""}`,
          message: `Hi ${first(b.name)}, it's ${f.business}. Just checking you're still good for ${b.service} tomorrow at ${shortTime(watParts(b.startsAt).minute)}?${b.token ? `\nYour booking: https://usetikka.com/bk/${b.token}` : ""}`,
        })),
      },
    ],
    next: ["What's my day like?", "Who owes me?"],
  };
}

/** "Fill my empty slots": the next empty stretches, who to ask for each, and the status picture. With a
 * weekday ("Fill my Tuesday"), the empty times on the next one. */
export function fillSlots(f: SparkFacts, weekday?: number): SparkReply {
  const today = dayKey(f.now);
  const only = weekday === undefined ? null : WEEKDAY_NAMES[weekday];
  const gaps = (only ? emptyStretches(f, 7).filter((g) => weekdayOf(g.day) === weekday) : emptyStretches(f)).slice(0, 2);
  if (!gaps.length)
    return {
      text: only ? `No long empty times this ${only}.` : "Your next 3 days are full. Nice. I'll tell you when something opens up.",
      cards: [],
      next: ["What's my day like?"],
    };
  const people = [...f.people]
    .sort((a, b) => a.rank - b.rank)
    .filter((p) => p.phone);
  const per = Math.max(2, Math.ceil(Math.min(people.length, 8) / gaps.length));
  const cards: SparkCard[] = gaps.map((g, i) => ({
    kind: "gap",
    title: `${gapLabel(g, today)} is empty`,
    detail: people.length
      ? "I picked these people for it. Each message is written for you."
      : "Nobody on your list fits yet. Post it on your status:",
    rows: people
      .slice(i * per, i * per + per)
      .map((p) => ({
        name: p.name,
        phone: p.phone,
        detail: p.why,
        message: slotMessage(p, g, f),
      })),
    status: `Free ${dayName(g.day, today)} ${shortTime(g.from)}–${shortTime(g.to)} · Book here: ${f.link}`,
  }));
  const asked = cards.reduce(
    (n, c) => n + (c.kind === "gap" ? c.rows.length : 0),
    0,
  );
  return {
    text: [
      `${gaps.length === 1 ? "1 empty stretch" : `${gaps.length} empty stretches`} ${only ? `on ${only}` : "in the next 3 days"}.`,
      asked ? `I picked ${asked} people to ask.` : "",
      f.examplePeople ? "(Demo: these people are examples.)" : "",
    ]
      .filter(Boolean)
      .join(" "),
    cards,
    next: ["Who owes me?", "What's my day like?"],
  };
}

/** "Which days are my best?" */
export function myBestDays(f: SparkFacts): SparkReply {
  if (!f.best?.ready)
    return { text: "I can't tell yet. I need about a month of visits marked on Today, then I'll show you your best days.", cards: [], next: ["What's my day like?", "Fill my empty slots"] };
  const r = f.best.r;
  const lines = [bestLine(r)];
  if (r.quiet) lines.push(`${dayNames([r.quiet])} are quiet.`);
  if (r.rates.length) lines.push(`${r.rates[0].name} brings in the most for your time, about ${naira(r.rates[0].koboPerHour)} an hour.`);
  return {
    text: lines.join(" "),
    cards: [
      {
        kind: "numbers",
        title: "An average day",
        items: r.days.map((d) => ({ label: d.name, value: d.kobo > 0 ? naira(d.averageKobo) : d.visits ? `${d.visits} ${d.visits === 1 ? "visit" : "visits"}` : "Nobody" })),
        note: `From the last ${r.weeks} weeks.`,
      },
    ],
    next: [r.quiet ? fillDayAsk(r.quiet.name) : "Fill my empty slots", "How much did I make this month?"],
  };
}

/** "How much did I make this month?" */
export function monthMoney(f: SparkFacts): SparkReply {
  const m = f.money;
  const kept = m.monthInKobo - m.monthSpentKobo;
  const vs = m.lastMonthInKobo
    ? Math.round(
        ((m.monthInKobo - m.lastMonthInKobo) / m.lastMonthInKobo) * 100,
      )
    : null;
  return {
    text: `So far this month ${naira(m.monthInKobo)} came in and you spent ${naira(m.monthSpentKobo)}, so you kept ${naira(kept)}.${vs === null ? "" : vs >= 0 ? ` That's ${vs}% more than last month at this point.` : ` That's ${-vs}% less than last month.`}`,
    cards: [
      {
        kind: "numbers",
        title: "This month",
        items: [
          { label: "Came in", value: naira(m.monthInKobo) },
          { label: "Spent", value: naira(m.monthSpentKobo) },
          { label: "Kept", value: naira(kept) },
          { label: "This week", value: naira(m.weekInKobo) },
        ],
        note: "From what you recorded on Today and Money.",
      },
    ],
    next: ["Who owes me?", "Fill my empty slots"],
  };
}

// ------------------------------------------------------------------ doing things by asking

const NAIRA_RE = /₦?\s?(\d[\d,]*(?:\.\d+)?)\s*(k|K)?/;
function amountIn(text: string): number | null {
  const m = NAIRA_RE.exec(text.replace(/naira/i, ""));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return n > 0 ? Math.round(n * 100) : null;
}
/** The person a message is about: a name that matches today's and coming bookings or who owes. */
function whoIn(text: string, f: SparkFacts): string | null {
  const names = [
    ...f.bookings.map((b) => b.name),
    ...f.owed.map((o) => o.name),
    ...f.people.map((p) => p.name),
  ];
  const words = text.toLowerCase().split(/[^a-z]+/);
  return names.find((n) => words.includes(first(n).toLowerCase())) ?? null;
}

/** "Ada paid ₦10,000 cash": a card to approve, nothing recorded until then. */
export function recordPayment(text: string, f: SparkFacts): SparkReply | null {
  if (!/\bpaid\b|\bsent\b|\btransferred\b/i.test(text)) return null;
  const kobo = amountIn(text);
  const name = whoIn(text, f);
  if (!kobo || !name) return null;
  const how = /transfer|sent/i.test(text)
    ? "transfer"
    : /card|pos/i.test(text)
      ? "card"
      : "cash";
  const owes = f.owed.find((o) => o.name === name) ?? null;
  const booking =
    f.bookings.find((b) => b.name === name && b.leftKobo > 0) ?? null;
  const left = owes?.owedKobo ?? booking?.leftKobo ?? null;
  const after = left == null ? null : Math.max(0, left - kobo);
  return {
    text:
      how === "transfer"
        ? `Check your bank app first: I can't see your bank, so only you can say it came in.`
        : `Here's what I'll save. Nothing changes until you approve.`,
    cards: [
      {
        kind: "approve",
        title: `Record ${first(name)}'s payment`,
        lines: [
          `${naira(kobo)} by ${how}, today`,
          owes
            ? `For ${owes.item}`
            : booking
              ? `For ${booking.service}`
              : "As a payment towards their bill",
          after == null
            ? ""
            : after === 0
              ? "Paid in full after this"
              : `${naira(after)} still left after this`,
        ].filter(Boolean),
        approve: "Approve",
        done: `Saved. ${first(name)} paid ${naira(kobo)} by ${how}.${after ? ` ${naira(after)} still left.` : after === 0 ? " Paid in full." : ""}`,
        act: owes?.saleId
          ? { kind: "pay_sale", saleId: owes.saleId, kobo, method: how }
          : booking?.saleId
            ? { kind: "pay_sale", saleId: booking.saleId, kobo, method: how }
            : booking
              ? { kind: "pay_booking", bookingId: booking.id, kobo, method: how }
              : undefined,
      },
    ],
    next: ["Who owes me?", "What's my day like?"],
  };
}

/** "tomorrow", else "Monday 28 Dec": a move can go weeks ahead, so the date is always there. */
function dateName(key: string, today: string): string {
  const name = dayName(key, today);
  if (name === "today" || name === "tomorrow") return name;
  return `${name} ${new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`;
}
const whenText = (day: string, minute: number, today: string) => `${dateName(day, today)} at ${shortTime(minute)}`;
/** A chip for one booking: "Ola · Monday 28 Dec 1pm". */
const bookingChip = (b: { name: string; startsAt: string }, today: string) => {
  const p = watParts(b.startsAt);
  return `${first(b.name)} · ${capital(dateName(p.day, today))} ${shortTime(p.minute)}`;
};

/**
 * "Move Tola to 3pm", "Can we move the appointment to the 28th" (lib/spark-move.ts reads it). A day
 * without a time keeps the time; what's missing is asked for, never guessed.
 */
export function moveBooking(text: string, f: SparkFacts, asked?: MoveAsk): SparkReply | null {
  const all = [...f.bookings, ...(f.later ?? [])];
  const read = readMove(text, all, f.now, asked);
  if (read.kind === "none") return null;
  if (read.kind === "nothing") return { text: "Nothing is booked, so there's nothing to move.", cards: [], next: ["What's my day like?", "Fill my empty slots"] };
  const today = dayKey(f.now);
  if (read.kind === "which") {
    const { day, minute } = read.when;
    return {
      text: read.unknown ? "I couldn't tell which booking you mean. Which one should I move?" : "Which booking should I move?",
      cards: [],
      next: read.choices.slice(0, 5).map((b) => bookingChip(b, today)),
      asked: { day, minute },
    };
  }
  const b = all.find((x) => x.id === read.booking.id)!;
  const who = first(b.name);
  const own = watParts(b.startsAt);
  const len = (Date.parse(b.endsAt) - Date.parse(b.startsAt)) / 60_000;
  const { when } = read;
  const askWhen = (say: string): SparkReply => ({
    text: say,
    cards: [],
    next: emptyStretches(f, 7, len)
      .filter((g) => g.day !== own.day && g.from <= own.minute && own.minute + len <= g.to)
      .slice(0, 3)
      .map((g) => `${capital(dateName(g.day, today))} ${shortTime(own.minute)}`),
    asked: { id: b.id },
  });
  if (!when.day && when.minute === undefined && !when.part)
    return askWhen(`When should I move ${who}'s ${b.service} to? It's ${whenText(own.day, own.minute, today)} now. Tell me the day, the time, or both.`);
  const day = when.day ?? own.day;
  if (when.minute === undefined && when.part) {
    const [from, to] = PART_MINUTES[when.part];
    if (own.minute < from || own.minute >= to)
      return { text: `What time ${dateName(day, today)} ${when.part}?`, cards: [], next: [], asked: { id: b.id, day } };
  }
  const minute = when.minute ?? own.minute;
  const start = watInstant(day, minute);
  if (start === Date.parse(b.startsAt)) return askWhen(`${who} is already booked for ${whenText(day, minute, today)}. When should I move it to?`);
  if (start <= Date.parse(f.now)) return askWhen(`${capital(whenText(day, minute, today))} has already passed. When should I move ${who} to?`);
  const clash = all.find(
    (x) =>
      x.id !== b.id &&
      x.status !== "cancelled" &&
      x.status !== "no_show" &&
      Date.parse(x.startsAt) < start + len * 60_000 &&
      Date.parse(x.endsAt) > start,
  );
  const range = openRange(f.hours, weekdayOf(day));
  const outside = !range || minute < range[0] || minute + len > range[1];
  const to = whenText(day, minute, today);
  return {
    text: clash
      ? `${first(clash.name)} is booked then (${shortTime(watParts(clash.startsAt).minute)}). Still move ${who}?`
      : !range
        ? `You're closed on ${WEEKDAY_NAMES[weekdayOf(day)]}s. Still move ${who}?`
        : outside
          ? `That's outside your opening hours. Still move ${who}?`
          : `Here's the change. After you approve, tell ${who} from your WhatsApp.`,
    cards: [
      {
        kind: "approve",
        title: `Move ${who}'s ${b.service}`,
        lines: [
          `From ${whenText(own.day, own.minute, today)}`,
          `To ${to}${when.minute === undefined ? " (same time)" : ""}`,
        ],
        approve: "Approve",
        done: `Moved. ${who} is now booked for ${to}.`,
        act: { kind: "move", bookingId: b.id, startsAt: new Date(start).toISOString(), force: !!clash || outside },
        tell: {
          phone: b.phone,
          text: `Hi ${who}, I've moved your ${b.service} to ${to}. Is that still good for you?`,
        },
      },
    ],
    next: ["What's my day like?"],
  };
}

/** The minutes of the day each part covers (WAT). */
const PART_MINUTES: Record<string, [number, number]> = {
  morning: [0, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 24 * 60],
  "the whole day": [0, 24 * 60],
};

/** "Block Friday afternoon" / "I'm off tomorrow" */
export function blockTime(text: string, f: SparkFacts): SparkReply | null {
  if (!/\bblock\b|\bi'?m off\b|\bclose\b|\bnot working\b/i.test(text))
    return null;
  const today = dayKey(f.now);
  const wd = WEEKDAY_NAMES.findIndex((d) =>
    new RegExp(`\\b${d}\\b`, "i").test(text),
  );
  let day = /tomorrow/i.test(text)
    ? addDays(today, 1)
    : /today/i.test(text)
      ? today
      : null;
  if (wd >= 0)
    for (let i = 0; i < 7; i++)
      if (weekdayOf(addDays(today, i)) === wd) {
        day = addDays(today, i);
        break;
      }
  if (!day) return null;
  const part = /morning/i.test(text)
    ? "morning"
    : /afternoon/i.test(text)
      ? "afternoon"
      : /evening/i.test(text)
        ? "evening"
        : "the whole day";
  const inIt = f.bookings.filter(
    (b) => dayKey(b.startsAt) === day && b.status === "booked",
  );
  return {
    text: inIt.length
      ? `${inIt.length === 1 ? "1 client is" : `${inIt.length} clients are`} already booked then. Blocking it won't cancel them; move them first if you need to.`
      : `Clients won't be able to book it.`,
    cards: [
      {
        kind: "approve",
        title: `Block ${dayName(day, today)}${part === "the whole day" ? "" : ` ${part}`}`,
        lines: [
          part === "the whole day" ? "The whole day" : capital(part),
          ...inIt.map(
            (b) =>
              `${first(b.name)} stays booked at ${shortTime(watParts(b.startsAt).minute)}`,
          ),
        ],
        approve: "Approve",
        done: `Blocked. Nobody can book ${dayName(day, today)}${part === "the whole day" ? "" : ` ${part}`}.`,
        act: {
          kind: "block",
          startsAt: new Date(watInstant(day, PART_MINUTES[part][0])).toISOString(),
          endsAt: new Date(watInstant(day, PART_MINUTES[part][1])).toISOString(),
          note: `Blocked with ${f.assistant ?? "Spark"}`,
        },
      },
    ],
    next: ["What's my day like?"],
  };
}

// ------------------------------------------------------------------ Reply for me

/** The services a customer's message is about: any service whose distinctive word appears. */
export function servicesIn(
  dm: string,
  services: SparkFacts["services"],
): SparkFacts["services"] {
  const text = dm.toLowerCase();
  return services.filter((s) =>
    s.name
      .toLowerCase()
      .split(/[^a-z]+/)
      .some(
        (w) =>
          w.length > 3 &&
          !["makeup", "with", "from", "full", "home", "service"].includes(w) &&
          text.includes(w),
      ),
  );
}

/** Free start times on a day (the empty stretches, on the hour), up to three. */
function freeTimesOn(f: SparkFacts, day: string, minutes = 60): number[] {
  return emptyStretches(f, 7, minutes)
    .filter((g) => g.day === day)
    .flatMap((g) => {
      const out: number[] = [];
      for (let t = Math.ceil(g.from / 60) * 60; t + minutes <= g.to; t += 120)
        out.push(t);
      return out;
    })
    .slice(0, 3);
}

/** "Reply for me": the owner pastes a customer's message; Spark writes the answer with real prices and free times. */
export function replyFor(dm: string, f: SparkFacts): SparkReply {
  const today = dayKey(f.now);
  const asked = servicesIn(dm, f.services).slice(0, 2);
  const wd = WEEKDAY_NAMES.findIndex((d) =>
    new RegExp(`\\b${d}\\b`, "i").test(dm),
  );
  let day: string | null = /\btomorrow\b/i.test(dm)
    ? addDays(today, 1)
    : /\btoday\b/i.test(dm)
      ? today
      : /weekend/i.test(dm)
        ? null
        : null;
  if (wd >= 0)
    for (let i = 0; i < 7; i++)
      if (weekdayOf(addDays(today, i)) === wd) {
        day = addDays(today, i);
        break;
      }
  if (!day && /weekend/i.test(dm))
    for (let i = 0; i < 7; i++)
      if (weekdayOf(addDays(today, i)) === 6) {
        day = addDays(today, i);
        break;
      }
  const svc = asked[0];
  const times = day ? freeTimesOn(f, day, svc?.minutes ?? 60) : [];
  const lines = [
    "Hi! Thank you for reaching out 😊",
    asked.length
      ? asked
          .map(
            (s) =>
              `${s.name} is ${s.price}${s.minutes ? ` and takes about ${s.minutes >= 60 ? `${Math.round((s.minutes / 60) * 2) / 2} hours`.replace(".5 hours", "½ hours") : `${s.minutes} minutes`}` : ""}.`,
          )
          .join(" ")
      : `You can see all my prices here: ${f.link}`,
    day
      ? times.length
        ? `I'm free ${dayName(day, today)} at ${times
            .map(shortTime)
            .join(", ")
            .replace(/, ([^,]*)$/, " or $1")}.`
        : `${capital(dayName(day, today))} is fully booked, but I have other days free.`
      : "",
    `You can pick a time and pay the deposit to hold it here: ${f.link}`,
  ].filter(Boolean);
  return {
    text:
      asked.length || day
        ? "Here's a reply with your real prices and free times. Change anything, then copy it or send it."
        : "I couldn't tell which service they mean, so I sent them to your prices. Change anything before you send it.",
    cards: [{ kind: "draft", title: "Your reply", text: lines.join("\n") }],
    next: ["Reply for me", "What's my day like?"],
  };
}

// ------------------------------------------------------------------ Saved answers

export const hoursWords = (m: number) => (m >= 60 ? `${Math.round((m / 60) * 2) / 2} hours`.replace(".5 hours", "½ hours").replace(/^1 hours$/, "1 hour") : `${m} minutes`);

/**
 * Saved answers (no AI): ready replies for what customers ask most, written from the business's own
 * prices, free times and place, then the owner's own. Each can be changed, copied, sent or saved.
 */
export function savedAnswers(f: SparkFacts): SparkReply {
  const today = dayKey(f.now);
  const ready: { title: string; text: string }[] = [];
  if (f.services.length) {
    const list = f.services.slice(0, 8).map((s) => `• ${s.name}: ${s.price}${s.minutes ? ` (${hoursWords(s.minutes)})` : ""}`);
    ready.push({
      title: "Your prices",
      text: ["Hi! Thank you for asking 😊 Here are my prices:", ...list, f.services.length > 8 ? `See everything here: ${f.link}` : `You can book here: ${f.link}`].join("\n"),
    });
  }
  const days = [...new Set(emptyStretches(f, 7, 60).map((g) => g.day))].slice(0, 3);
  const free = days
    .map((d) => {
      const times = freeTimesOn(f, d);
      return times.length ? `• ${capital(dayName(d, today))}: ${times.map(shortTime).join(", ")}` : "";
    })
    .filter(Boolean);
  ready.push({
    title: "Free times this week",
    text: free.length
      ? ["Hi! These are my free times this week:", ...free, `Pick one and hold it here: ${f.link}`].join("\n")
      : `Hi! This week is fully booked, but you can pick a time next week here: ${f.link}`,
  });
  ready.push({
    title: "How to book",
    text: `Hi! You can book here: ${f.link}\nPick your service and a free time. If there's a deposit, you'll see it before you pay, and the rest is paid on the day.`,
  });
  if (f.place)
    ready.push({
      title: f.goesToCustomers ? "Where you work" : "Where you are",
      text: f.goesToCustomers
        ? `Hi! I'm in ${f.place}, and I also come to you. When you book, pick where it is and you'll see the travel fee before you pay: ${f.link}`
        : `Hi! I'm in ${f.place}. You'll get the address when you book: ${f.link}`,
    });
  const own = f.saved ?? [];
  return {
    text: own.length
      ? "Your answers and ready ones, with your real prices and free times. Change anything, then copy it or send it."
      : "Ready answers with your real prices and free times. Change one and tap Save to keep your version.",
    cards: [
      ...own.map((r): SparkCard => ({ kind: "draft", title: r.title, text: r.body.replaceAll("{link}", f.link), saved: { id: r.id } })),
      ...ready.map((r): SparkCard => ({ kind: "draft", title: r.title, text: r.text, saved: {} })),
    ],
    next: ["Reply for me", "What's my day like?"],
  };
}

// ------------------------------------------------------------------ one question in, one answer out

/** Spark's answer to whatever the owner typed or tapped. `replying`: the last thing asked was "Reply for me". */
export function sparkAnswer(
  question: string,
  f: SparkFacts,
  replying = false,
  asked?: MoveAsk,
): SparkReply {
  const q = question.trim();
  if (replying) return replyFor(q, f);
  if (/^reply for me/i.test(q)) {
    return {
      text: "Paste the client's message here (from WhatsApp or Instagram) and I'll write your answer with your real prices and free times.",
      cards: [],
      next: [],
    };
  }
  if (q === SETUP_ASK || /\bset\b.{0,20}\bup\b|\bsetup\b|what'?s missing|improve my page/i.test(q)) return setUpNext(f);
  if (/saved answer|my answers|answers/i.test(q)) return savedAnswers(f);
  const done = recordPayment(q, f) ?? moveBooking(q, f, asked) ?? blockTime(q, f);
  if (done) return done;
  if (/\bcancel/i.test(q))
    return {
      text: "I can't cancel a booking for you yet. On Calendar, open the booking, tap More, then Cancel the booking.",
      cards: [],
      next: ["What's my day like?"],
    };
  if (/owe|owing|debt|balance/i.test(q)) return whoOwes(f);
  if (/remind/i.test(q) && /tomorrow/i.test(q)) return remindTomorrow(f);
  if (/best day|busiest|busy day|quiet(est)? days?|which days?|pays? (me )?(the )?(best|most)/i.test(q)) return myBestDays(f);
  if (/empty|slot|fill|quiet|free time|gap/i.test(q)) {
    const day = WEEKDAY_NAMES.findIndex((n) => new RegExp(`\\b${n}s?\\b`, "i").test(q));
    return fillSlots(f, day < 0 ? undefined : day);
  }
  if (/tomorrow/i.test(q)) return myDay(f, "tomorrow");
  if (/my day|today|schedule|appointment|who'?s coming/i.test(q))
    return myDay(f, "today");
  if (/make|made|money|earn|month|week|profit|kept/i.test(q))
    return monthMoney(f);
  if (/how much|price|available|free on|are you free/i.test(q))
    return replyFor(q, f);
  return {
    text: "I can't do that one yet. Here's what I can help with:",
    cards: [],
    next: [
      ...SPARK_ASKS.slice(0, 4),
      `${first(f.owed[0]?.name ?? f.bookings[0]?.name ?? "Ada")} paid ₦10,000 cash`,
      "Block Friday afternoon",
    ],
  };
}

/** Free start times this week for a ready post ("Free this week"): up to 3 days, up to 3 times each. */
export function freeWeek(f: Pick<SparkFacts, "hours" | "bookings" | "now">): { day: string; times: string[] }[] {
  const today = dayKey(f.now);
  const days = [...new Set(emptyStretches(f, 7, 60).map((g) => g.day))].slice(0, 3);
  return days
    .map((d) => {
      const name = dayName(d, today);
      const times = emptyStretches(f, 7, 60)
        .filter((g) => g.day === d)
        .flatMap((g) => {
          const out: number[] = [];
          for (let t = Math.ceil(g.from / 60) * 60; t + 60 <= g.to; t += 120) out.push(t);
          return out;
        })
        .slice(0, 3)
        .map(shortTime);
      return { day: name === "today" || name === "tomorrow" ? capital(name) : capital(name).slice(0, 3), times };
    })
    .filter((d) => d.times.length);
}
