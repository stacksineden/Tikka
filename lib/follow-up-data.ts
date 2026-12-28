import "server-only";

// Follow up's data (lib/follow-up.ts has the rules). Owners only (rule 4). Real businesses read
// follow_up_data() (marks, next-visit Tikkas still to use, the comeback offer, each service's gap);
// the demo keeps its marks, offer and gaps in memory and has no next-visit Tikkas.

import { dbBookingStarts } from "./booking-starts-db";
import { getClients } from "./clients-data";
import { REMIND_DAYS } from "./birthdays";
import { watParts } from "./bookings";
import { getLooks } from "./client-files-data";
import { daysToBirthday, type Client } from "./clients";
import { getBusiness, getDrops, isDbId } from "./data";
import { cameBack, currentDropId, followUps, type FollowUp, type FollowUpMark, type NextVisitTikka } from "./follow-up";
import { getLoyalty, loyaltyLive, waitingRewards } from "./loyalty-data";
import { AFTERCARE_MAX, readyTips } from "./aftercare";
import { plusUnlocked } from "./plus";
import { dbReviewedVisits } from "./reviews-db";
import { createClient } from "./supabase/server";
import { siteUrl } from "./supabase/env";
import type { Business, SessionUser } from "./types";

type Owner = Pick<SessionUser, "id" | "role" | "businessOwnerId">;

interface Extra {
  marks: FollowUpMark[];
  nextVisits: NextVisitTikka[];
  backOffer: string | null;
  /** Days by service name (lowercase): kept by name so page saves don't wipe them (20261231720000_rebook_by_name.sql). */
  rebook: Record<string, number>;
  /** The owner's own aftercare tips by service name (lowercase); "" is off for that service. */
  aftercare: Record<string, string>;
}

type DemoStore = Extra;
const demo: Map<string, DemoStore> = ((globalThis as { __tikkaFollowUp?: Map<string, DemoStore> }).__tikkaFollowUp ??= new Map());
const demoOf = (id: string) => {
  let s = demo.get(id);
  if (!s) demo.set(id, (s = { marks: [], nextVisits: [], backOffer: null, rebook: {}, aftercare: {} }));
  s.aftercare ??= {};
  return s;
};

async function extra(user: Owner, b: Business): Promise<Extra> {
  if (!isDbId(b.id)) return demoOf(user.id);
  const sb = await createClient();
  const { data, error } = await sb.rpc("follow_up_data", { p_business: b.id });
  if (error || !data) return { marks: [], nextVisits: [], backOffer: null, rebook: {}, aftercare: {} };
  const d = data as {
    marks: { phone: string; kind: string; ref: string; skipped: boolean; at: string }[];
    next_visits: { claim_id: string; phone: string; first_name: string; title: string; issued_at: string; expires_at: string; token: string; booked: boolean }[];
    back_offer: string | null;
    rebook: Record<string, number>;
    aftercare?: Record<string, string>;
  };
  return {
    marks: d.marks,
    nextVisits: d.next_visits.map((n) => ({ claimId: n.claim_id, phone: n.phone, name: n.first_name, title: n.title, issuedAt: n.issued_at, expiresAt: n.expires_at, token: n.token, booked: n.booked })),
    backOffer: d.back_offer,
    rebook: d.rebook ?? {},
    aftercare: d.aftercare ?? {},
  };
}

/** The messages sent from Follow up and Things to do (owner only: they hold numbers). */
export async function getFollowUpMarks(user: Owner, b: Business): Promise<FollowUpMark[]> {
  return user.role === "owner" ? (await extra(user, b)).marks : [];
}

export interface FollowUpPage {
  items: FollowUp[];
  cameBack: { sent: number; came: number };
  backOffer: string | null;
  /** Each service and its gap (null: Tikka's guess). */
  services: { id: string; name: string; days: number | null }[];
  /** The loyalty card is live: "card" rows send it. */
  loyaltyOn: boolean;
  /** Aftercare tips per service (Tikka Plus): the owner's own (null: ready-made) and Tikka's ready-made. */
  aftercare: { name: string; own: string | null; ready: string[] }[];
}

export async function getFollowUp(user: Owner, b: Business, now = new Date(), clientsIn?: Client[]): Promise<FollowUpPage> {
  const empty: FollowUpPage = { items: [], cameBack: { sent: 0, came: 0 }, backOffer: null, services: [], loyaltyOn: false, aftercare: [] };
  if (user.role !== "owner") return empty;
  const [clients, x, loyalty, drops, starts, reviewed] = await Promise.all([
    clientsIn ? Promise.resolve(clientsIn) : getClients(user),
    extra(user, b),
    getLoyalty(user).catch(() => null),
    getDrops(user, now).catch(() => []),
    isDbId(b.id) ? dbBookingStarts(b.id).catch(() => []) : Promise.resolve([]),
    isDbId(b.id) ? dbReviewedVisits(b.id).catch(() => undefined) : Promise.resolve(undefined),
  ]);
  const live = !!loyalty?.program && loyaltyLive(b, loyalty.program).live;
  let loyaltyIn: Parameters<typeof followUps>[0]["loyalty"] = null;
  if (loyalty && (live || loyalty.friend)) {
    // Thank-yous for friends (Bring a friend), with or without the loyalty card.
    const friends: Record<string, { label: string; until: string; friend?: string; ref: string }[]> = {};
    for (const [phone, ready] of Object.entries(waitingRewards(clients, loyalty, b, now)))
      for (const r of ready)
        if (r.slot === "friend") (friends[phone] ??= []).push({ label: r.label, until: r.until, friend: r.friendName?.split(/\s+/)[0], ref: r.referralId ?? r.until.slice(0, 10) });
    loyaltyIn = { friends, sent: live ? loyalty.sent : undefined };
  }
  const plus = plusUnlocked(b);
  // Photos only for those whose birthday reminder could be due.
  const today = watParts(now).day;
  const soon = plus ? clients.filter((c) => c.phone && c.note.birthday && !c.next && daysToBirthday(c.note.birthday, today) <= REMIND_DAYS).map((c) => c.phone!) : [];
  const looks = await getLooks(user, b.id, soon).catch(() => ({}));
  const services = b.services.filter((s) => s.id);
  const key = (name: string) => name.trim().toLowerCase();
  const rebook = x.rebook;
  const items = followUps({
    clients,
    marks: x.marks,
    nextVisits: x.nextVisits,
    loyalty: loyaltyIn,
    rebook,
    category: b.category,
    businessName: b.name,
    link: `${siteUrl()}/${b.slug}`,
    backOffer: x.backOffer,
    currentDrop: currentDropId(drops),
    aftercare: plus ? { own: x.aftercare } : null,
    birthdays: plus ? { program: loyalty?.birthday ?? null, uses: loyalty?.uses ?? [], looks } : null,
    starts,
    reviewed,
    now,
  });
  return {
    items,
    cameBack: cameBack(clients, x.marks, now),
    backOffer: x.backOffer,
    services: services.map((s) => ({ id: s.id!, name: s.name, days: x.rebook[key(s.name)] ?? null })),
    loyaltyOn: live,
    aftercare: [...new Map(b.services.filter((s) => s.name.trim() && !s.quote).map((s) => [s.name.trim().toLowerCase(), s.name.trim()])).values()].map((name) => ({
      name,
      own: x.aftercare[name.toLowerCase()] ?? null,
      ready: readyTips(name),
    })),
  };
}

/* ------------------------------------------------------------------ writes (owner only) */

async function realBiz(user: Owner): Promise<string | null> {
  if (user.role !== "owner") return null;
  const b = await getBusiness(user);
  return b ? b.id : null;
}

export async function markFollowUp(user: Owner, m: { phone: string; kind: string; ref: string; skipped: boolean }, undo = false): Promise<boolean> {
  const biz = await realBiz(user);
  if (!biz) return false;
  if (!isDbId(biz)) {
    const s = demoOf(user.id);
    s.marks = s.marks.filter((x) => !(x.phone === m.phone && x.kind === m.kind && x.ref === m.ref));
    if (!undo) s.marks.push({ phone: m.phone, kind: m.kind, ref: m.ref, skipped: m.skipped, at: new Date().toISOString() });
    return true;
  }
  const sb = await createClient();
  const { data, error } = undo
    ? await sb.rpc("unmark_follow_up", { p_business: biz, p_phone: m.phone, p_kind: m.kind, p_ref: m.ref })
    : await sb.rpc("mark_follow_up", { p_business: biz, p_phone: m.phone, p_kind: m.kind, p_ref: m.ref, p_skipped: m.skipped });
  return !error && data === true;
}

export async function saveBackOffer(user: Owner, offer: string): Promise<boolean> {
  const biz = await realBiz(user);
  if (!biz) return false;
  const v = offer.replace(/\s+/g, " ").trim();
  if (v && (v.length < 3 || v.length > 60)) return false;
  if (!isDbId(biz)) {
    demoOf(user.id).backOffer = v || null;
    return true;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_back_offer", { p_business: biz, p_offer: v });
  return !error && data === true;
}

export async function saveRebookDays(user: Owner, serviceId: string, days: number | null): Promise<boolean> {
  const biz = await realBiz(user);
  if (!biz) return false;
  if (days !== null && (!Number.isInteger(days) || days < 0 || days > 365)) return false;
  if (!isDbId(biz)) {
    const b = await getBusiness(user);
    const name = b?.services.find((x) => x.id === serviceId)?.name.trim().toLowerCase();
    if (!name) return false;
    const s = demoOf(user.id);
    if (days === null) delete s.rebook[name];
    else s.rebook[name] = days;
    return true;
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_rebook_days", { p_business: biz, p_service: serviceId, p_days: days });
  return !error && data === true;
}

/** The owner's own aftercare tips for a service; null goes back to the ready-made ones, "" turns them off. */
export async function saveAftercare(user: Owner, service: string, tips: string | null): Promise<"saved" | "needs_plus" | "bad"> {
  if (user.role !== "owner") return "bad";
  const b = await getBusiness(user);
  if (!b) return "bad";
  const name = service.trim();
  const t = tips === null ? null : tips.replace(/\r/g, "").trim();
  if (!b.services.some((s) => s.name.trim().toLowerCase() === name.toLowerCase()) || (t !== null && t.length > AFTERCARE_MAX)) return "bad";
  if (!isDbId(b.id)) {
    const s = demoOf(user.id);
    if (t === null) delete s.aftercare[name.toLowerCase()];
    else s.aftercare[name.toLowerCase()] = t;
    return "saved";
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_aftercare", { p_business: b.id, p_service: name, p_tips: t });
  if (error) return "bad";
  const kind = (data as { kind?: string } | null)?.kind;
  return kind === "saved" ? "saved" : kind === "needs_plus" ? "needs_plus" : "bad";
}
