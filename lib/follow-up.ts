// Follow up (the second visit, phase 2, 13 Dec 2026): every customer worth a message today, one row
// per person, with why and the message ready. Messages go from the owner's own WhatsApp; tapping Send
// or Done records it (follow_up_marks) and the row leaves. Pure, so the screen, Today's card and the
// tests agree. Owners only (the caller checks, rule 4). Business-first words: no "Tikka", no "drop".

import { reviewAskMessage, watParts } from "./bookings";
import { startMessage, startWhen, type BookingStart } from "./booking-starts";
import { BRING_BACK_DAYS } from "./bring-back";
import type { Client } from "./clients";
import { clientStage, REVIEW_ASK_DAYS } from "./client-stages";
import { shortDate } from "./format";
import { aftercareMessage, tipsFor } from "./aftercare";
import { nextVisitGapDays } from "./next-visit";
import type { SlotAsk } from "./spark";
import { lower, offerWords } from "./offer-words";
import { birthdayMemory, type Look, type Memory } from "./birthday-memory";
import { birthdayMessage, birthdayReward, dayMonth, reminderDue, birthdaySoon, type BirthdayProgram } from "./birthdays";
import type { LoyaltyUse } from "./loyalty";
import { templateCategory, type TemplateCategory } from "./templates";

export type FollowUpKind = "started" | "claimed" | "expiring" | "aftercare" | "unused" | "friend" | "next_visit" | "review" | "due" | "card" | "back" | "birthday";

/**
 * Most pressing first: one row per person shows the first that fits. A review comes before aftercare
 * (25 Dec 2026: owners ask people for reviews first, and aftercare was hiding it); aftercare follows it.
 */
export const FOLLOW_UP_KINDS: { id: FollowUpKind; label: string }[] = [
  { id: "started", label: "Didn't finish booking" },
  { id: "claimed", label: "Claimed today" },
  { id: "expiring", label: "Runs out tomorrow" },
  { id: "review", label: "Ask for a review" },
  { id: "aftercare", label: "Aftercare" },
  { id: "birthday", label: "Birthday coming up" },
  { id: "unused", label: "Hasn't come in yet" },
  { id: "friend", label: "Sent you a friend" },
  { id: "next_visit", label: "Next-visit reward waiting" },
  { id: "due", label: "Due back" },
  { id: "card", label: "Loyalty card not sent" },
  { id: "back", label: "Haven't been back" },
];
export const kindLabel = (k: FollowUpKind) => FOLLOW_UP_KINDS.find((x) => x.id === k)!.label;

/**
 * Why they're on the list, in one short line an owner reads at a glance (27 Dec 2026: the screen had a
 * heading and a paragraph for each reason, and owners couldn't tell what it was for).
 */
export function plainWhy(x: Pick<FollowUp, "kind" | "why">): string {
  const [head = "", tail = ""] = x.why.split(" · ");
  switch (x.kind) {
    case "started":
      return `Wanted ${lower(head.replace(/^Wanted /, ""))}, didn't finish booking`;
    case "claimed":
      return "Took your offer today";
    case "expiring":
      return "Their reward ends tomorrow";
    case "review":
      return `Came in${tail ? ` ${tail}` : ""}. Ask for a review`;
    case "aftercare":
      return `Came in${tail ? ` ${tail}` : ""}. Send care tips`;
    case "birthday":
      return `Birthday: ${head}`;
    case "unused":
      return "Took your offer, hasn't come in yet";
    case "friend":
      return "Sent you a friend. Say thank you";
    case "next_visit":
      return "Has a reward to use";
    case "due":
      return `Due for ${lower(head)} again`;
    case "card":
      return "Hasn't got their loyalty card yet";
    case "back":
      return head;
  }
}

/** Due back stays on the list this long after they're due; after that, "Haven't been back" takes over. */
export const DUE_WINDOW_DAYS = 21;
/** A next-visit reward gets a nudge a week after it's given, or in its last week. */
export const NEXT_VISIT_NUDGE_DAYS = 7;
/** Someone thanked on the day they claimed isn't reminded about the same reward for this many days. */
export const UNUSED_AFTER_THANKS_DAYS = 3;
/**
 * "Hasn't come in yet" is stored as a "claimed" mark with this ref prefix (the table's kinds are
 * fixed), so the thank-you on the day and the reminder later are recorded apart.
 */
export const UNUSED_REF = "later:";
/** The kind and ref a row is recorded under in follow_up_marks. */
export function markOf(kind: string, ref: string): { kind: string; ref: string } {
  return kind === "unused" ? { kind: "claimed", ref: ref.startsWith(UNUSED_REF) ? ref : `${UNUSED_REF}${ref}` } : { kind, ref };
}

/**
 * The drop whose claimers Follow up chases: the live one, else the one that started last (sold out or
 * ended; its Tikkas keep their own days). Drafts and drops not open yet never count.
 */
export function currentDropId(drops: { id: string; status: string; startsAt: string }[]): string | null {
  const started = drops.filter((d) => d.status === "live" || d.status === "sold_out" || d.status === "ended");
  const live = started.find((d) => d.status === "live");
  if (live) return live.id;
  return started.sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0]?.id ?? null;
}

/** Someone sent a comeback message isn't asked again for this long. */
export const BACK_AGAIN_DAYS = 60;
/** How long a comeback offer lasts in the message. */
export const BACK_OFFER_DAYS = 14;

/** The comeback offer when the owner hasn't written one: a free extra for their trade, never a percentage. */
const BACK_OFFERS: Partial<Record<TemplateCategory, string>> = {
  beauty_hair: "a free ₦3,000 add-on",
  photography: "2 extra edited photos",
  spa_wellness: "a free head massage",
  fitness: "a free class for a friend",
  fashion: "free alterations",
  health_clinics: "a free blood pressure check",
  education: "a free extra lesson",
};
export function defaultBackOffer(category: string): string {
  return BACK_OFFERS[templateCategory(category)] ?? "a free extra with your visit";
}

export interface FollowUpMark {
  phone: string;
  kind: string;
  ref: string;
  skipped: boolean;
  at: string;
}

export interface NextVisitTikka {
  claimId: string;
  phone: string;
  name: string;
  title: string;
  issuedAt: string;
  expiresAt: string;
  token: string;
  booked: boolean;
}

export interface FollowUpInput {
  clients: Client[];
  marks: FollowUpMark[];
  nextVisits: NextVisitTikka[];
  /** The loyalty card while it's live: friend thank-yous waiting and who hasn't had their card. */
  loyalty: { friends: Record<string, { label: string; until: string; friend?: string; ref: string }[]>; sent?: Record<string, string> } | null;
  /** Each service's days until due back (0: never), by name; missing: Tikka's guess. */
  rebook: Record<string, number>;
  category: string;
  businessName: string;
  /** Their page, for "Book a time here". */
  link: string;
  /** The comeback offer in the owner's words, else the trade's default. */
  backOffer?: string | null;
  /**
   * The current drop (`currentDropId()`): only its claimers get the drop's rows (Claimed today,
   * Hasn't come in yet, Runs out tomorrow). Claimers from earlier drops are followed up for their
   * other reasons (due back, haven't been back, …), never sent a whole old list. Null: no drop yet.
   */
  currentDrop: string | null;
  /**
   * Aftercare and rebook (Tikka Plus, lib/aftercare.ts): the owner's own tips by service name
   * (lowercase). Null: off (no Tikka Plus), so no aftercare rows.
   */
  aftercare?: { own: Record<string, string> } | null;
  /** Gave their details on the page and didn't finish booking, in the last 7 days (lib/booking-starts.ts). */
  starts?: BookingStart[];
  /** Birthday reminders (Tikka Plus, lib/birthdays.ts): the reward the owner gives and which are used. Null: off. */
  birthdays?: { program: BirthdayProgram | null; uses: LoyaltyUse[]; /** Photos in the gallery, by number: the message can go with one. */ looks?: Record<string, Look[]> } | null;
  /** Visits whose review is already in (booking or claim ids): never asked again. */
  reviewed?: Set<string>;
  now: Date;
}

/** Aftercare goes the morning after a visit; if it's missed, it still fits the day after. */
export const AFTERCARE_DAYS = 2;

export interface FollowUp {
  /** One per person: their number. */
  phone: string;
  /** Their page in the client book; null when they aren't a customer yet (didn't finish booking). */
  clientKey: string | null;
  name: string;
  kind: FollowUpKind;
  /** What the mark is about (Tikka, booking, day, friend, month). */
  ref: string;
  /** "₦5,000 off any makeup · claimed 2pm" */
  why: string;
  /** The WhatsApp message, ready to send (the owner can change it). Empty for "card": the loyalty card sends itself. */
  message: string;
  /** The same reason without a time, for Spark's message about one free time. */
  ask?: SlotAsk;
  /** A birthday that can go with a photo of a look they had (lib/birthday-memory.ts). */
  memory?: Memory;
  /** Other reasons for the same person today, after the main one. */
  also: FollowUpKind[];
}

const DAY = 86_400_000;
const first = (name: string) => name.trim().split(/\s+/)[0] || "there";
const dayOf = (iso: string | Date) => watParts(iso).day;
const addDays = (day: string, n: number) => dayOf(new Date(new Date(`${day}T12:00:00+01:00`).getTime() + n * DAY));
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00+01:00`).getTime() - new Date(`${a}T12:00:00+01:00`).getTime()) / DAY);
const weeksText = (days: number) => (days >= 60 ? `${Math.round(days / 30)} months` : days >= 14 ? `${Math.round(days / 7)} weeks` : `${days} days`);

/**
 * How long after their last visit this customer is due back: the owner's gap for the service, else
 * their own habit after 3+ visits (the middle gap between visits), else Tikka's guess from the
 * service's name and the trade. 0: never (bridal, events).
 */
export function dueGapDays(c: Pick<Client, "history">, title: string, rebook: Record<string, number>, category: string): number {
  const set = rebook[title.trim().toLowerCase()];
  if (set !== undefined) return set;
  const guess = nextVisitGapDays(title, category);
  if (!guess) return 0;
  const days = [...new Set(visits(c).map((v) => dayOf(v.at)))].sort();
  if (days.length >= 3) {
    const gaps = days.slice(1).map((d, i) => daysBetween(days[i], d)).sort((a, b) => a - b);
    const mid = gaps[Math.floor(gaps.length / 2)];
    if (mid >= 7) return Math.min(180, mid);
  }
  return guess;
}

/** Visits that happened (came, paid, used, or a past visit), newest first. */
function visits(c: Pick<Client, "history">) {
  return c.history.filter((h) => !h.towards && (h.status === "came" || h.status === "paid" || h.status === "used"));
}

export function followUps(input: FollowUpInput): FollowUp[] {
  const { now, businessName: biz, link } = input;
  const today = dayOf(now);
  const tomorrow = addDays(today, 1);
  const marked = new Set(input.marks.map((m) => `${m.phone}|${m.kind}|${m.ref}`));
  const isMarked = (phone: string, kind: FollowUpKind, ref: string) => {
    const m = markOf(kind, ref);
    return marked.has(`${phone}|${m.kind}|${m.ref}`);
  };
  const markedAt = new Map(input.marks.map((m) => [`${m.phone}|${m.kind}|${m.ref}`, new Date(m.at).getTime()]));
  const lastBack = new Map<string, number>();
  for (const m of input.marks) if (m.kind === "back") lastBack.set(m.phone, Math.max(lastBack.get(m.phone) ?? 0, new Date(m.at).getTime()));
  // Ask, don't announce: a question they can answer with one word, and the link as the other way.
  const book = (extra = "") => ` Or pick a time here: ${link}${extra}`;
  const offer = input.backOffer?.trim() || defaultBackOffer(input.category);

  const still = (reward: string, expiresAt?: string, tikka?: string): SlotAsk => ({ words: `You still have ${offerWords(reward)} with us${expiresAt ? `, any time until ${shortDate(expiresAt)}` : ""}.`, until: expiresAt ? dayOf(expiresAt) : undefined, tikka });

  const out: FollowUp[] = [];
  const nextByPhone = new Map<string, NextVisitTikka[]>();
  for (const n of input.nextVisits) nextByPhone.set(n.phone, [...(nextByPhone.get(n.phone) ?? []), n]);

  // Didn't finish booking: theirs until Send or Done, or something is booked.
  const starts = new Map((input.starts ?? []).filter((s) => !isMarked(s.phone, "started", s.id)).map((s) => [s.phone, s]));
  const started = (s: BookingStart, name: string) => ({
    kind: "started" as const,
    ref: s.id,
    why: `Wanted ${s.service} · ${startWhen(s.startsAt)}`,
    message: startMessage({ ...s, firstName: name }, biz, link, now),
    ask: { words: `I saw you wanted to book ${lower(s.service)} but didn't finish.` },
  });

  for (const c of input.clients) {
    if (!c.phone) continue;
    const phone = c.phone;
    const name = first(c.name);
    const found: Omit<FollowUp, "also" | "phone" | "clientKey" | "name">[] = [];
    const start = starts.get(phone);
    if (start) {
      starts.delete(phone);
      found.push(started(start, name));
    }
    // Only the current drop's Tikkas (decided 20 Dec 2026: an owner sent a long list of old claimers).
    const tikkas = c.history.filter((h) => h.kind === "tikka" && h.status === "claimed" && h.claimId && !!input.currentDrop && h.dropId === input.currentDrop);

    // Claimed today: thank them and get a time in the diary while it's fresh.
    for (const t of tikkas) {
      if (dayOf(t.at) !== today || isMarked(phone, "claimed", t.claimId!)) continue;
      const reward = t.title.replace(/^Tikka: /, "");
      found.push({ kind: "claimed", ref: t.claimId!, why: reward, ask: still(reward, t.expiresAt), message: `Hi ${name}! It's ${biz} 😊 Thank you for getting our offer today. You have ${offerWords(reward)} with us, any time until ${shortDate(t.expiresAt ?? now.toISOString())}. When would you like to come in?${book()}` });
    }
    // Runs out tomorrow: a Tikka or a next-visit reward.
    for (const t of tikkas) {
      if (!t.expiresAt || dayOf(t.expiresAt) !== tomorrow || isMarked(phone, "expiring", t.claimId!)) continue;
      const reward = t.title.replace(/^Tikka: /, "");
      found.push({ kind: "expiring", ref: t.claimId!, why: reward, ask: still(reward, t.expiresAt), message: `Hi ${name}, quick one from ${biz}: tomorrow is the last day to use your ${lower(reward)}. Can you come in today or tomorrow? Reply and I'll keep a time for you.${book()}` });
    }
    // Hasn't come in yet: claimed on an earlier day, not used, not booked (a booked one sits on its
    // booking), still good after tomorrow's reminder day. Once per Tikka; someone thanked on the day
    // waits a few days. The drop ending doesn't matter: each Tikka has its own days.
    for (const t of tikkas) {
      if (dayOf(t.at) === today || !t.expiresAt || new Date(t.expiresAt).getTime() <= now.getTime() || dayOf(t.expiresAt) === tomorrow) continue;
      if (isMarked(phone, "unused", t.claimId!)) continue;
      const thanked = markedAt.get(`${phone}|claimed|${t.claimId}`);
      if (thanked && now.getTime() - thanked < UNUSED_AFTER_THANKS_DAYS * DAY) continue;
      const reward = t.title.replace(/^Tikka: /, "");
      const until = dayOf(t.expiresAt) === today ? "today" : shortDate(t.expiresAt);
      found.push({
        kind: "unused",
        ref: `${UNUSED_REF}${t.claimId}`,
        why: `${reward} · until ${until}`,
        ask: still(reward, t.expiresAt),
        message: `Hi ${name}! It's ${biz} 😊 Just checking in: you still have ${offerWords(reward)} with us, any time until ${until}. When would you like to come in?${book()}`,
      });
    }
    for (const n of nextByPhone.get(phone) ?? []) {
      if (n.booked) continue;
      if (dayOf(n.expiresAt) === tomorrow) {
        if (!isMarked(phone, "expiring", n.claimId))
          found.push({ kind: "expiring", ref: n.claimId, why: n.title, ask: still(n.title, n.expiresAt, n.token), message: `Hi ${name}, quick one from ${biz}: tomorrow is the last day to use your ${lower(n.title)}. Can you come in today or tomorrow? Reply and I'll keep a time for you.${book(`?tikka=${encodeURIComponent(n.token)}`)}` });
        continue;
      }
      const week = now.getTime() - new Date(n.issuedAt).getTime() >= NEXT_VISIT_NUDGE_DAYS * DAY;
      const lastWeek = new Date(n.expiresAt).getTime() - now.getTime() <= NEXT_VISIT_NUDGE_DAYS * DAY;
      if ((week || lastWeek) && !isMarked(phone, "next_visit", n.claimId))
        found.push({
          kind: "next_visit",
          ref: n.claimId,
          why: `${n.title} · until ${shortDate(n.expiresAt)}`,
          ask: still(n.title, n.expiresAt, n.token),
          message: `Hi ${name}! It's ${biz}. Just reminding you, you still have ${offerWords(n.title)} with us, any time until ${shortDate(n.expiresAt)}. Shall I book you in?${book(`?tikka=${encodeURIComponent(n.token)}`)}`,
        });
    }
    // Aftercare: a visit 1 or 2 days ago (a booking or a sale, not a past visit the owner added),
    // that service's tips, and when they're due back unless something is booked already.
    if (input.aftercare) {
      const v = visits(c).find((h) => h.kind === "booking" || h.kind === "sale");
      const vDay = v ? dayOf(v.at) : null;
      const ago = vDay ? daysBetween(vDay, today) : 0;
      if (v && vDay && ago >= 1 && ago <= AFTERCARE_DAYS && !isMarked(phone, "aftercare", vDay)) {
        const title = v.title.replace(/^Tikka: /, "");
        const tips = tipsFor(title, input.aftercare.own);
        if (tips.length) {
          const gap = c.next ? 0 : dueGapDays(c, title, input.rebook, input.category);
          found.push({
            kind: "aftercare",
            ref: vDay,
            why: `${title} · ${ago === 1 ? "yesterday" : shortDate(v.at)}`,
            message: aftercareMessage({ name, business: biz, service: title, tips, when: ago === 1 ? "yesterday" : "the other day", due: gap > 0 ? shortDate(`${addDays(vDay, gap)}T12:00:00+01:00`) : null, link }),
          });
        }
      }
    }
    // A birthday coming up: about three weeks before, and once more in the last week. Not when they're
    // booked already, or have used this year's reward.
    if (input.birthdays && c.note.birthday && !c.next) {
      const uses = input.birthdays.uses.filter((u) => u.phone === phone);
      const due = reminderDue(c.note.birthday, today, input.marks.filter((m) => m.phone === phone && m.kind === "birthday"));
      if (due && !uses.some((u) => u.slot === "birthday" && u.card === Number(due.day.slice(0, 4)))) {
        const r = birthdayReward(c.note, input.birthdays.program, today, uses);
        const reward = r?.day === due.day ? r : null;
        const words = { name, business: biz, days: due.days, day: due.day, reward, link };
        const memory = birthdayMemory(input.birthdays.looks?.[phone] ?? [], c.photo, words, now);
        found.push({
          kind: "birthday",
          ref: due.ref,
          why: `${dayMonth(due.day)}, ${birthdaySoon(due.days)}${reward ? ` · ${reward.label}` : ""}`,
          ask: { words: due.days === 0 ? "Happy birthday 🎉 Come and treat yourself." : `Your birthday is coming up 🎉${reward ? ` We have ${offerWords(reward.label)} saved for you.` : " Come and treat yourself."}`, until: reward?.to, ...(reward && due.days > 0 ? { from: reward.from, early: "Your birthday is coming up 🎉 Come and treat yourself." } : {}) },
          message: birthdayMessage(words),
          ...(memory ? { memory } : {}),
        });
      }
    }
    // A friend they sent came in: their thank-you is waiting.
    for (const f of input.loyalty?.friends[phone] ?? []) {
      if (isMarked(phone, "friend", f.ref)) continue;
      const who = f.friend ? `sending ${f.friend} our way` : "sending your friend our way";
      found.push({ kind: "friend", ref: f.ref, why: `${f.label} · until ${shortDate(f.until)}`, ask: { words: `Thank you so much for ${who} 🙏 You get ${offerWords(f.label)} on your next visit.`, until: dayOf(f.until) }, message: `Hi ${name}! It's ${biz}. Thank you so much for ${who} 🙏 As a thank-you, you get ${offerWords(f.label)} on your next visit, any time before ${shortDate(f.until)}. When are you coming in?` });
    }
    // A booked visit they came to, not long ago: the pass takes their review.
    const v = c.history.find((h) => h.kind === "booking" && (h.status === "came" || h.status === "paid") && h.passToken && new Date(h.at).getTime() <= now.getTime());
    if (v && c.lastVisit && dayOf(c.lastVisit) === dayOf(v.at) && now.getTime() - new Date(v.at).getTime() <= REVIEW_ASK_DAYS * DAY && v.bookingId && !input.reviewed?.has(v.bookingId) && !(v.claimId && input.reviewed?.has(v.claimId)) && !isMarked(phone, "review", v.bookingId))
      found.push({ kind: "review", ref: v.bookingId, why: `${v.title} · ${shortDate(v.at)}`, message: reviewAskMessage(biz, { firstName: name, service: v.title }, v.passToken!) });

    // Due back: their usual gap since the last visit has passed, nothing booked, nothing owed.
    const last = visits(c)[0];
    if (last && !c.next && c.owedKobo <= 0) {
      const lastDay = dayOf(last.at);
      const title = last.title.replace(/^Tikka: /, "");
      const gap = dueGapDays(c, title, input.rebook, input.category);
      if (gap > 0) {
        const due = addDays(lastDay, gap);
        if (today >= due && today < addDays(due, DUE_WINDOW_DAYS) && !isMarked(phone, "due", lastDay))
          found.push({
            kind: "due",
            ref: lastDay,
            why: `${title} · ${weeksText(daysBetween(lastDay, today))} ago`,
            ask: { words: `It's been ${weeksText(daysBetween(lastDay, today))} since your ${lower(title)}, so you might be due for the next one.` },
            message: `Hi ${name}! It's ${biz}. It's been ${weeksText(daysBetween(lastDay, today))} since your ${lower(title)}, so you might be due for the next one. Want me to book you in this week?${book()}`,
          });
      }
    }
    // The loyalty card: they've come in, and nobody has sent them their card yet.
    if (input.loyalty?.sent && c.visits > 0 && !input.loyalty.sent[phone]) found.push({ kind: "card", ref: "card", why: `${c.visits} ${c.visits === 1 ? "visit" : "visits"} on their card`, message: "" });

    // Haven't been back: 60+ days, nothing booked, with the comeback offer. Not again for 60 days.
    if (clientStage(c, now) === "away" && now.getTime() - (lastBack.get(phone) ?? 0) > BACK_AGAIN_DAYS * DAY) {
      const until = shortDate(new Date(now.getTime() + BACK_OFFER_DAYS * DAY).toISOString());
      found.push({
        kind: "back",
        ref: today.slice(0, 7),
        ask: { words: "It's been a while, how are you? We'd love to see you again." },
        why: `Last came ${weeksText(daysBetween(dayOf(c.lastVisit!), today))} ago · ${c.visits} ${c.visits === 1 ? "visit" : "visits"}`,
        message: `Hi ${name}, it's ${biz}. It's been a while, how are you? We'd love to see you again, so here's something just for you: ${offer} on your next visit, if you come by ${until}. Shall I book you in?${book()}`,
      });
    }

    if (!found.length) continue;
    const rank = (k: FollowUpKind) => FOLLOW_UP_KINDS.findIndex((x) => x.id === k);
    found.sort((a, b) => rank(a.kind) - rank(b.kind));
    const [main, ...rest] = found;
    out.push({ ...main, phone, clientKey: c.key, name: c.name, also: [...new Set(rest.map((r) => r.kind))].filter((k) => k !== main.kind) });
  }
  // The rest aren't customers yet.
  for (const s of starts.values()) out.push({ ...started(s, first(s.firstName)), phone: s.phone, clientKey: null, name: s.firstName, also: [] });
  const rank = (k: FollowUpKind) => FOLLOW_UP_KINDS.findIndex((x) => x.id === k);
  return out.sort((a, b) => rank(a.kind) - rank(b.kind) || (a.kind === "birthday" ? a.ref.localeCompare(b.ref) : 0) || a.name.localeCompare(b.name));
}

/** "4 of 11 came back": comeback messages sent (not skipped) in the last 90 days, and how many came in after. */
export function cameBack(clients: Client[], marks: FollowUpMark[], now: Date): { sent: number; came: number } {
  const byPhone = new Map(clients.filter((c) => c.phone).map((c) => [c.phone!, c]));
  const since = now.getTime() - 90 * DAY;
  const latest = new Map<string, number>();
  for (const m of marks) if (m.kind === "back" && !m.skipped && new Date(m.at).getTime() >= since) latest.set(m.phone, Math.max(latest.get(m.phone) ?? 0, new Date(m.at).getTime()));
  let came = 0;
  for (const [phone, at] of latest) {
    const c = byPhone.get(phone);
    if (c?.lastVisit && new Date(c.lastVisit).getTime() > at) came++;
  }
  return { sent: latest.size, came };
}

export { BRING_BACK_DAYS, offerWords };

/** The 6pm push: "Follow up: 3 messages to send" / "Ada, Bola and Chi are waiting to hear from you." */
export function followUpNudgeText(a: { day: string; names: string[] }): { title: string; body: string; url: string; tag: string } | null {
  const names = [...new Set(a.names.map(first))];
  if (!names.length) return null;
  const n = names.length;
  const who = n === 1 ? names[0] : n === 2 ? `${names[0]} and ${names[1]}` : n === 3 ? `${names[0]}, ${names[1]} and ${names[2]}` : `${names[0]}, ${names[1]} and ${n - 2} more`;
  return {
    title: `Who to message: ${n} ${n === 1 ? "message" : "messages"} to send`,
    body: `${who} ${n === 1 ? "is" : "are"} waiting to hear from you. Tap to send from your WhatsApp.`,
    url: "/app/follow-up",
    tag: `follow-up-${a.day}`,
  };
}
