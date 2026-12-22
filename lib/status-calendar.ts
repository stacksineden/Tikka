import { watParts } from "./bookings";
import type { PostKind } from "./ready-posts";

// The status calendar (Tikka Plus phase 2 step 4, docs/PLUS_PHASES.md): one status idea a day for the
// week, each with its picture from Ready posts and the words to post with it, in the owner's voice.
// Monday free times, Tuesday a service, Wednesday a review, Thursday another service, Friday a before
// and after, Saturday free times again, Sunday "next week is open". Customer-facing: no Tikka words.

export interface StatusInput {
  now: Date;
  /** Their page link without https ("usetikka.com/glow"). */
  link: string;
  /** Services a post can show, in their order. */
  services: { id: string; name: string; price: string }[];
  /** The best review for a post, if any. */
  review?: { id: string; name: string; text: string };
  /** At least 2 work photos: a before and after is possible. */
  canPair: boolean;
  /** This week's free times ("Thu", ["10am", "2pm"]). */
  free: { day: string; times: string[] }[];
}

export interface StatusDay {
  /** "2026-12-21" */
  day: string;
  /** "Mon" */
  label: string;
  kind: PostKind;
  /** What the picture is: "Free this week", "Soft glam". */
  title: string;
  /** For a service post, which service. */
  serviceId?: string;
  /** For a review post, which review. */
  reviewId?: string;
  /** The words to post with the picture. */
  words: string;
}

const LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();

/** Monday of the week (WAT) that holds `now`. */
export function weekStartKey(now: Date): string {
  const today = watParts(now).day;
  return addDays(today, -((weekday(today) + 6) % 7));
}

/** The week's number since 2026, so services take turns from one week to the next. */
const weekIndex = (monday: string) => Math.round((Date.parse(`${monday}T12:00:00Z`) - Date.parse("2025-12-29T12:00:00Z")) / (7 * 86_400_000));

const freeLines = (free: StatusInput["free"]) => free.map((d) => `${d.day}: ${d.times.join(", ")}`).join("\n");

/** The words for a picture, in the owner's voice, the link last. */
export function statusWords(kind: PostKind, x: { link: string; service?: { name: string; price: string }; review?: { name: string; text: string }; free?: StatusInput["free"]; weekend?: boolean; nextWeek?: boolean }): string {
  const link = x.link;
  if (kind === "free") {
    if (!x.free?.length) return `This week is fully booked 🙏 Next week is open, pick your time before it fills up: ${link}`;
    return `${x.weekend ? "Still a few times left this week" : "New week! I have a few times free"} 🗓️\n${freeLines(x.free)}\nPick yours before they go: ${link}`;
  }
  if (kind === "review" && x.review) {
    const first = x.review.name.trim().split(/\s+/)[0];
    return `Thank you ${first} 🥹\n“${x.review.text}”\nWant yours? Book here: ${link}`;
  }
  if (kind === "before_after" && x.service) return `Before and after ✨ ${x.service.name}.\nWant yours? Book here: ${link}`;
  if (x.service && x.nextWeek) return `Next week is open 🗓️ ${x.service.name}, ${x.service.price}. Pick your time before it fills up: ${link}`;
  if (x.service) return `${x.service.name} · ${x.service.price} ✨\nBooking now. Pick your time here: ${link}`;
  return `Booking now. Pick your time here: ${link}`;
}

/** The week's seven status ideas, Monday first. */
export function statusWeek(input: StatusInput): StatusDay[] {
  const monday = weekStartKey(input.now);
  const n = input.services.length;
  const w = weekIndex(monday);
  const service = (slot: number) => (n ? input.services[(w + slot) % n] : undefined);
  const out: StatusDay[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(monday, i);
    const label = LABELS[weekday(day)];
    const base = { day, label };
    const svc = (slot: number, nextWeek = false): StatusDay | null => {
      const s = service(slot);
      return s ? { ...base, kind: "service", title: s.name, serviceId: s.id, words: statusWords("service", { link: input.link, service: s, nextWeek }) } : null;
    };
    const free = (weekend: boolean): StatusDay => ({ ...base, kind: "free", title: "Free this week", words: statusWords("free", { link: input.link, free: input.free, weekend }) });
    let pick: StatusDay | null = null;
    if (i === 0) pick = free(false);
    else if (i === 1) pick = svc(0);
    else if (i === 2)
      pick = input.review
        ? { ...base, kind: "review", title: `${input.review.name.trim().split(/\s+/)[0]}'s review`, reviewId: input.review.id, words: statusWords("review", { link: input.link, review: input.review }) }
        : svc(1);
    else if (i === 3) pick = svc(input.review ? 1 : 2);
    else if (i === 4) {
      const s = service(2);
      pick = input.canPair && s ? { ...base, kind: "before_after", title: "Before and after", serviceId: s.id, words: statusWords("before_after", { link: input.link, service: s }) } : svc(2);
    } else if (i === 5) pick = free(true);
    else pick = svc(3, true);
    out.push(pick ?? free(i >= 5));
  }
  return out;
}

/** Today's idea from the week. */
export function statusToday(input: StatusInput): StatusDay {
  const today = watParts(input.now).day;
  return statusWeek(input).find((d) => d.day === today)!;
}
