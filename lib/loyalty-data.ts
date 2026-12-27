import "server-only";

// The loyalty card's data (supabase/migrations/20261231210000_loyalty.sql; rules in lib/loyalty.ts).
// Real businesses: get_loyalty(), save_loyalty_program(), use_loyalty_reward(), save_loyalty_cards()
// (owners only), loyalty_card_page() and record_loyalty_referral() (server only). The demo: in memory.
// Stamps are never stored: they're worked out from the client book each time, and each customer's
// card is saved behind a token so the public card page doesn't need the owner's session.

import { getClients } from "./clients-data";
import { phoneKey, type Client } from "./clients";
import { watParts } from "./bookings";
import { getBusiness, isDbId } from "./data";
import { hasPlus } from "./plus";
import { createClient } from "./supabase/server";
import { adminClient } from "./supabase/admin";
import { fromStored } from "./media-path";
import { birthdayRewardOn, readyBirthday, toGift, type BirthdayProgram } from "./birthdays";
import { friendLive, welcomeFor, type FriendProgram } from "./bring-friend";
import { cardState, countedVisits, friendThanksFor, loyaltyFor, rewardLabel, rewardValue, stampLine, type CardState, type LoyaltyProgram, type LoyaltyReferral, type LoyaltyReward, type LoyaltySlot, type LoyaltyState, type LoyaltyUse, type ReadyReward } from "./loyalty";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;

export interface LoyaltyData {
  program: LoyaltyProgram | null;
  uses: LoyaltyUse[];
  referrals: LoyaltyReferral[];
  /** Card tokens by number. */
  tokens: Record<string, string>;
  /** When the owner last tapped Send on each card, by number. */
  sent: Record<string, string>;
  /** Bring a friend (lib/bring-friend.ts): its own program; the friends brought are `referrals`. */
  friend: FriendProgram | null;
  /** Birthdays (lib/birthdays.ts): the reward the owner gives; people's birthdays are on their notes. */
  birthday: BirthdayProgram | null;
}

/* ------------------------------------------------------------------ demo store */

interface DemoStore {
  program: LoyaltyProgram | null;
  uses: LoyaltyUse[];
  referrals: LoyaltyReferral[];
  cards: Record<string, { token: string; state: CardState; sentAt?: string }>;
  friend?: FriendProgram | null;
  birthday?: BirthdayProgram | null;
  /** Bring a friend links by number. */
  friendLinks?: Record<string, string>;
}
const demo: Map<string, DemoStore> = ((globalThis as { __tikkaLoyalty?: Map<string, DemoStore> }).__tikkaLoyalty ??= new Map());
const demoTokens: Map<string, { ownerId: string; phone: string }> = ((globalThis as { __tikkaLoyaltyTokens?: Map<string, { ownerId: string; phone: string }> }).__tikkaLoyaltyTokens ??= new Map());
export const demoOf = (ownerId: string) => {
  let s = demo.get(ownerId);
  if (!s) demo.set(ownerId, (s = { program: null, uses: [], referrals: [], cards: {} }));
  return s;
};
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[b % 57]).join("");

/* ------------------------------------------------------------------ mapping */

type RewardRow = { kind: "service"; service_id: string; name: string; price_kobo: number } | { kind: "amount"; kobo: number } | { kind: "percent"; percent: number } | { kind: "own"; text: string } | null;
export type { RewardRow };
export const toReward = (r: RewardRow | undefined): LoyaltyReward | null =>
  !r ? null : r.kind === "service" ? { kind: "service", serviceId: r.service_id, name: r.name, priceKobo: r.price_kobo } : r.kind === "amount" ? { kind: "amount", kobo: r.kobo } : r.kind === "own" ? { kind: "own", text: r.text } : { kind: "percent", percent: r.percent };
const fromReward = (r: LoyaltyReward | null): RewardRow =>
  !r ? null : r.kind === "service" ? { kind: "service", service_id: r.serviceId, name: r.name, price_kobo: r.priceKobo } : r.kind === "amount" ? { kind: "amount", kobo: r.kobo } : r.kind === "own" ? { kind: "own", text: r.text } : { kind: "percent", percent: r.percent };

async function realBusinessId(user: Owner): Promise<string | null> {
  if (user.role !== "owner" || !isDbId(user.id)) return null;
  const b = await getBusiness(user);
  return b && isDbId(b.id) ? b.id : null;
}

/* ------------------------------------------------------------------ reads */

export async function getLoyalty(user: Owner): Promise<LoyaltyData> {
  const empty: LoyaltyData = { program: null, uses: [], referrals: [], tokens: {}, sent: {}, friend: null, birthday: null };
  if (user.role !== "owner") return empty;
  if (!isDbId(user.id)) {
    const s = demoOf(user.id);
    const friend = s.friend ?? null;
    return { friend, birthday: s.birthday ?? null, program: s.program ? { ...s.program, friend: friend?.on && friend.welcome ? friend.thanks : null } : null, uses: s.uses, referrals: s.referrals, tokens: Object.fromEntries(Object.entries(s.cards).map(([p, c]) => [p, c.token])), sent: Object.fromEntries(Object.entries(s.cards).flatMap(([p, c]) => (c.sentAt ? [[p, c.sentAt]] : []))) };
  }
  const biz = await realBusinessId(user);
  if (!biz) return empty;
  const sb = await createClient();
  const [{ data, error }, sentRes, friendRes, birthdayRes] = await Promise.all([
    sb.rpc("get_loyalty", { p_business: biz }),
    sb.rpc("loyalty_cards_sent", { p_business: biz }),
    sb.rpc("get_friend_program", { p_business: biz }),
    sb.rpc("get_birthday_program", { p_business: biz }),
  ]);
  if (error || !data) return empty;
  const d = data as {
    program: { on: boolean; size: number; half: RewardRow; full: RewardRow; friend: RewardRow; min_kobo: number; count_past: boolean; started_at: string; count_from: string } | null;
    uses: { phone: string; slot: LoyaltySlot; card: number | null; referral_id: string | null; label: string; value_kobo: number; at: string }[];
    referrals: { id: string; referrer: string; friend: string; friend_name: string; at: string }[];
    tokens: Record<string, string>;
  };
  const p = d.program;
  const f = friendRes.data as { on: boolean; welcome: RewardRow; thanks: RewardRow; started_at: string } | null;
  const friend: FriendProgram | null = f && toReward(f.thanks) ? { on: f.on, welcome: toReward(f.welcome), thanks: toReward(f.thanks)!, startedAt: f.started_at } : null;
  const g = birthdayRes.data as { on: boolean; started_at: string } | null;
  const gift = toGift(g);
  return {
    friend,
    birthday: g && gift ? { ...gift, on: g.on, startedAt: g.started_at } : null,
    // The loyalty card's friend line is Bring a friend's thank-you now (its own program, 13 Dec 2026).
    program: p ? { on: p.on, size: p.size, half: toReward(p.half), full: toReward(p.full)!, friend: friend?.on && friend.welcome ? friend.thanks : null, minKobo: p.min_kobo, countPast: p.count_past, startedAt: p.started_at, countFrom: p.count_from } : null,
    uses: d.uses.map((u) => ({ phone: u.phone, slot: u.slot, card: u.card ?? undefined, referralId: u.referral_id ?? undefined, label: u.label, valueKobo: u.value_kobo, at: u.at })),
    referrals: d.referrals.map((r) => ({ id: r.id, referrer: r.referrer, friend: r.friend, friendName: r.friend_name, at: r.at })),
    tokens: d.tokens ?? {},
    sent: (sentRes.data as Record<string, string> | null) ?? {},
  };
}

/** Loyalty works for this business now: on, and with Plus (the demo always has it). Visits after Plus ended don't count. */
export function loyaltyLive(b: Pick<Business, "id" | "plusUntil">, program: LoyaltyProgram | null): { live: boolean; stopAt?: string } {
  if (!program) return { live: false };
  const plus = !isDbId(b.id) || hasPlus(b);
  return { live: program.on && plus, stopAt: plus ? undefined : b.plusUntil };
}

export interface LoyaltyRow {
  client: Client;
  state: LoyaltyState;
}

/** Every customer with a number and their card. */
export function loyaltyRows(clients: Client[], data: LoyaltyData, b: Pick<Business, "id" | "plusUntil">, now: Date): LoyaltyRow[] {
  const program = data.program;
  if (!program) return [];
  const { stopAt } = loyaltyLive(b, program);
  const byPhone = new Map(clients.filter((c) => c.phone).map((c) => [c.phone!, c]));
  const friendVisits: Record<string, string | undefined> = {};
  for (const r of data.referrals) {
    const f = byPhone.get(r.friend);
    if (!f) continue;
    friendVisits[r.friend] = countedVisits(f.history, { minKobo: 0, countFrom: r.at }, { now, stopAt })[0]?.at;
  }
  return [...byPhone.values()].map((client) => ({ client, state: loyaltyFor({ client, program, uses: data.uses, referrals: data.referrals, friendVisits, now, stopAt }) }));
}

/**
 * Every reward waiting, by number: the loyalty card's (while it exists) and Bring a friend's (the
 * thank-you for a friend they brought, and a brought friend's own welcome). Take payment offers these.
 */
export function waitingRewards(clients: Client[], data: LoyaltyData, b: Pick<Business, "id" | "plusUntil">, now: Date): Record<string, ReadyReward[]> {
  const out: Record<string, ReadyReward[]> = {};
  const add = (phone: string, r: ReadyReward[]) => {
    if (r.length) (out[phone] ??= []).push(...r);
  };
  const plus = !isDbId(b.id) || hasPlus(b);
  const f = data.friend;
  const stopAt = plus ? undefined : b.plusUntil;
  if (data.program) {
    for (const row of loyaltyRows(clients, data, b, now)) add(row.client.phone!, row.state.ready);
  } else if (f && (f.on || data.referrals.length)) {
    // No loyalty card: the friend thank-yous on their own.
    const byPhone = new Map(clients.filter((c) => c.phone).map((c) => [c.phone!, c]));
    const friendVisits: Record<string, string | undefined> = {};
    for (const r of data.referrals) {
      const c = byPhone.get(r.friend);
      if (c) friendVisits[r.friend] = countedVisits(c.history, { minKobo: 0, countFrom: r.at }, { now, stopAt })[0]?.at;
    }
    for (const phone of new Set(data.referrals.map((r) => r.referrer)))
      add(phone, friendThanksFor({ phone, thanks: f.on ? f.thanks : null, uses: data.uses, referrals: data.referrals, friendVisits, now, stopAt }).ready);
  }
  // A brought friend's welcome: while Bring a friend is live (once used or 90 days on, gone).
  if (f && friendLive(f, plus)) for (const r of data.referrals) add(r.friend, welcomeFor({ phone: r.friend, welcome: f.welcome, uses: data.uses, referrals: data.referrals, now }));
  // Around their birthday: this year's reward, until it's used.
  const today = watParts(now).day;
  for (const c of clients) {
    const r = c.phone && c.note.birthday ? birthdayRewardOn(c.note, data.birthday, today, data.uses.filter((u) => u.phone === c.phone)) : null;
    if (r) add(c.phone!, [readyBirthday(r)]);
  }
  return out;
}

/** The board for the owner: program, every card, tokens. Saves the cards (so card pages are up to date). */
export async function loyaltyBoard(user: Owner, b: Business, now = new Date()): Promise<{ data: LoyaltyData; rows: LoyaltyRow[]; clients: Client[] }> {
  const [data, clients] = await Promise.all([getLoyalty(user), getClients(user)]);
  const rows = loyaltyRows(clients, data, b, now);
  if (data.program && rows.length) data.tokens = await saveCards(user, rows);
  return { data, rows, clients };
}

/** One customer's card (Take payment, the customer's page). */
export async function loyaltyForPhone(user: Owner, b: Business, phone: string, now = new Date()): Promise<{ data: LoyaltyData; row: LoyaltyRow | null; clients: Client[] }> {
  const [data, clients] = await Promise.all([getLoyalty(user), getClients(user)]);
  const rows = loyaltyRows(clients, data, b, now);
  return { data, row: rows.find((r) => r.client.phone === phone) ?? null, clients };
}

/* ------------------------------------------------------------------ writes */

export type SaveProgramResult = "saved" | "plus" | "bad_size" | "bad_min" | "bad_reward" | "error";

export async function saveProgram(user: Owner, b: Business, input: { size: number; half: LoyaltyReward | null; full: LoyaltyReward; friend: LoyaltyReward | null; minKobo: number; countPast: boolean }): Promise<SaveProgramResult> {
  if (user.role !== "owner") return "error";
  if (!isDbId(user.id)) {
    if (![4, 5, 6, 8, 10].includes(input.size)) return "bad_size";
    // The demo checks a service is one of theirs and takes its price from the list, like the database.
    const fix = (r: LoyaltyReward | null): LoyaltyReward | null | "bad" => {
      if (!r) return null;
      if (r.kind === "service") {
        const s = b.services.find((x) => x.id === r.serviceId && x.priceKind !== "ask" && x.price !== null);
        return s ? { kind: "service", serviceId: s.id!, name: s.name, priceKobo: Math.round((s.price ?? 0) * 100) } : "bad";
      }
      if (r.kind === "amount") return r.kobo >= 10_000 && r.kobo <= 100_000_000 ? r : "bad";
      if (r.kind === "own") {
        const text = r.text.trim().replace(/\s+/g, " ").slice(0, 40);
        return text.length >= 3 ? { kind: "own", text } : "bad";
      }
      return r.percent >= 5 && r.percent <= 100 ? r : "bad";
    };
    const [half, full, friend] = [fix(input.half), fix(input.full), fix(input.friend)];
    if (half === "bad" || full === "bad" || friend === "bad" || !full) return "bad_reward";
    const s = demoOf(user.id);
    const startedAt = s.program?.startedAt ?? new Date().toISOString();
    const countFrom = input.countPast ? new Date(new Date(startedAt).getTime() - 365 * 86_400_000).toISOString() : startedAt;
    s.program = { on: true, size: input.size, half, full, friend, minKobo: Math.max(0, Math.round(input.minKobo)), countPast: input.countPast, startedAt, countFrom };
    return "saved";
  }
  const biz = await realBusinessId(user);
  if (!biz) return "error";
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_loyalty_program", {
    p_business: biz,
    p_size: input.size,
    p_half: fromReward(input.half),
    p_full: fromReward(input.full),
    p_friend: fromReward(input.friend),
    p_min_kobo: Math.max(0, Math.round(input.minKobo)),
    p_count_past: input.countPast,
  });
  if (error || !data) return "error";
  return ((data as { kind: string }).kind as SaveProgramResult) ?? "error";
}

export async function setLoyaltyOn(user: Owner, on: boolean): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(user.id)) {
    const s = demoOf(user.id);
    if (!s.program) return false;
    s.program.on = on;
    return true;
  }
  const biz = await realBusinessId(user);
  if (!biz) return false;
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_loyalty_on", { p_business: biz, p_on: on });
  return !error && data === true;
}

/** Save the cards behind their tokens; returns every token by number. */
export async function saveCards(user: Owner, rows: LoyaltyRow[]): Promise<Record<string, string>> {
  const cards = rows.filter((r) => r.state.total > 0 || r.state.invited.length || r.state.ready.length).map((r) => ({ phone: r.client.phone!, state: cardState(r.client.name, r.state, r.client.history.at(-1)?.at) }));
  if (!isDbId(user.id)) {
    const s = demoOf(user.id);
    for (const c of cards) {
      const token = s.cards[c.phone]?.token ?? newToken();
      s.cards[c.phone] = { token, state: c.state };
      demoTokens.set(token, { ownerId: user.id, phone: c.phone });
    }
    return Object.fromEntries(Object.entries(s.cards).map(([p, c]) => [p, c.token]));
  }
  const biz = await realBusinessId(user);
  if (!biz) return {};
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_loyalty_cards", { p_business: biz, p_cards: cards.slice(0, 5000) });
  return error || !data ? {} : (data as Record<string, string>);
}

/** A card for one number even before its first visit (the owner's "Send their card"). */
export async function tokenFor(user: Owner, row: LoyaltyRow): Promise<string | null> {
  const phone = row.client.phone;
  if (!phone || user.role !== "owner") return null;
  const state = cardState(row.client.name, row.state, row.client.history.at(-1)?.at);
  if (!isDbId(user.id)) {
    const s = demoOf(user.id);
    const token = s.cards[phone]?.token ?? newToken();
    s.cards[phone] = { token, state, sentAt: s.cards[phone]?.sentAt };
    demoTokens.set(token, { ownerId: user.id, phone });
    return token;
  }
  const biz = await realBusinessId(user);
  if (!biz) return null;
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_loyalty_cards", { p_business: biz, p_cards: [{ phone, state }] });
  return error ? null : ((data as Record<string, string> | null)?.[phone] ?? null);
}

export async function recordUse(user: Owner, use: { phone: string; slot: LoyaltySlot; card?: number; referralId?: string; label: string; valueKobo: number; bookingId?: string }): Promise<"saved" | "used" | "error"> {
  if (user.role !== "owner") return "error";
  if (!isDbId(user.id)) {
    const s = demoOf(user.id);
    const byRef = use.slot === "friend" || use.slot === "welcome";
    const dup = s.uses.some((u) => u.phone === use.phone && u.slot === use.slot && (byRef ? u.referralId === use.referralId : u.card === use.card));
    if (dup) return "used";
    s.uses.push({ phone: use.phone, slot: use.slot, card: byRef ? undefined : use.card, referralId: byRef ? use.referralId : undefined, label: use.label, valueKobo: use.valueKobo, at: new Date().toISOString() });
    return "saved";
  }
  const biz = await realBusinessId(user);
  if (!biz) return "error";
  const sb = await createClient();
  const { data, error } = await sb.rpc("use_loyalty_reward", {
    p_business: biz,
    p_phone: use.phone,
    p_slot: use.slot,
    p_card: use.card ?? null,
    p_referral: use.referralId ?? null,
    p_label: use.label,
    p_value_kobo: use.valueKobo,
    p_booking: use.bookingId && isDbId(use.bookingId) ? use.bookingId : null,
    p_sale: null,
  });
  if (error || !data) return "error";
  const kind = (data as { kind: string }).kind;
  return kind === "saved" ? "saved" : kind === "used" ? "used" : "error";
}

/* ------------------------------------------------------------------ the public side */

export interface CardPage {
  business: { name: string; slug: string; brandColor: string; onBrandColor: string; logoUrl?: string };
  program: { on: boolean; size: number; half: LoyaltyReward | null; full: LoyaltyReward; friend: LoyaltyReward | null; welcome?: LoyaltyReward | null; minKobo: number };
  state: CardState;
}

export async function getCardPage(token: string): Promise<CardPage | null> {
  if (!/^[\w-]{8,40}$/.test(token)) return null;
  const local = demoTokens.get(token);
  if (local) {
    const b = await getBusiness({ id: local.ownerId, role: "owner" });
    const s = demo.get(local.ownerId);
    const card = s?.cards[local.phone];
    if (!b || !s?.program || !card) return null;
    const p = s.program;
    return { business: { name: b.name, slug: b.slug, brandColor: b.brandColor, onBrandColor: b.onBrandColor, logoUrl: b.logoUrl }, program: { on: p.on, size: p.size, half: p.half, full: p.full, friend: s.friend?.on && s.friend.welcome ? s.friend.thanks : null, welcome: s.friend?.on ? (s.friend.welcome ?? null) : null, minKobo: p.minKobo }, state: card.state };
  }
  try {
    const { data, error } = await adminClient().rpc("loyalty_card_page", { p_token: token });
    if (error || !data) return null;
    const d = data as { business: { name: string; slug: string; brand_color: string; on_brand_color: string; logo_path: string | null }; program: { on: boolean; size: number; half: RewardRow; full: RewardRow; friend: RewardRow; welcome?: RewardRow; min_kobo: number }; state: CardState };
    return {
      business: { name: d.business.name, slug: d.business.slug, brandColor: d.business.brand_color, onBrandColor: d.business.on_brand_color, logoUrl: fromStored(d.business.logo_path) },
      program: { on: d.program.on, size: d.program.size, half: toReward(d.program.half), full: toReward(d.program.full)!, friend: toReward(d.program.friend), welcome: toReward(d.program.welcome ?? null), minKobo: d.program.min_kobo },
      state: d.state,
    };
  } catch {
    return null;
  }
}

/**
 * A friend booked through someone's card link (?ref=<token>): real bookings by id (the database checks
 * they're new to the business); demo ones by their number against the demo client book. Never throws.
 */
export async function recordReferral(token: string, booking: { id?: string; phone?: string; name?: string }): Promise<void> {
  if (!/^[\w-]{8,40}$/.test(token)) return;
  const local = demoTokens.get(token);
  if (local) {
    const phone = phoneKey(booking.phone);
    if (!phone || phone === local.phone) return;
    const s = demoOf(local.ownerId);
    if (s.referrals.some((r) => r.friend === phone)) return;
    // New to the business: no visit, booking (other than the one just made) or Tikka before.
    const known = (await getClients({ id: local.ownerId, role: "owner" })).find((c) => c.phone === phone);
    if (known && (known.history.length > 1 || known.history.some((h) => h.kind !== "booking" || h.status !== "booked"))) return;
    s.referrals.push({ id: newToken(), referrer: local.phone, friend: phone, friendName: (booking.name ?? "A friend").trim().split(/\s+/)[0].slice(0, 30) || "A friend", at: new Date().toISOString() });
    return;
  }
  if (!booking.id || !isDbId(booking.id)) return;
  try {
    await adminClient().rpc("record_loyalty_referral", { p_token: token, p_booking: booking.id });
  } catch {
    // never blocks a booking
  }
}

/* ------------------------------------------------------------------ Take payment */

export interface RewardPick {
  slot: LoyaltySlot;
  card?: number;
  referralId?: string;
}

/**
 * Rewards ticked at Take payment: only ones waiting for this number, each once. Records them and
 * returns what comes off the bill (in order, each on what's left) and their labels.
 */
export async function applyRewards(user: Owner, b: Business, phone: string | undefined, picks: RewardPick[] | undefined, billKobo: number, bookingId?: string): Promise<{ offKobo: number; labels: string[] }> {
  const none = { offKobo: 0, labels: [] };
  const key = phoneKey(phone);
  if (!key || !Array.isArray(picks) || !picks.length || user.role !== "owner") return none;
  const [data, clients] = await Promise.all([getLoyalty(user), getClients(user)]);
  const ready = waitingRewards(clients, data, b, new Date())[key] ?? [];
  if (!ready.length) return none;
  let left = Math.max(0, Math.round(billKobo));
  let off = 0;
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const p of picks.slice(0, 5)) {
    const r = ready.find((x) => x.slot === p.slot && (p.slot === "friend" || p.slot === "welcome" ? x.referralId === p.referralId : x.card === p.card));
    const id = `${p.slot}:${p.card ?? p.referralId}`;
    if (!r || seen.has(id)) continue;
    seen.add(id);
    const value = rewardValue(r.reward, left);
    const saved = await recordUse(user, { phone: key, slot: r.slot, card: r.card, referralId: r.referralId, label: r.label, valueKobo: value, bookingId });
    if (saved !== "saved") continue;
    off += value;
    left -= value;
    labels.push(r.label);
  }
  return { offKobo: off, labels };
}

/** After a payment: the card's line for the owner's confirmation, and the card saved for its page. */
export async function afterVisit(user: Owner, b: Business, phone: string | undefined): Promise<string | undefined> {
  const key = phoneKey(phone);
  if (!key || user.role !== "owner") return undefined;
  const { data, row } = await loyaltyForPhone(user, b, key).catch(() => ({ data: null, row: null }));
  if (!data?.program || !row || !loyaltyLive(b, data.program).live) return undefined;
  await saveCards(user, [row]).catch(() => undefined);
  // Still owing from today: no stamp yet, and say when it comes.
  const today = watParts(new Date()).day;
  const owed = row.client.history.filter((h) => watParts(h.at).day === today && (h.status === "came" || h.status === "paid")).reduce((n, h) => n + Math.max(0, h.owedKobo), 0);
  if (owed > 0) return `Loyalty card: the visit counts when the ₦${Math.round(owed / 100).toLocaleString("en-NG")} is paid.`;
  return stampLine(row.state, data.program);
}

/* ------------------------------------------------------------------ who sent them */

/**
 * "Who sent them?": the thank-you a customer gets for a friend, when loyalty is live with one
 * ("a free photoshoot", "₦2,000 off any service"); null hides the question.
 */
export async function friendThanks(user: Owner, b: Pick<Business, "id" | "plusUntil">): Promise<string | null> {
  if (user.role !== "owner") return null;
  const data = await getLoyalty(user).catch(() => null);
  const f = data?.friend ?? null;
  if (!f || !friendLive(f, !isDbId(b.id) || hasPlus(b))) return null;
  return rewardLabel(f.thanks).replace(/^Free /, "a free ");
}

/**
 * The owner says which customer sent a new one (Add booking, They're here now). Same rules as the
 * Bring a friend link: the friend is new here, the sender is a customer, once per friend. Never throws.
 */
export async function ownerReferral(user: Owner, friend: { phone: string; name: string }, referrerPhone: string): Promise<"saved" | "no"> {
  const f = phoneKey(friend.phone);
  const by = phoneKey(referrerPhone);
  if (user.role !== "owner" || !f || !by || f === by) return "no";
  try {
    if (!isDbId(user.id)) {
      const s = demoOf(user.id);
      if (s.referrals.some((r) => r.friend === f)) return "no";
      const clients = await getClients(user);
      if (!clients.some((c) => c.phone === by)) return "no";
      const known = clients.find((c) => c.phone === f);
      // New here: nothing before the last 2 hours (the visit being saved now doesn't count).
      const cutoff = Date.now() - 2 * 3_600_000;
      if (known?.history.some((h) => new Date(h.at).getTime() < cutoff)) return "no";
      s.referrals.push({ id: newToken(), referrer: by, friend: f, friendName: friend.name.trim().split(/\s+/)[0].slice(0, 30) || "A friend", at: new Date().toISOString() });
      return "saved";
    }
    const biz = await realBusinessId(user);
    if (!biz) return "no";
    const sb = await createClient();
    const { data, error } = await sb.rpc("owner_record_referral", { p_business: biz, p_friend_phone: f, p_friend_name: friend.name, p_referrer_phone: by });
    return !error && (data as { kind?: string } | null)?.kind === "saved" ? "saved" : "no";
  } catch {
    return "no";
  }
}

/** The owner tapped Send on this customer's card: remembered so the list shows who's had theirs. */
export async function markCardSent(user: Owner, phone: string): Promise<string | null> {
  if (user.role !== "owner") return null;
  const at = new Date().toISOString();
  if (!isDbId(user.id)) {
    const c = demoOf(user.id).cards[phone];
    if (!c) return null;
    c.sentAt = at;
    return at;
  }
  const biz = await realBusinessId(user);
  if (!biz) return null;
  const sb = await createClient();
  const { data, error } = await sb.rpc("mark_loyalty_card_sent", { p_business: biz, p_phone: phone });
  return !error && data ? at : null;
}

/* ------------------------------------------------------------------ Bring a friend (owner) */

export type SaveFriendResult = "saved" | "plus" | "bad_reward" | "error";

/** Set up or change Bring a friend: both rewards, and on or off (turning on needs Tikka Plus). */
export async function saveFriendProgram(user: Owner, b: Business, input: { welcome: LoyaltyReward; thanks: LoyaltyReward; on: boolean }): Promise<SaveFriendResult> {
  if (user.role !== "owner") return "error";
  if (!isDbId(user.id)) {
    const fix = (r: LoyaltyReward): LoyaltyReward | null => {
      if (r.kind === "service") {
        const sv = b.services.find((x) => x.id === r.serviceId && x.priceKind !== "ask" && x.price !== null);
        return sv ? { kind: "service", serviceId: sv.id!, name: sv.name, priceKobo: Math.round((sv.price ?? 0) * 100) } : null;
      }
      if (r.kind === "amount") return r.kobo >= 10_000 && r.kobo <= 100_000_000 ? r : null;
      if (r.kind === "own") {
        const text = r.text.trim().replace(/\s+/g, " ").slice(0, 40);
        return text.length >= 3 ? { kind: "own", text } : null;
      }
      return r.percent >= 5 && r.percent <= 100 ? r : null;
    };
    const welcome = fix(input.welcome);
    const thanks = fix(input.thanks);
    if (!welcome || !thanks) return "bad_reward";
    const s = demoOf(user.id);
    s.friend = { on: input.on, welcome, thanks, startedAt: s.friend?.startedAt ?? new Date().toISOString() };
    return "saved";
  }
  const biz = await realBusinessId(user);
  if (!biz) return "error";
  const sb = await createClient();
  const { data, error } = await sb.rpc("save_friend_program", { p_business: biz, p_welcome: fromReward(input.welcome), p_thanks: fromReward(input.thanks), p_on: input.on });
  if (error || !data) return "error";
  return ((data as { kind: string }).kind as SaveFriendResult) ?? "error";
}

export async function setFriendOn(user: Owner, on: boolean): Promise<boolean> {
  if (user.role !== "owner") return false;
  if (!isDbId(user.id)) {
    const s = demoOf(user.id);
    if (!s.friend || (on && !s.friend.welcome)) return false;
    s.friend.on = on;
    return true;
  }
  const biz = await realBusinessId(user);
  if (!biz) return false;
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_friend_on", { p_business: biz, p_on: on });
  return !error && data === true;
}

/** A customer's own link token (made the first time; only for someone who came in). */
export async function friendTokenFor(user: Owner, client: Pick<Client, "phone" | "visits">): Promise<string | null> {
  if (user.role !== "owner" || !client.phone) return null;
  if (!isDbId(user.id)) {
    if (client.visits < 1) return null;
    const s = demoOf(user.id);
    s.friendLinks ??= {};
    const token = (s.friendLinks[client.phone] ??= newToken().slice(0, 12));
    demoTokens.set(token, { ownerId: user.id, phone: client.phone });
    return token;
  }
  const biz = await realBusinessId(user);
  if (!biz) return null;
  const sb = await createClient();
  const { data, error } = await sb.rpc("friend_link", { p_business: biz, p_phone: client.phone });
  return error || typeof data !== "string" ? null : data;
}

/** Every link made, by number. */
export async function friendLinks(user: Owner): Promise<Record<string, string>> {
  if (user.role !== "owner") return {};
  if (!isDbId(user.id)) return { ...(demoOf(user.id).friendLinks ?? {}) };
  const biz = await realBusinessId(user);
  if (!biz) return {};
  const sb = await createClient();
  const { data, error } = await sb.rpc("friend_links_of", { p_business: biz });
  return error || !data ? {} : (data as Record<string, string>);
}

/* ------------------------------------------------------------------ Bring a friend (the friend) */

export interface FriendInvite {
  slug: string;
  /** The customer who sent them: first name only. */
  from: string;
  welcome: LoyaltyReward;
}

/** What a friend opening a link sees (null when the link isn't live). Never a number. */
export async function getFriendInvite(token: string): Promise<FriendInvite | null> {
  if (!/^[\w-]{8,40}$/.test(token)) return null;
  const local = demoTokens.get(token);
  if (local) {
    const s = demo.get(local.ownerId);
    const b = await getBusiness({ id: local.ownerId, role: "owner" });
    if (!b || !s?.friend?.on || !s.friend.welcome) return null;
    const c = (await getClients({ id: local.ownerId, role: "owner" })).find((x) => x.phone === local.phone);
    return { slug: b.slug, from: c?.name.trim().split(/\s+/)[0] || "A friend", welcome: s.friend.welcome };
  }
  try {
    const { data, error } = await adminClient().rpc("friend_invite", { p_token: token });
    if (error || !data) return null;
    const d = data as { slug: string; from: string; welcome: RewardRow };
    const welcome = toReward(d.welcome);
    return welcome ? { slug: d.slug, from: d.from, welcome } : null;
  } catch {
    return null;
  }
}
