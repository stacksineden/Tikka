// NEW DIRECTION: the client book (docs/NEW_DIRECTION.md section 12, "Customers"). One customer per
// person, matched by WhatsApp number; bookings, sales at the counter and Tikkas all join to the same
// person. A walk-in saved without a number is its own customer until the owner matches them.
// Pure, so the list, the customer's page and the tests agree. Amounts are kobo.

import type { BirthdayGift } from "./birthdays";
import { dayLabel, watParts, type Booking } from "./bookings";
import type { PayMethod, Sale } from "./ledger";
import { owedOf, paidOf } from "./ledger";
import { phoneKey } from "./phone";

export interface ClientVisit {
  at: string;
  kind: "booking" | "sale" | "tikka" | "past";
  title: string;
  detail?: string;
  /** Money in from this visit: the deposit plus what was paid at the counter. */
  paidKobo: number;
  owedKobo: number;
  status: "came" | "booked" | "no_show" | "cancelled" | "claimed" | "used" | "paid";
  methods: PayMethod[];
  /** The sale behind it, when there is one (so a pay link can settle its balance). */
  saleId?: string;
  /** The Tikka behind it (so a pay link can be connected to it), and the drop it came from. */
  claimId?: string;
  dropId?: string;
  /** A booking: its id, and the deposit already on it (a pay link can be its deposit while it has none). */
  bookingId?: string;
  depositKobo?: number;
  /** How long it was booked for. */
  minutes?: number;
  /** When the booking was made (a Follow up message sent after that didn't bring it). */
  bookedAt?: string;
  /** A booking's pass link token (owners only): "Send pass" and "Ask for a review". */
  passToken?: string;
  /** The sale's own numbers (no deposit) and what's on it: what Take payment works on. */
  sale?: { totalKobo: number; paidKobo: number; item: string };
  /** A Tikka: when it runs out, and whether the owner gave it more time. */
  expiresAt?: string;
  extended?: boolean;
  /** Nothing left to pay for this visit (false: a booking they came to that hasn't been settled on Today yet). The loyalty card stamps only settled visits. */
  settled?: boolean;
  /** The Tikka that went with this booking or sale (booked for it, or used the same day): one visit, not two. */
  tikka?: { reward: string; used: boolean };
  /** A payment link paid around a booking they came to (or paid ahead for): money for that visit, not a visit of its own. */
  towards?: { bookingId: string; at: string; title: string };
  /** Prepaid packages (lib/packages.ts): the money that bought one (its visits come later), or a visit used from one. */
  pkg?: "bought" | "visit";
  /** A visit before Tikka that the owner added ("Add a past visit"): its id, its day, and whether they said what was paid. */
  past?: { id: string; day: string; paidKobo?: number };
}

/** A visit before Tikka recorded it, added by the owner. Counts as a visit and for the loyalty card; never in Money. */
export interface PastVisit {
  id: string;
  phone: string;
  /** YYYY-MM-DD (WAT) */
  day: string;
  title: string;
  paidKobo?: number;
  createdAt: string;
}

/** How a customer first got into the client book: the first thing Tikka recorded for their number. */
export type JoinRoute = "birthday" | "tikka" | "online" | "owner_booking" | "walk_in" | "added";

export const JOIN_ROUTES: { id: JoinRoute; label: string }[] = [
  { id: "added", label: "Added by you" },
  { id: "owner_booking", label: "You booked them" },
  { id: "online", label: "Booked online" },
  { id: "tikka", label: "Claimed a Tikka" },
  { id: "walk_in", label: "Walk-in" },
  { id: "birthday", label: "Birthday link" },
];

export const joinLabel = (r: JoinRoute) => JOIN_ROUTES.find((x) => x.id === r)!.label;

/** Noon WAT on a day: when a past visit sits in the history. */
export const pastVisitAt = (day: string) => new Date(`${day}T12:00:00+01:00`).toISOString();

/** How far from a booking a payment link still belongs to it ("Balance" the day before, "Edited photos" the day after). */
export const PAY_LINK_JOIN_DAYS = 3;

export interface ClientNote {
  notes?: string;
  /** "MM-DD" */
  birthday?: string;
  /** The name the owner saved for this number ("Change their name to …"): shown everywhere instead of what was typed. */
  name?: string;
  /** When the owner added this customer ("Add a customer"). */
  addedAt?: string;
  /** Joined from the birthday link (lib/birthdays.ts): what they were promised, and when. */
  birthdayPromise?: BirthdayGift;
  birthdayJoinedAt?: string;
  /** The owner took their birthday reward away. */
  birthdayOff?: boolean;
  /** New to the business when they joined from the birthday link: it's how they got in. */
  birthdayLinkAt?: string;
}

export interface Client {
  key: string;
  name: string;
  phone?: string;
  /** Their picture: a photo in the owner's gallery (its id), picked by the owner (components/clients/ClientPhoto.tsx). */
  photo?: string;
  visits: number;
  spentKobo: number;
  owedKobo: number;
  noShows: number;
  lastVisit?: string;
  next?: { at: string; service: string; passToken?: string };
  sources: ("booking" | "walk_in" | "drop")[];
  /** How they first got into the client book ("Added by you", "Claimed a Tikka", …). */
  joined: JoinRoute;
  history: ClientVisit[];
  note: ClientNote;
  /** A Tikka they haven't used and that hasn't run out (the one that runs out first): "Book them in" books it. */
  openTikka?: OpenTikka;
}

export interface OpenTikka {
  claimId: string;
  reward: string;
  expiresAt?: string;
  extended: boolean;
  /** A booking is already made for it (not cancelled). */
  booked: boolean;
  /** The drop it came from. */
  dropId?: string;
}

export interface TikkaClaim {
  id?: string;
  name: string;
  phone: string;
  reward: string;
  claimedAt: string;
  redeemedAt?: string;
  spentKobo?: number;
  expiresAt?: string;
  extendedAt?: string;
  /** The drop it came from: Follow up only chases the current drop's claimers. */
  dropId?: string;
}

export { phoneKey };

/** The key of a customer saved without a number: their name, lower-cased. */
export const nameKey = (name: string) => `name:${name.trim().toLowerCase().replace(/\s+/g, " ")}`;

export function buildClients(input: { bookings: Booking[]; sales: Sale[]; claims: TikkaClaim[]; notes: Record<string, ClientNote>; past?: PastVisit[]; now: Date }): Client[] {
  const map = new Map<string, Client>();
  // How they joined: whatever was recorded first for them (when it was made, not when the visit was).
  const joinedAt = new Map<string, string>();
  const joined = (c: Client, route: JoinRoute, at: string) => {
    const seen = joinedAt.get(c.key);
    if (!seen || at < seen) {
      joinedAt.set(c.key, at);
      c.joined = route;
    }
  };
  // One name per number: the one the owner saved, else the name from their first booking, sale or
  // Tikka (what was typed later, "Mofyn" for "Mofinyinfoluwa", doesn't change it).
  const firstAt = new Map<string, string>();
  const get = (phone: string | undefined, name: string, at: string) => {
    const key = phoneKey(phone) ?? nameKey(name);
    let c = map.get(key);
    if (!c) {
      c = { key, name: name.trim() || "Client", phone: phoneKey(phone) ?? undefined, visits: 0, spentKobo: 0, owedKobo: 0, noShows: 0, sources: [], joined: "walk_in", history: [], note: input.notes[key] ?? {} };
      map.set(key, c);
      firstAt.set(key, at);
    } else if (name.trim() && at < (firstAt.get(key) ?? "")) {
      c.name = name.trim();
      firstAt.set(key, at);
    }
    return c;
  };
  const add = (c: Client, s: Client["sources"][number]) => {
    if (!c.sources.includes(s)) c.sources.push(s);
  };

  const salesByBooking = new Map(input.sales.filter((s) => s.bookingId).map((s) => [s.bookingId!, s]));
  const now = input.now.getTime();

  for (const b of input.bookings) {
    const c = get(b.phone, b.firstName, b.createdAt || b.startsAt);
    add(c, "booking");
    joined(c, b.source === "owner" ? "owner_booking" : b.source === "tikka" ? "tikka" : "online", b.createdAt || b.startsAt);
    const sale = salesByBooking.get(b.id);
    const deposit = b.depositPaidKobo ?? 0;
    const paid = deposit + (sale ? paidOf(sale) : 0);
    const owed = sale ? owedOf(sale) : 0;
    const past = new Date(b.startsAt).getTime() < now;
    const came = b.status === "arrived" || !!sale;
    const status: ClientVisit["status"] = b.status === "cancelled" ? "cancelled" : b.status === "no_show" ? "no_show" : came ? "came" : "booked";
    // Settled: Take payment (or Finish) left nothing owed, or the deposit already covered the whole price.
    const settled = sale ? owed <= 0 : !!b.paidInFull || (!!b.priceKobo && deposit >= b.priceKobo);
    c.history.push({ at: b.startsAt, kind: "booking", title: b.service, detail: b.detail, paidKobo: paid, owedKobo: owed, settled, status, methods: sale ? [...new Set(sale.payments.map((p) => p.method))] : [], saleId: sale?.id, bookingId: b.id, minutes: b.minutes, bookedAt: b.createdAt || undefined, depositKobo: deposit, passToken: b.viewToken, sale: sale ? { totalKobo: sale.totalKobo, paidKobo: paidOf(sale), item: sale.item } : undefined, ...(sale?.packageUse ? { pkg: "visit" as const } : {}) });
    c.spentKobo += paid;
    c.owedKobo += owed;
    if (status === "no_show") c.noShows++;
    if (came && past) c.visits++;
    if (status === "booked" && !past && (!c.next || b.startsAt < c.next.at)) c.next = { at: b.startsAt, service: b.service, passToken: b.viewToken };
  }

  // A payment link paid within a few days of a booking they came to (or one still ahead) is money for
  // that visit: the owner sends the balance the day before or the edited photos the day after. It keeps
  // its own row (and receipt) but isn't another visit. Other sales, and links with no booking near, are visits.
  const joinMs = PAY_LINK_JOIN_DAYS * 86_400_000;
  const bookingById = new Map(input.bookings.map((b) => [b.id, b]));
  const linkedPaid = new Map<string, number>();
  for (const s of input.sales) {
    if (s.bookingId || s.teamJob) continue; // counted with its booking; pay for another business's job isn't a customer
    const c = get(s.phone, s.name, s.at);
    joined(c, "walk_in", s.at);
    const paid = paidOf(s);
    const owed = owedOf(s);
    // Bought a prepaid package: money now, and each visit counts on the day they use it.
    if (s.packageId) {
      c.history.push({ at: s.at, kind: "sale", title: s.item, paidKobo: paid, owedKobo: owed, status: "paid", methods: [...new Set(s.payments.map((p) => p.method))], saleId: s.id, sale: { totalKobo: s.totalKobo, paidKobo: paid, item: s.item }, towards: { bookingId: "", at: s.at, title: "their prepaid visits" }, pkg: "bought" });
      c.spentKobo += paid;
      c.owedKobo += owed;
      continue;
    }
    const byLink = s.payments.length > 0 && s.payments.every((p) => p.method === "pay_link");
    const t = new Date(s.at).getTime();
    const host = byLink
      ? c.history
          .filter((h) => h.kind === "booking" && h.bookingId && Math.abs(new Date(h.at).getTime() - t) <= joinMs && (h.status === "came" || (h.status === "booked" && new Date(h.at).getTime() >= now)))
          .sort((a, b) => Math.abs(new Date(a.at).getTime() - t) - Math.abs(new Date(b.at).getTime() - t))[0]
      : undefined;
    if (!host) add(c, "walk_in");
    c.history.push({ at: s.at, kind: "sale", title: s.item, paidKobo: paid, owedKobo: owed, status: "paid", methods: [...new Set(s.payments.map((p) => p.method))], saleId: s.id, claimId: s.claimId, sale: { totalKobo: s.totalKobo, paidKobo: paid, item: s.item }, towards: host ? { bookingId: host.bookingId!, at: host.at, title: host.title } : undefined, ...(s.packageUse ? { pkg: "visit" as const } : {}) });
    c.spentKobo += paid;
    c.owedKobo += owed;
    if (host) {
      // A booking not settled on Today yet is settled once its deposit and the links paid towards it cover its price.
      const sum = (linkedPaid.get(host.bookingId!) ?? 0) + paid;
      linkedPaid.set(host.bookingId!, sum);
      const price = bookingById.get(host.bookingId!)?.priceKobo;
      if (!host.saleId && price && (host.depositKobo ?? 0) + sum >= price) host.settled = true;
    } else c.visits++;
  }

  // A Tikka joins the booking made for it, or else (once used) a booking or sale the same day:
  // one visit and one row, and its amount only when that visit has none of its own.
  for (const t of input.claims) {
    const c = get(t.phone, t.name, t.claimedAt);
    add(c, "drop");
    joined(c, "tikka", t.claimedAt);
    const linked = t.id ? c.history.find((h) => h.kind === "booking" && h.bookingId && bookingById.get(h.bookingId)?.claimId === t.id && h.status !== "cancelled" && !h.tikka) : undefined;
    // A payment link made for this Tikka: its payment and the Tikka are one paid visit, whatever day it was paid.
    const paidFor = t.id && t.redeemedAt ? c.history.find((h) => h.kind === "sale" && h.claimId === t.id && !h.tikka && !h.towards) : undefined;
    const usedDay = t.redeemedAt ? watParts(t.redeemedAt).day : null;
    const host =
      linked ??
      paidFor ??
      (usedDay ? c.history.find((h) => !h.tikka && !h.towards && (h.kind === "sale" || (h.kind === "booking" && (h.status === "came" || h.status === "booked"))) && watParts(h.at).day === usedDay) : undefined);
    if (host) {
      host.tikka = { reward: t.reward, used: !!t.redeemedAt };
      host.claimId ??= t.id;
      if (t.redeemedAt) {
        // The host counted a visit when it was a sale, or a booking they came to that's past.
        const counted = host.kind === "sale" || (host.status === "came" && new Date(host.at).getTime() < now);
        if (!counted) c.visits++;
        if (host.kind === "booking" && host.status === "booked") host.status = "came";
        if (!host.paidKobo && t.spentKobo) {
          host.paidKobo = t.spentKobo;
          c.spentKobo += t.spentKobo;
        }
      }
      continue;
    }
    // A used Tikka is a visit on the day they came in (redeemed), not the day they claimed it.
    c.history.push({ at: t.redeemedAt ?? t.claimedAt, kind: "tikka", title: `Tikka: ${t.reward}`, paidKobo: t.spentKobo ?? 0, owedKobo: 0, status: t.redeemedAt ? "used" : "claimed", methods: [], claimId: t.id, dropId: t.dropId, expiresAt: t.expiresAt, extended: !!t.extendedAt });
    if (t.redeemedAt) {
      c.visits++;
      c.spentKobo += t.spentKobo ?? 0;
    }
  }

  // The Tikka "Book them in" books: not used, not run out, the one that runs out first.
  for (const t of [...input.claims].sort((a, b) => (a.expiresAt ?? "9").localeCompare(b.expiresAt ?? "9"))) {
    if (!t.id || t.redeemedAt || (t.expiresAt && new Date(t.expiresAt).getTime() <= now)) continue;
    const c = get(t.phone, t.name, t.claimedAt);
    if (c.openTikka) continue;
    const booked = input.bookings.some((b) => b.claimId === t.id && b.status !== "cancelled");
    c.openTikka = { claimId: t.id, reward: t.reward, expiresAt: t.expiresAt, extended: !!t.extendedAt, booked, dropId: t.dropId };
  }

  // Customers the owner added, and visits before Tikka (the owner added those too): a visit and
  // what they paid, for the loyalty card as well; Money never reads them.
  for (const [key, note] of Object.entries(input.notes)) {
    if (!phoneKey(key)) continue;
    if (note.addedAt) joined(get(key, note.name ?? "", note.addedAt), "added", note.addedAt);
    if (note.birthdayLinkAt) joined(get(key, note.name ?? "", note.birthdayLinkAt), "birthday", note.birthdayLinkAt);
  }
  for (const v of input.past ?? []) {
    const c = get(v.phone, input.notes[phoneKey(v.phone) ?? ""]?.name ?? "", v.createdAt);
    joined(c, "added", v.createdAt);
    const at = pastVisitAt(v.day);
    c.history.push({ at, kind: "past", title: v.title, paidKobo: v.paidKobo ?? 0, owedKobo: 0, settled: true, status: "came", methods: [], past: { id: v.id, day: v.day, paidKobo: v.paidKobo } });
    c.spentKobo += v.paidKobo ?? 0;
    if (new Date(at).getTime() <= now) c.visits++;
  }

  for (const c of map.values()) {
    if (c.note.name) c.name = c.note.name;
    c.history.sort((a, b) => b.at.localeCompare(a.at));
    c.lastVisit = c.history.find((h) => !h.towards && (h.status === "came" || h.status === "paid" || h.status === "used") && new Date(h.at).getTime() <= now)?.at;
  }
  return [...map.values()];
}

export type ClientSort = "recent" | "visits" | "spent" | "away" | "owes";

export function sortClients(list: Client[], sort: ClientSort): Client[] {
  const by = [...list];
  const last = (c: Client) => c.lastVisit ?? c.next?.at ?? c.history[0]?.at ?? "";
  if (sort === "visits") by.sort((a, b) => b.visits - a.visits || b.spentKobo - a.spentKobo);
  else if (sort === "spent") by.sort((a, b) => b.spentKobo - a.spentKobo);
  else if (sort === "owes") return by.filter((c) => c.owedKobo > 0).sort((a, b) => b.owedKobo - a.owedKobo);
  else if (sort === "away") return by.filter((c) => c.lastVisit && !c.next).sort((a, b) => (a.lastVisit ?? "").localeCompare(b.lastVisit ?? ""));
  else by.sort((a, b) => last(b).localeCompare(last(a)));
  return by;
}

/** Customers with a number whose first name matches a walk-in saved without one ("Is this Ada Nwosu?"). */
export function possibleMatches(walkIn: Client, all: Client[]): Client[] {
  if (walkIn.phone) return [];
  const first = walkIn.name.split(" ")[0].toLowerCase();
  return all.filter((c) => c.phone && c.name.split(" ")[0].toLowerCase() === first);
}

/**
 * When a Tikka runs out, in owners' words: "Use by today", "Use by tomorrow", "Use by Mon 30 Nov",
 * or "Ran out Sun 23 Nov". `soon` is true for today and tomorrow (worth a nudge).
 */
export function tikkaUseBy(expiresAt: string, now: Date): { text: string; soon: boolean; gone: boolean } {
  if (new Date(expiresAt).getTime() <= now.getTime()) return { text: `Ran out ${dayLabel(expiresAt)}`, soon: false, gone: true };
  const day = watParts(expiresAt).day;
  const today = watParts(now).day;
  const tomorrow = watParts(new Date(now.getTime() + 86_400_000)).day;
  if (day === today) return { text: "Use by today", soon: true, gone: false };
  if (day === tomorrow) return { text: "Use by tomorrow", soon: true, gone: false };
  return { text: `Use by ${dayLabel(expiresAt)}`, soon: false, gone: false };
}

/** "2 weeks ago", "today", "in 3 days". */
export function relativeDay(iso: string, now: Date): string {
  const day = (d: Date) => Math.floor((d.getTime() + 3_600_000) / 86_400_000);
  const diff = day(new Date(iso)) - day(now);
  if (diff === 0) return "today";
  if (diff === -1) return "yesterday";
  if (diff === 1) return "tomorrow";
  const n = Math.abs(diff);
  const unit = n < 14 ? `${n} days` : n < 60 ? `${Math.round(n / 7)} weeks` : `${Math.round(n / 30)} months`;
  return diff < 0 ? `${unit} ago` : `in ${unit}`;
}

/** What a pay link to this customer can be for (as Leads had for a Tikka, plus what they owe). */
export type PayReason =
  | { kind: "balance"; saleId: string; title: string; at: string; kobo: number }
  | { kind: "tikka"; claimId?: string; reward: string; at: string }
  | { kind: "deposit"; bookingId: string; title: string; at: string }
  | { kind: "other" };

/** Balances first (newest first), then deposits for bookings that have none, then Tikkas they haven't used, then anything else. */
export function payLinkReasons(c: Client): PayReason[] {
  const out: PayReason[] = [];
  for (const h of c.history) if (h.owedKobo > 0 && h.saleId) out.push({ kind: "balance", saleId: h.saleId, title: h.title, at: h.at, kobo: h.owedKobo });
  // A booking still to come (or here today, not marked paid) with no deposit: paying the link is its deposit.
  for (const h of c.history)
    if (h.kind === "booking" && h.bookingId && (h.status === "booked" || h.status === "came") && !h.saleId && !h.depositKobo)
      out.push({ kind: "deposit", bookingId: h.bookingId, title: h.title, at: h.at });
  for (const h of c.history) if (h.kind === "tikka" && h.status === "claimed") out.push({ kind: "tikka", claimId: h.claimId, reward: h.title.replace(/^Tikka: /, ""), at: h.at });
  out.push({ kind: "other" });
  return out;
}

/** What the pay link says it's for, filled in from the reason. */
export function payReasonNote(r: PayReason): string {
  if (r.kind === "balance") return `Balance for ${r.title}`.slice(0, 80);
  if (r.kind === "tikka") return `${r.reward} (your Tikka)`.slice(0, 80);
  if (r.kind === "deposit") return `Deposit for ${r.title}`.slice(0, 80);
  return "";
}

/** "+2348031110017" → "0803 111 0017", how owners write numbers; another country's keeps its +. */
export function formatPhone(e164: string | undefined): string {
  const k = phoneKey(e164);
  if (!k?.startsWith("+234")) return k ?? e164 ?? "";
  const d = "0" + k.slice(4);
  return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
}

/** Every customer's one name, by number ("+234…" → "Mofinyinfoluwa"): what Today and Calendar show instead of what was typed. */
export function namesByPhone(list: { name: string; phone?: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of list) if (c.phone) out[c.phone] = c.name;
  return out;
}

/** Every customer's picture, by number, for Today and Calendar. */
export function photosByPhone(list: { photo?: string; phone?: string }[]): Record<string, string> {
  return Object.fromEntries(list.flatMap((c) => (c.phone && c.photo ? [[c.phone, c.photo]] : [])));
}

/** Customers with a number and their one name: what the forms check a typed number against. */
export function knownCustomers(list: { name: string; phone?: string }[]): { name: string; phone: string }[] {
  return list.filter((c) => c.phone).map((c) => ({ name: c.name, phone: c.phone! }));
}

/** The customer's one name for a number, else what was typed. */
export function nameFor(names: Record<string, string>, phone: string | undefined, typed: string): string {
  const p = phoneKey(phone);
  return (p && names[p]) || typed;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * A known number typed with another name ("Mofyn" for 0803 … saved as "Mofinyinfoluwa"): the
 * customer, so the form asks "Use Mofinyinfoluwa" or "Change their name to Mofyn". Null when the
 * number is new, the name matches, or nothing's typed yet.
 */
export function nameClash<C extends { name: string; phone?: string }>(list: C[], name: string, phone: string): C | null {
  const p = phoneKey(phone);
  if (!p || name.trim().length < 2) return null;
  const c = list.find((x) => x.phone && phoneKey(x.phone) === p);
  return c && !sameName(c.name, name) ? c : null;
}

/** "…0017": the last 4 digits, to tell two customers with the same name apart. */
export const phoneTail = (e164: string | undefined) => (e164 ? `…${e164.replace(/\D/g, "").slice(-4)}` : "");

/** First names that more than one customer has ("chioma"), lower-cased. */
export function repeatedNames(list: { name: string }[]): Set<string> {
  const seen = new Map<string, number>();
  for (const c of list) {
    const f = c.name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    if (f) seen.set(f, (seen.get(f) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, n]) => n > 1).map(([f]) => f));
}

/** Search by name, or by number however it's typed: "0803 111", "803111", "+234 803 111". */
export function matchesSearch(c: { name: string; phone?: string }, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  if (c.name.toLowerCase().includes(t)) return true;
  let d = t.replace(/\D/g, "");
  if (d.length < 3 || !c.phone) return false;
  if (d.startsWith("234")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  const mine = c.phone.replace(/\D/g, "");
  return (c.phone.startsWith("+234") ? mine.slice(3) : mine).includes(d);
}

// "Bring them back" (docs/PLAN_DEC_2026.md, Step 9; Tikka Plus): three lists of people worth a
// message from the owner's own WhatsApp. Only customers with a number, and never someone already
// booked in.

const DAY_MS = 86_400_000;

/** Came in before, but not in the last `days` days, and nothing booked: most visits first. */
export function notBackSince(clients: Client[], days: number, now: Date): Client[] {
  const cutoff = now.getTime() - days * DAY_MS;
  return clients
    .filter((c) => c.phone && !c.next && c.lastVisit && new Date(c.lastVisit).getTime() < cutoff)
    .sort((a, b) => b.visits - a.visits || b.spentKobo - a.spentKobo || (a.lastVisit ?? "").localeCompare(b.lastVisit ?? ""));
}

/** Birthday this month (WAT), in date order; the ones already past this month last. */
export function birthdaysThisMonth(clients: Client[], now: Date): Client[] {
  const today = watParts(now).day; // YYYY-MM-DD
  const month = today.slice(5, 7);
  const day = today.slice(8, 10);
  return clients
    .filter((c) => c.phone && c.note.birthday?.slice(0, 2) === month)
    .sort((a, b) => {
      const da = a.note.birthday!.slice(3), db = b.note.birthday!.slice(3);
      const pa = da < day ? 1 : 0, pb = db < day ? 1 : 0;
      return pa - pb || da.localeCompare(db);
    });
}

/** Days from today ("YYYY-MM-DD") to the next birthday ("MM-DD"), 0 on the day. 29 February is kept on the 28th in other years. */
export function daysToBirthday(birthday: string, today: string): number {
  const at = (y: number) => {
    const leap = new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;
    return Date.parse(`${y}-${birthday === "02-29" && !leap ? "02-28" : birthday}T12:00:00Z`);
  };
  const y = Number(today.slice(0, 4)), t = Date.parse(`${today}T12:00:00Z`);
  return Math.round(((at(y) >= t ? at(y) : at(y + 1)) - t) / 86_400_000);
}

/** Claimed a Tikka but never came in (no visit at all) and nothing booked: newest claim first. */
export function claimedNeverCame(clients: Client[]): Client[] {
  const lastClaim = (c: Client) => c.history.find((h) => h.kind === "tikka")?.at ?? "";
  return clients
    .filter((c) => c.phone && c.visits === 0 && !c.next && c.history.some((h) => h.kind === "tikka" && h.status === "claimed"))
    .sort((a, b) => lastClaim(b).localeCompare(lastClaim(a)));
}
