// Spark's setup jobs (23 Dec 2026): what's worth setting up, one at a time, done in the chat instead
// of hunting through menus. Worked out from the business each time; nothing is stored but "Not now"
// (job_marks kind 'setup'), which rests a job for 2 weeks. Pure: app/app/spark-setup-actions.ts saves
// each one through the same functions as its own screen. No AI.
import { splitTips } from "./aftercare";
import { defaultBackOffer } from "./follow-up";
import { nextVisitGapDays } from "./next-visit";
import { servicesWithoutPhoto } from "./page-fuller";
import type { JobMark } from "./jobs";
import type { Business } from "./types";

export type SetupKind = "photos" | "photo" | "about" | "aftercare" | "rebook" | "offer";

export interface SetupJob {
  /** Stable, and the "Not now" mark's ref (80 characters at most). */
  id: string;
  kind: SetupKind;
  title: string;
  why: string;
  /** The services it's about (by name). */
  services?: string[];
  /** Words to keep or change. */
  text?: string;
  max?: number;
  /** Days until due back that Tikka uses now. */
  days?: number;
  /** Their own work to pick from. */
  photos?: { id: string; thumbUrl: string }[];
  /** Done on a screen instead (adding photos). */
  href?: string;
}

export interface SetupInput {
  business: Pick<Business, "name" | "category" | "services" | "portfolio" | "collections" | "about" | "area" | "city">;
  /** From Follow up: each service's own gap (null: Tikka's guess) and tips (null: the ready-made ones). */
  gaps: { name: string; days: number | null }[];
  aftercare: { name: string; own: string | null; ready: string[] }[];
  backOffer: string | null;
  marks: JobMark[];
  now: Date;
}

/** "Not now" rests a job this long. */
export const SETUP_REST_DAYS = 14;
/** Photos enough for a page (lib/page-fuller.ts). */
const ENOUGH_PHOTOS = 6;
/** Never a long list: at most this many of one kind, counted before any is done, so it really ends. */
const PER_KIND = 4;
export const SETUP_PHOTOS = 9;
export const ABOUT_MIN = 40;
export const ABOUT_MAX = 800;
export const OFFER_MAX = 60;

/** What the owner taps for the next one, and what Things to do asks Spark. */
export const SETUP_ASK = "Help me set things up";

const key = (s: string) => s.trim().toLowerCase();
const refOf = (kind: string, name: string) => `${kind}:${key(name)}`.slice(0, 80);

/** "Short Gel X nails", "Short and Long nails", "Short nails, Long nails and 3 more" */
export function namesOf(list: string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list[0]}, ${list[1]} and ${list.length - 2} more`;
}

export function daysWords(d: number): string {
  if (d === 0) return "Don't remind them";
  if (d % 30 === 0 && d >= 60) return `${d / 30} months`;
  if (d % 7 === 0) return `${d / 7} ${d === 7 ? "week" : "weeks"}`;
  return `${d} days`;
}

/** Tikka's guess first (it's what's used today), then the usual choices. */
export function dayChoices(guess: number): number[] {
  return [guess, ...[14, 21, 28, 42, 56, 90].filter((d) => d !== guess), 0];
}

/** A first go at "About", from what they already told us. */
export function aboutDraft(b: SetupInput["business"]): string {
  const names = b.services.map((s) => s.name.trim()).filter(Boolean).slice(0, 3);
  const does = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const where = [b.area, b.city].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
  return [`Welcome to ${b.name}${where ? ` in ${where}` : ""}.`, does ? `We do ${does}${b.services.length > names.length ? ", and more" : ""}.` : "", "Have a look at our work and prices, then pick a time that suits you."].filter(Boolean).join(" ");
}

/** Services that share the same answer are asked about once. */
function groups<T extends { name: string }>(list: T[], by: (x: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(by(x), [...(m.get(by(x)) ?? []), x]);
  return [...m.values()].slice(0, PER_KIND);
}

export function setupJobs(input: SetupInput): SetupJob[] {
  const { business: b } = input;
  const rests = new Set(
    input.marks.filter((m) => m.kind === "setup" && input.now.getTime() - new Date(m.at).getTime() < SETUP_REST_DAYS * 86_400_000).map((m) => m.ref),
  );
  const out: SetupJob[] = [];
  const work = b.portfolio.filter((p) => p.kind !== "video");

  // 1. The page first: it's what customers see.
  if (b.portfolio.length < ENOUGH_PHOTOS)
    out.push({
      id: "photos",
      kind: "photos",
      title: "Add photos of your work",
      why: `You have ${b.portfolio.length}. Pages with at least ${ENOUGH_PHOTOS} make people want to book.`,
      href: "/app/page#page-work",
    });
  if (work.length) {
    const bare = new Set(servicesWithoutPhoto(b).map((s) => s.name));
    for (const s of b.services.slice(0, PER_KIND * 2).filter((x) => bare.has(x.name)).slice(0, PER_KIND))
      out.push({
        id: refOf("photo", s.name),
        kind: "photo",
        title: `Pick a photo for ${s.name}`,
        why: "It has no photo on your page yet. Tap one from your work.",
        services: [s.name],
        photos: work.slice(0, SETUP_PHOTOS).map((p) => ({ id: p.id, thumbUrl: p.thumbUrl })),
      });
  }
  if ((b.about?.trim().length ?? 0) < ABOUT_MIN)
    out.push({
      id: "about",
      kind: "about",
      title: "A few words about you",
      why: "Your page doesn't say who you are yet. I wrote a start. Make it sound like you.",
      text: b.about?.trim() || aboutDraft(b),
      max: ABOUT_MAX,
    });

  // 2. Then what brings customers back.
  const quotes = new Set(b.services.filter((s) => s.quote).map((s) => key(s.name)));
  const gapOf = (name: string) => nextVisitGapDays(name, b.category);
  for (const g of groups(input.gaps.filter((x) => !quotes.has(key(x.name)) && gapOf(x.name) > 0), (x) => `${gapOf(x.name)}|${input.aftercare.find((a) => key(a.name) === key(x.name))?.ready.join() ?? ""}`)) {
    const todo = g.filter((x) => x.days === null).map((x) => x.name);
    if (!todo.length) continue;
    const days = gapOf(todo[0]);
    out.push({
      id: refOf("rebook", g[0].name),
      kind: "rebook",
      title: `When are customers due back for ${namesOf(todo)}?`,
      why: `I use ${daysWords(days)} now, and tell you who to message when it's time.`,
      services: todo,
      days,
    });
  }
  for (const g of groups(input.aftercare.filter((x) => x.ready.length > 0), (x) => x.ready.join("\n"))) {
    const todo = g.filter((x) => x.own === null).map((x) => x.name);
    if (!todo.length) continue;
    out.push({
      id: refOf("aftercare", g[0].name),
      kind: "aftercare",
      title: `Aftercare tips for ${namesOf(todo)}`,
      why: "You get these to send the day after a visit. Change anything, or keep them. One tip per line.",
      services: todo,
      text: g[0].ready.join("\n"),
      max: 500,
    });
  }
  if (!input.backOffer?.trim())
    out.push({
      id: "offer",
      kind: "offer",
      title: "Something for customers who stopped coming",
      why: "It goes in your message to people who haven't been in for 2 months. This is what I use now.",
      text: defaultBackOffer(b.category),
      max: OFFER_MAX,
    });
  return out.filter((j) => !rests.has(j.id));
}

export type SetupValue = { text?: string; days?: number; photoId?: string };

/** What the owner chose, checked against the job. Null: say what's wrong with `setupProblem`. */
export function cleanSetup(job: SetupJob, v: SetupValue): SetupValue | null {
  switch (job.kind) {
    case "photo":
      return typeof v.photoId === "string" && v.photoId ? { photoId: v.photoId } : null;
    case "rebook":
      return typeof v.days === "number" && Number.isInteger(v.days) && v.days >= 0 && v.days <= 365 ? { days: v.days } : null;
    case "about": {
      const text = String(v.text ?? "").trim();
      return text.length >= ABOUT_MIN && text.length <= ABOUT_MAX ? { text } : null;
    }
    case "aftercare": {
      const text = splitTips(String(v.text ?? "")).join("\n");
      return text && text.length <= 500 ? { text } : null;
    }
    case "offer": {
      const text = String(v.text ?? "").replace(/\s+/g, " ").trim();
      return text.length >= 3 && text.length <= OFFER_MAX ? { text } : null;
    }
    default:
      return null;
  }
}

export function setupProblem(kind: SetupKind): string {
  return {
    photos: "Add these on Your page.",
    photo: "Tap a photo first.",
    rebook: "Pick how long first.",
    about: `Write at least ${ABOUT_MIN} letters, and no more than ${ABOUT_MAX}.`,
    aftercare: "Write at least one tip, and keep it under 500 letters.",
    offer: `Use 3 to ${OFFER_MAX} letters, like: a free ₦3,000 add-on.`,
  }[kind];
}

/** "Saved." in the owner's terms. */
export function setupDone(job: Pick<SetupJob, "kind" | "services">, v: SetupValue): string {
  const names = namesOf(job.services ?? []);
  switch (job.kind) {
    case "photo":
      return `Done. ${names} has its photo on your page.`;
    case "rebook":
      return v.days ? `Saved. I'll tell you when they're due back: ${daysWords(v.days)} after ${names}.` : `OK, no due-back reminders for ${names}.`;
    case "about":
      return "Saved. It's on your page now.";
    case "aftercare":
      return `Saved. You'll have these ready to send after ${names}.`;
    case "offer":
      return "Saved. It's in your message to people who haven't been back.";
    default:
      return "Saved.";
  }
}
