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
import { cardState, countedVisits, loyaltyFor, rewardLabel, rewardValue, stampLine, type CardState, type LoyaltyProgram, type LoyaltyReferral, type LoyaltyReward, type LoyaltySlot, type LoyaltyState, type LoyaltyUse } from "./loyalty";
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
}

/* ------------------------------------------------------------------ demo store */

interface DemoStore {
  program: LoyaltyProgram | null;
  uses: LoyaltyUse[];
  referrals: LoyaltyReferral[];
  cards: Record<string, { token: string; state: CardState; sentAt?: string }>;
}
const demo: Map<string, DemoStore> = ((globalThis as { __tikkaLoyalty?: Map<string, DemoStore> }).__tikkaLoyalty ??= new Map());
const demoTokens: Map<string, { ownerId: string; phone: string }> = ((globalThis as { __tikkaLoyaltyTokens?: Map<string, { ownerId: string; phone: string }> }).__tikkaLoyaltyTokens ??= new Map());
const demoOf = (ownerId: string) => {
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
  const empty: LoyaltyData = { program: null, uses: [], referrals: [], tokens: {}, sent: {} };
  if (user.role !== "owner") return empty;
  if (!isDbId(user.id)) {
    const s = demoOf(user.id);
    return { program: s.program, uses: s.uses, referrals: s.referrals, tokens: Object.fromEntries(Object.entries(s.cards).map(([p, c]) => [p, c.token])), sent: Object.fromEntries(Object.entries(s.cards).flatMap(([p, c]) => (c.sentAt ? [[p, c.sentAt]] : []))) };
  }
  const biz = await realBusinessId(user);
  if (!biz) return empty;
  const sb = await createClient();
  const [{ data, error }, sentRes] = await Promise.all([sb.rpc("get_loyalty", { p_business: biz }), sb.rpc("loyalty_cards_sent", { p_business: biz })]);
  if (error || !data) return empty;
  const d = data as {
    program: { on: boolean; size: number; half: RewardRow; full: RewardRow; friend: RewardRow; min_kobo: number; count_past: boolean; started_at: string; count_from: string } | null;
    uses: { phone: string; slot: LoyaltySlot; card: number | null; referral_id: string | null; label: string; value_kobo: number; at: string }[];
    referrals: { id: string; referrer: string; friend: string; friend_name: string; at: string }[];
    tokens: Record<string, string>;
  };
  const p = d.program;
  return {
    program: p ? { on: p.on, size: p.size, half: toReward(p.half), full: toReward(p.full)!, friend: toReward(p.friend), minKobo: p.min_kobo, countPast: p.count_past, startedAt: p.started_at, countFrom: p.count_from } : null,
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
    friendVisits[r.friend] = countedVisits(f.history, { ...program, countFrom: r.at }, { now, stopAt })[0]?.at;
  }
  return [...byPhone.values()].map((client) => ({ client, state: loyaltyFor({ client, program, uses: data.uses, referrals: data.referrals, friendVisits, now, stopAt }) }));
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
    const dup = s.uses.some((u) => u.phone === use.phone && u.slot === use.slot && (use.slot === "friend" ? u.referralId === use.referralId : u.card === use.card));
    if (dup) return "used";
    s.uses.push({ phone: use.phone, slot: use.slot, card: use.slot === "friend" ? undefined : use.card, referralId: use.slot === "friend" ? use.referralId : undefined, label: use.label, valueKobo: use.valueKobo, at: new Date().toISOString() });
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
  program: { on: boolean; size: number; half: LoyaltyReward | null; full: LoyaltyReward; friend: LoyaltyReward | null; minKobo: number };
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
    return { business: { name: b.name, slug: b.slug, brandColor: b.brandColor, onBrandColor: b.onBrandColor, logoUrl: b.logoUrl }, program: { on: p.on, size: p.size, half: p.half, full: p.full, friend: p.friend, minKobo: p.minKobo }, state: card.state };
  }
  try {
    const { data, error } = await adminClient().rpc("loyalty_card_page", { p_token: token });
    if (error || !data) return null;
    const d = data as { business: { name: string; slug: string; brand_color: string; on_brand_color: string; logo_path: string | null }; program: { on: boolean; size: number; half: RewardRow; full: RewardRow; friend: RewardRow; min_kobo: number }; state: CardState };
    return {
      business: { name: d.business.name, slug: d.business.slug, brandColor: d.business.brand_color, onBrandColor: d.business.on_brand_color, logoUrl: fromStored(d.business.logo_path) },
      program: { on: d.program.on, size: d.program.size, half: toReward(d.program.half), full: toReward(d.program.full)!, friend: toReward(d.program.friend), minKobo: d.program.min_kobo },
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
  const { data, row } = await loyaltyForPhone(user, b, key);
  if (!data.program || !row) return none;
  let left = Math.max(0, Math.round(billKobo));
  let off = 0;
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const p of picks.slice(0, 5)) {
    const r = row.state.ready.find((x) => x.slot === p.slot && (p.slot === "friend" ? x.referralId === p.referralId : x.card === p.card));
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
  const p = data?.program;
  if (!p?.friend || !loyaltyLive(b, p).live) return null;
  return rewardLabel(p.friend).replace(/^Free /, "a free ");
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
