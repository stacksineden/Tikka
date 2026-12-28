// Things to do (19 Dec 2026, docs/PLAN_2027.md): Today's one list of what the owner should do now,
// most pressing first. Tikka is sold as a booking page with a business manager behind it; this is
// the manager's list. Each job has its message written and one tap to send it from the owner's own
// WhatsApp (or a screen to open), then Done. Spark plugs in here later: it reads the same jobs,
// rewrites the messages and does the ones the owner approves, so nothing on Today has to move.
//
// Pure rules: lib/jobs-data.ts loads the marks, components/today/ThingsToDo.tsx draws it. Owners only
// (jobs carry customers' numbers, rule 4).

import type { Memory } from "./birthday-memory";
import { timeLabel, watParts } from "./bookings";
import type { TeamNudge } from "./circle";
import type { FollowUp } from "./follow-up";
import { daysBetween, dueLabel, nextStep, partText, planSteps, type PayPlan } from "./quote-parts";
import type { PackageNudge } from "./packages";
import type { OpeningHours } from "./types";

export type JobKind = "payments" | "quotes" | "budget" | "started" | "owed" | "part" | "tomorrow" | "tikka" | "follow_up" | "status" | "quiet" | "setup" | "report" | "package" | "team";

/** A job's "done" as recorded: job_marks for the kinds new here, follow_up_marks for Follow up's. */
export interface JobMark {
  kind: string;
  ref: string;
  skipped: boolean;
  at: string;
}

export interface Job {
  /** Stable: the same job keeps its id from one load to the next. */
  id: string;
  kind: JobKind;
  /** "Remind Bisi about ₦6,000" */
  title: string;
  /** "Knotless braids · since Mon 14 Dec" */
  detail: string;
  /** The customer's number, for the message. Never shown to staff (Today's jobs are owners only). */
  phone?: string;
  /** Ready to send from the owner's WhatsApp; the owner can change it. */
  message?: string;
  /** A birthday that can go with a photo (components/birthdays/MemorySheet.tsx). */
  memory?: Memory;
  /** Whose it is, for that sheet's title. */
  name?: string;
  /** A screen to open instead of a message. */
  href?: string;
  /** Opens the assistant with this question instead (setup jobs, lib/spark-setup.ts). */
  ask?: string;
  /** The one button's word: "Send", "Check", "Share" or "Open". */
  action: string;
  /** Always shown in full without Tikka Plus, on top of the free 3 (didn't finish booking). */
  free?: boolean;
  /** How many it stands for, in the summary line ("2 quotes to send"); 1 when unset. */
  count?: number;
  /** How Done is recorded. None: the job goes when its cause does (payments checked, a booking made). */
  mark?: { via: "job" | "follow_up"; kind: string; ref: string };
}

export interface JobsInput {
  now: Date;
  businessName: string;
  /** Their page, for "pick a time here". */
  link: string;
  /** Transfers to check (said sent, may have sent, part-paid or to send back). */
  payments: number;
  /** Brides who asked for a quote from the page and haven't had one (lib/quote-requests.ts), newest first. */
  quoteRequests?: { name: string; service: string }[];
  /** Clients' budgets waiting for a yes or no (lib/price-offers.ts), newest first. */
  budgets?: { name: string; service: string; askedKobo: number; listKobo: number }[];
  /** Teams on quotes that need the owner (teamJobs() in lib/circle.ts). They go when it's sorted. */
  team?: TeamNudge[];
  /** Balances still owed, from the sale. Today's own visits are left out (Your day takes them). */
  owed: { saleId: string; phone?: string; name: string; item: string; owedKobo: number; at: string; linkWaiting: boolean }[];
  /** Bookings paid in parts (Tikka Plus, lib/quote-parts.ts): their next payment is asked for from 3 days before. */
  parts?: { bookingId: string; phone?: string; name: string; service: string; startsAt: string; token?: string; priceKobo?: number; depositPaidKobo?: number; plan: PayPlan }[];
  /** Prepaid packages worth a message (packageNudges() in lib/packages.ts), already in order. */
  packages?: PackageNudge[];
  /** Tomorrow's booked appointments. */
  tomorrow: { bookingId: string; phone?: string; name: string; service: string; startsAt: string; token?: string; leftKobo: number }[];
  /** Tikkas that run out today, not used and not booked. */
  tikkas: { key: string; phone?: string; name: string; reward: string }[];
  /** Follow up's list (lib/follow-up.ts), already without what was sent. */
  followUps: FollowUp[];
  hours?: OpeningHours;
  /** Bookings for tomorrow, any status but cancelled (for "nothing booked tomorrow"). */
  tomorrowCount: number;
  /** Bookings are on and the page can take them. */
  canBook: boolean;
  marks: JobMark[];
  /** Today's status idea (Tikka Plus, lib/status-calendar.ts): what the picture is. None without Plus. */
  status?: { title: string } | null;
  /** Setup jobs the assistant can do with them (Tikka Plus, lib/spark-setup.ts), and its name. */
  setup?: { count: number; first: string; assistant: string; ask: string } | null;
  /** Last month's report while it's news (lib/month-report.ts): its month and its one real line. */
  report?: { month: string; name: string; line: string; full: boolean } | null;
}

/** A reminder about a balance comes back this many days after it was sent or skipped. */
export const OWED_AGAIN_DAYS = 3;
/** A payment on a plan is asked for from this many days before its date. */
export const PART_SOON_DAYS = 3;

const DAY = 86_400_000;
const first = (name: string) => name.trim().split(/\s+/)[0] || "there";
const naira = (kobo: number) => "₦" + Math.round(kobo / 100).toLocaleString("en-NG");
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const shortDay = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));

/** "Hi Bisi, it's Glow Studio. Just a reminder about the ₦6,000 left from your knotless braids. Can you send it today by transfer?" */
export function owedText(v: { name: string; business: string; owedKobo: number; item: string }): string {
  return `Hi ${first(v.name)}, it's ${v.business}. Just a reminder about the ${naira(v.owedKobo)} left from your ${lower(v.item)}. Can you send it today by transfer?`;
}

/** "Hi Tolu, it's Glow Studio. You're booked for knotless braids tomorrow at 10:00am. Still good for you? …" */
export function tomorrowText(v: { name: string; business: string; service: string; startsAt: string; leftKobo: number; passUrl?: string }): string {
  const pay = v.leftKobo > 0 ? ` ${naira(v.leftKobo)} to pay on the day.` : "";
  const pass = v.passUrl ? ` Your booking pass: ${v.passUrl}` : "";
  return `Hi ${first(v.name)}, it's ${v.business}. You're booked for ${lower(v.service)} tomorrow at ${timeLabel(v.startsAt)}. Still good for you?${pay}${pass}`;
}

/** "Hi Ada, it's Glow Studio. Your free hair wash ends today. Can you come in today? Or pick a time here: …" */
export function tikkaTodayText(v: { name: string; business: string; reward: string; link: string }): string {
  return `Hi ${first(v.name)}, it's ${v.business}. Your ${lower(v.reward)} ends today. Can you come in today? Or pick a time here: ${v.link}`;
}

/** Whether the business opens on a day (WAT), from its opening hours; unknown hours count as open. */
export function openOn(hours: OpeningHours | undefined, day: string): boolean {
  if (!hours) return true;
  const wd = new Date(`${day}T12:00:00+01:00`).getUTCDay();
  const h = wd === 0 ? hours.sunday : wd === 6 ? hours.saturday : hours.weekdays;
  return !!h?.open;
}

export function jobs(input: JobsInput): Job[] {
  const now = input.now.getTime();
  const today = watParts(input.now).day;
  const tomorrow = watParts(new Date(now + DAY)).day;
  const mark = (kind: string, ref: string) => input.marks.find((m) => m.kind === kind && m.ref === ref);
  const out: Job[] = [];

  // 1. Money first: transfers to check in the bank app.
  if (input.payments > 0)
    out.push({
      id: "payments",
      kind: "payments",
      title: input.payments === 1 ? "Check 1 payment" : `Check ${input.payments} payments`,
      detail: "Transfers to confirm, or money to send back. Check your bank app first.",
      href: "/app/check-payments",
      action: "Check",
    });

  // 2. People who asked for a quote: a price sent soon wins the job. One job; Quotes has them all.
  const asked = input.quoteRequests ?? [];
  if (asked.length)
    out.push({
      id: "quotes",
      kind: "quotes",
      title: asked.length === 1 ? `${first(asked[0].name)} wants a quote` : `${asked.length} people want a quote`,
      detail: asked.length === 1 ? asked[0].service : asked.slice(0, 3).map((a) => `${first(a.name)} (${a.service})`).join(", "),
      href: "/app/quotes",
      action: "Open",
      count: asked.length,
    });

  // 2''. Budgets to answer: a quick yes keeps them. One job; Price offers has them all.
  const budgets = input.budgets ?? [];
  if (budgets.length)
    out.push({
      id: "budget",
      kind: "budget",
      title: budgets.length === 1 ? `${first(budgets[0].name)}'s budget is ${naira(budgets[0].askedKobo)}` : `${budgets.length} people told you their budget`,
      detail: budgets.length === 1 ? `${budgets[0].service} is ${naira(budgets[0].listKobo)}. Say yes, or offer another price.` : budgets.slice(0, 3).map((a) => `${first(a.name)} (${naira(a.askedKobo)})`).join(", "),
      href: "/app/price-offers",
      action: "Answer",
      count: budgets.length,
      free: true,
    });

  // 2'. Teams (lib/circle.ts): someone can't make it, hasn't answered, or is waiting to be paid.
  for (const t of input.team ?? []) out.push({ id: `team:${t.id}`, kind: "team", title: t.title, detail: t.detail, href: t.href, action: "Open" });

  // 2a. Gave their details on the page and didn't finish booking: warm, so message them soon.
  for (const f of input.followUps.filter((x) => x.kind === "started"))
    out.push({
      id: `started:${f.ref}`,
      kind: "started",
      title: `${first(f.name)} didn't finish booking`,
      detail: f.why,
      phone: f.phone,
      message: f.message,
      action: "Send",
      free: true,
      mark: { via: "follow_up", kind: "started", ref: f.ref },
    });

  // 2b. Balances from earlier days, biggest first; a sent reminder rests for 3 days. A payment link
  // already waiting is its own reminder.
  for (const o of [...input.owed].sort((a, b) => b.owedKobo - a.owedKobo)) {
    if (!o.phone || o.owedKobo <= 0 || o.linkWaiting || watParts(o.at).day >= today) continue;
    const m = mark("owed", o.saleId);
    if (m && now - new Date(m.at).getTime() < OWED_AGAIN_DAYS * DAY) continue;
    out.push({
      id: `owed:${o.saleId}`,
      kind: "owed",
      title: `Remind ${first(o.name)} about ${naira(o.owedKobo)}`,
      detail: `${o.item} · since ${shortDay(o.at)}`,
      phone: o.phone,
      message: owedText({ name: o.name, business: input.businessName, owedKobo: o.owedKobo, item: o.item }),
      action: "Send",
      mark: { via: "job", kind: "owed", ref: o.saleId },
    });
  }

  // 2c. The next payment on a booking paid in parts, from 3 days before its date; late ones come
  // back 3 days after a reminder. Never a threat: a late payment cancels nothing.
  for (const p of (input.parts ?? [])
    .map((x) => ({ ...x, step: nextStep(planSteps(x, today)) }))
    .sort((a, b) => (a.step?.due ?? "").localeCompare(b.step?.due ?? ""))) {
    const due = p.step?.due;
    if (!p.phone || !p.step || !due || daysBetween(today, due) > PART_SOON_DAYS) continue;
    const ref = `${p.bookingId}:${due}`;
    const m = mark("part", ref);
    if (m && (p.step.state !== "late" || now - new Date(m.at).getTime() < OWED_AGAIN_DAYS * DAY)) continue;
    out.push({
      id: `part:${ref}`,
      kind: "part",
      title: `Remind ${first(p.name)} about ${naira(p.step.leftKobo)}`,
      detail: `${p.service} on ${shortDay(p.startsAt)} · ${p.step.state === "late" ? `was due ${dueLabel(due)}` : p.step.state === "today" ? "due today" : `due ${dueLabel(due)}`}`,
      phone: p.phone,
      message: partText({ name: p.name, business: input.businessName, service: p.service, startsAt: p.startsAt, step: p.step, passUrl: p.token ? `https://usetikka.com/bk/${p.token}` : undefined }),
      action: "Send",
      mark: { via: "job", kind: "part", ref },
    });
  }

  // 3. Tomorrow's appointments, in time order: one message each, so fewer people forget.
  for (const t of [...input.tomorrow].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    if (!t.phone || watParts(t.startsAt).day !== tomorrow || mark("tomorrow", t.bookingId)) continue;
    out.push({
      id: `tomorrow:${t.bookingId}`,
      kind: "tomorrow",
      title: `Remind ${first(t.name)} about tomorrow`,
      detail: `${timeLabel(t.startsAt)} · ${t.service}`,
      phone: t.phone,
      message: tomorrowText({ name: t.name, business: input.businessName, service: t.service, startsAt: t.startsAt, leftKobo: t.leftKobo, passUrl: t.token ? `https://usetikka.com/bk/${t.token}` : undefined }),
      action: "Send",
      mark: { via: "job", kind: "tomorrow", ref: t.bookingId },
    });
  }

  // 4. Tikkas that end today: the last chance to bring them in. Follow up has tomorrow's.
  const tikkaPhones = new Set<string>();
  for (const k of input.tikkas) {
    if (!k.phone) continue;
    tikkaPhones.add(k.phone);
    out.push({
      id: `tikka:${k.key}`,
      kind: "tikka",
      title: `${first(k.name)}'s Tikka ends today`,
      detail: k.reward,
      phone: k.phone,
      message: tikkaTodayText({ name: k.name, business: input.businessName, reward: k.reward, link: input.link }),
      action: "Send",
      // Same mark as Follow up's "runs out" for this person today, so it isn't asked twice.
      mark: { via: "follow_up", kind: "expiring", ref: `today:${k.key}`.slice(0, 80) },
    });
  }

  // 4b. Prepaid packages: visits to use before time runs out, a new one to book, one not paid yet.
  const packagePhones = new Set<string>();
  for (const p of input.packages ?? []) {
    if (packagePhones.has(p.phone) || mark("package", p.ref)) continue;
    packagePhones.add(p.phone);
    out.push({
      id: `package:${p.ref}`,
      kind: "package",
      title: p.title,
      detail: p.detail,
      phone: p.phone,
      message: p.message,
      action: "Send",
      mark: { via: "job", kind: "package", ref: p.ref },
    });
  }

  // 5. Follow up's people (thank-yous, due back, reviews, haven't been back), as Follow up orders them.
  const taken = new Set(out.map((j) => j.phone).filter(Boolean));
  for (const f of input.followUps) {
    if (f.kind === "started" || taken.has(f.phone) || tikkaPhones.has(f.phone)) continue;
    out.push({
      id: `follow_up:${f.kind}:${f.phone}:${f.ref}`,
      kind: "follow_up",
      title: f.kind === "card" ? `Send ${first(f.name)} their loyalty card` : f.kind === "review" ? `Ask ${first(f.name)} for a review` : f.kind === "aftercare" ? `Send ${first(f.name)} aftercare tips` : f.kind === "birthday" ? `${first(f.name)}'s birthday is coming up` : `Message ${first(f.name)}`,
      detail: f.why,
      phone: f.phone,
      message: f.message || undefined,
      ...(f.memory ? { memory: f.memory, name: f.name } : {}),
      href: f.kind === "card" || !f.message ? "/app/follow-up" : undefined,
      action: f.kind === "card" || !f.message ? "Open" : "Send",
      mark: f.kind === "card" ? undefined : { via: "follow_up", kind: f.kind, ref: f.ref },
    });
  }

  // 6. Today's status (Tikka Plus): the picture and words are ready on Ready posts.
  if (input.status && !mark("status", today))
    out.push({
      id: `status:${today}`,
      kind: "status",
      title: "Today's status is ready",
      detail: `${input.status.title} · post it on your WhatsApp status`,
      href: "/app/posts#today",
      action: "Share",
      mark: { via: "job", kind: "status", ref: today },
    });

  // 7. Nothing booked tomorrow on a day they open: share the page while there's time (today's status
  // already does that for Tikka Plus).
  if (!input.status && input.canBook && input.tomorrowCount === 0 && openOn(input.hours, tomorrow) && !mark("quiet", tomorrow))
    out.push({
      id: `quiet:${tomorrow}`,
      kind: "quiet",
      title: "Nothing booked tomorrow yet",
      detail: "Share your page on your WhatsApp status: it's ready to post.",
      href: "/app/page#share",
      action: "Share",
      mark: { via: "job", kind: "quiet", ref: tomorrow },
    });

  // 8. Last month's report, in the first days of the month (Free gets its one line).
  if (input.report && !mark("report", input.report.month))
    out.push({
      id: `report:${input.report.month}`,
      kind: "report",
      title: input.report.full ? `Your ${input.report.name} report is ready` : `Your ${input.report.name} in numbers`,
      detail: input.report.line,
      href: `/app/report?m=${input.report.month}`,
      action: "See it",
      free: true,
      mark: { via: "job", kind: "report", ref: input.report.month },
    });

  // 9. Quick things to set up, in the assistant's chat: last, and once a week at most.
  const week = `week:${weekOf(today)}`;
  if (input.setup && input.setup.count > 0 && !mark("setup", week))
    out.push({
      id: `setup:${week}`,
      kind: "setup",
      title: input.setup.count === 1 ? "1 quick thing to set up" : "A few quick things to set up",
      detail: `${input.setup.first} · ${input.setup.assistant} does it with you`,
      ask: input.setup.ask,
      action: "Start",
      mark: { via: "job", kind: "setup", ref: week },
    });

  return out;
}

/** The Monday of a day's week. */
function weekOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

/** "3 reminders and 2 messages": the line under Things to do, and the morning brief later. */
export function jobsSummary(list: Job[]): string {
  if (list.length === 0) return "You're all caught up.";
  const n = (k: JobKind[]) => list.filter((j) => k.includes(j.kind)).reduce((sum, j) => sum + (j.count ?? 1), 0);
  const parts = [
    [n(["payments"]), "payment check", "payment checks"],
    [n(["quotes"]), "quote to send", "quotes to send"],
    [n(["budget"]), "budget to answer", "budgets to answer"],
    [n(["owed", "part", "tomorrow"]), "reminder", "reminders"],
    [n(["started", "tikka", "package", "follow_up"]), "message", "messages"],
    [n(["status"]), "status to post", "statuses to post"],
    [n(["quiet"]), "free day to fill", "free days to fill"],
    [n(["report"]), "report to see", "reports to see"],
    [n(["setup"]), "thing to set up", "things to set up"],
  ] as const;
  const words = parts.filter(([c]) => c > 0).map(([c, one, many]) => `${c} ${c === 1 ? one : many}`);
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
