"use server";

// The new setup (docs/OWNER_JOURNEYS.md journey 1). Real accounts save to Supabase through the same
// saveBusiness() as the rest of the dashboard (docs/DB_MOVE.md step 1); the demo saves to the demo
// store. A real business set up the old way (no trades) is refused, so this never replaces its
// services or page. ID, bank and deposit are the real Get paid screens for real accounts; the
// demo pretends them here.

import { cleanZones, type TravelZones } from "@/lib/travel";
import { unitRange } from "@/lib/units";
import { PAGE_LIMITS } from "@/lib/page";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { ensureStartingPin } from "@/lib/listing-db";
import { BusinessSaveError, filePhotos, getBusiness, isDbId, saveBusiness, saveCollection, takenPrefixes, takenSlugs } from "@/lib/data";
import { COLLECTION_NAME_MAX } from "@/lib/portfolio";
import { MAX_GROUPS, serviceForGroup } from "@/lib/work-groups";
import { saveBookingSettings, saveDemoDeposit } from "@/lib/bookings-data";
import { dbSaveDepositSettings, dbSetEventDeposit } from "@/lib/bookings-db";
import { checkBrandColor, parseColor, SWATCHES } from "@/lib/color";
import { STATE_NAMES } from "@/lib/nigeria";
import { isTrade, tradeCategory, type TradeId } from "@/lib/presets";
import { toStored } from "@/lib/media-path";
import { demoAllowed, getOwnerUser, setDemoSession } from "@/lib/session";
import { initialsFrom, normalizeNgPhone, prefixAlternatives, suggestPrefix } from "@/lib/setup";
import { slugAlternatives, suggestSlug } from "@/lib/slug";
import { parseSocial } from "@/lib/social";
import type { Business, OpeningHours, ServiceExtra, ServiceItem, TravelReach, WorkPlace } from "@/lib/types";
import { cookies } from "next/headers";
import { dbFinishSetup } from "@/lib/setup-state";
import { dbRecordReferral, REF_COOKIE } from "@/lib/pilot-db";

export interface StartPage {
  trades: string[];
  name: string;
  whatsapp: string;
  /** "Referral code": a code they checked (a partner's or another business's invite). */
  refCode?: string;
  /** Instagram, TikTok and Facebook: a username or a link, any of them. */
  socials: Partial<Record<"instagram" | "tiktok" | "facebook", string>>;
  /** The card's look (for drops): one of the swatches, and a logo if they have one. */
  brandColor: string;
  logoUrl?: string;
  tagline: string;
  state: string;
  city: string;
  area: string;
  workPlace: WorkPlace;
  travelFee: number;
  travelReach: TravelReach;
  travelZones?: TravelZones;
  services: ServiceItem[];
  extras: ServiceExtra[];
  hours: OpeningHours;
  capacity: number;
}

export interface StartMoney {
  /** The owner's name from the ID step, so the dashboard can greet them. */
  ownerName: string;
  /**
   * The deposit picked in setup. Real accounts save it now; it's charged from the moment Tikka approves
   * their ID and their bank account is in (private.deposit_on()), with nothing more to switch on.
   */
  deposit?: { mode: "percent"; percent: number; counts: boolean } | { mode: "fixed"; amount: number; counts: boolean } | { mode: "off"; counts: boolean };
  /** Weddings and events: what holds the date (20 to 100), only when they have a whole-day service. */
  eventPercent?: number;
  rules: string[];
}

type Result = { ok: true; slug: string } | { ok: false; error: string };

async function setupOwner() {
  const user = await getOwnerUser();
  if (!user) return null;
  if (!isDbId(user.id) && !demoAllowed) return null;
  return user;
}

/** A logo the owner uploaded: their own Storage folder (real), or the demo media route. */
function ownLogo(url: string | undefined, userId: string): string | undefined {
  if (!url) return undefined;
  if (!isDbId(userId)) return url.startsWith("/api/demo/media/") ? url : undefined;
  const path = toStored(url);
  return path && path !== url && path.startsWith(`images/${userId}/logo/`) ? url : undefined;
}

const clamp01 = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5);
const naira = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(10_000_000, Math.round(n))) : 0);

/** Creates (or updates) the business page from the setup screens. Called when the page goes live. */
/** "Referral code": whose code this is (a partner's or another business's), or nothing. */
export async function checkReferralCodeAction(code: string): Promise<{ name?: string }> {
  const user = await getOwnerUser();
  if (!user || !isDbId(user.id)) return {};
  const { dbReferralWho } = await import("@/lib/partners-db");
  const who = await dbReferralWho(code);
  return who ? { name: who.name } : {};
}

export async function saveStartPage(input: StartPage): Promise<Result> {
  const user = await setupOwner();
  if (!user) return { ok: false, error: "Sign in again to set up your business." };
  const real = isDbId(user.id);

  const trades = input.trades.filter(isTrade) as TradeId[];
  const name = input.name.trim().slice(0, 40);
  if (!trades.length) return { ok: false, error: "Pick what you do." };
  if (name.length < 2) return { ok: false, error: "Add your business name." };
  if (!STATE_NAMES.includes(input.state) || !input.city.trim()) return { ok: false, error: "Pick your state and city." };
  const phone = normalizeNgPhone(input.whatsapp);
  if (!phone) return { ok: false, error: "Enter your WhatsApp number, like 0803 000 0000." };

  const services: ServiceItem[] = input.services
    .filter((s) => s.name.trim())
    .slice(0, PAGE_LIMITS.services)
    .map((s, i) => {
      const options = s.options?.filter((o) => o.label.trim()).map((o) => ({ label: o.label.trim().slice(0, 30), price: naira(o.price), minutes: Math.max(15, Math.min(720, Math.round(o.minutes))) }));
      const price = options?.length ? Math.min(...options.map((o) => o.price)) : naira(s.price);
      const minutes = options?.length ? Math.min(...options.map((o) => o.minutes)) : s.minutes;
      return {
        id: `svc_${i + 1}`,
        name: s.name.trim().slice(0, PAGE_LIMITS.serviceName),
        group: s.group?.trim().slice(0, PAGE_LIMITS.group) || undefined,
        price,
        // Always exact: prices that move are options, per hour or per item (28 Nov 2026).
        priceKind: "fixed",
        minutes,
        duration: s.duration,
        options: options && options.length ? options : undefined,
        extras: input.extras.length ? input.extras.map((x) => ({ name: x.name.trim().slice(0, 40), price: naira(x.price) })) : undefined,
        eventDay: s.eventDay || undefined,
        // "I send a quote for this": no price needed (lib/quote-requests.ts).
        quote: s.quote || undefined,
        // Its photo (19 Dec 2026): uploaded in the sheet or one of their work photos.
        imageUrl: typeof s.imageUrl === "string" && s.imageUrl ? s.imageUrl : undefined,
        focal: s.imageUrl && s.focal ? { x: clamp01(s.focal.x), y: clamp01(s.focal.y) } : undefined,
        perPerson: (s.perPerson && options && options.length > 1) || undefined,
        // Per hour or per item (lib/units.ts): serviceTo() keeps it only when it's complete.
        ...(s.unit === "hour" || s.unit === "item"
          ? {
              unit: s.unit,
              unitLabel: s.unit === "item" ? s.unitLabel?.trim().slice(0, 20) : undefined,
              unitMin: unitRange(s)?.min,
              unitMax: unitRange(s)?.max,
              unitMinutes: s.unit === "item" && s.unitMinutes ? Math.max(5, Math.min(600, Math.round(s.unitMinutes))) : undefined,
            }
          : {}),
      };
    });
  if (!services.length) return { ok: false, error: "Tick at least one service." };
  // Deposits are worked out from the price, so every service needs one.
  const unpriced = services.find((s) => !s.quote && (!(s.price && s.price > 0) || s.options?.some((o) => !(o.price > 0))));
  if (unpriced) return { ok: false, error: `Add a price for ${unpriced.name}.` };

  const current = await getBusiness(user);
  if (real && current && !current.trades?.length) return { ok: false, error: "Your page is already set up. Open your dashboard." };
  const taken = await takenSlugs(user);
  let slug = current?.slug ?? suggestSlug(name);
  if (!current && taken.has(slug)) slug = slugAlternatives(slug, input.city, taken, 1)[0] ?? `${slug}-${Date.now() % 1000}`;
  const prefixes = await takenPrefixes(user);
  let codePrefix = current?.codePrefix ?? suggestPrefix(name);
  if (!current && prefixes.has(codePrefix)) codePrefix = prefixAlternatives(name, prefixes, 1)[0] ?? "TK";
  // Any colour the owner picked or typed (a swatch, a hex code or a colour word, made a hex in the browser).
  const brandColor = parseColor(String(input.brandColor ?? "")) ?? current?.brandColor ?? SWATCHES[0].hex;
  const logoUrl = ownLogo(input.logoUrl, user.id) ?? current?.logoUrl;

  const actions: Business["actions"] = [{ kind: "whatsapp", value: phone }];
  for (const kind of ["instagram", "tiktok", "facebook"] as const) {
    const raw = input.socials?.[kind]?.trim();
    const value = raw ? parseSocial(kind, raw) : null;
    if (value) actions.push({ kind, value });
  }
  actions.push({ kind: "services", value: "services" });

  const next: Business = {
    id: current?.id ?? `biz_${user.id}`,
    verified: false,
    reviewCount: 0,
    hasVideo: false,
    portfolio: [],
    foundingMember: false,
    guaranteeUsed: false,
    background: { type: "color" },
    ...current,
    slug,
    name,
    initials: initialsFrom(name),
    category: tradeCategory(trades),
    state: input.state,
    city: input.city.trim(),
    area: input.area.trim(),
    brandColor,
    onBrandColor: checkBrandColor(brandColor).on,
    logoUrl,
    tagline: input.tagline.trim().slice(0, 60) || undefined,
    codePrefix,
    actions,
    services,
    hours: input.hours,
    serveMode: input.workPlace === "home" ? "come_to_you" : "in_store",
    trades,
    workPlace: input.workPlace,
    travelFee: input.workPlace === "shop" ? undefined : naira(input.travelFee),
    travelReach: input.workPlace === "shop" ? undefined : input.travelReach,
    ...(input.travelZones ? { travelZones: input.workPlace === "shop" ? undefined : (cleanZones(input.travelZones) ?? undefined) } : {}),
    // Real businesses are never demo ones (the database keeps is_demo for Tikka anyway).
    isDemo: real ? current?.isDemo : true,
    // Demo: still in setup until the pay step (real ones: businesses.setup_done_at, lib/setup-state.ts).
    setupDone: real ? undefined : (current?.setupDone ?? false),
  };
  // Their best photo opens the page until they pick a cover under Your page.
  const first = next.portfolio.find((p) => p.kind !== "video");
  if (first && !next.page?.heroImageUrl) next.page = { ...next.page, heroImageUrl: first.url };
  try {
    const saved = await saveBusiness(user, next);
    // A starting map pin from the area and city, after the response (the owner can move it later).
    if (real && isDbId(saved.id)) after(() => ensureStartingPin(saved));
    // Came through another business's invite or a partner's link (usetikka.com/join/<code>), or typed
    // their code at "Referral code" (the typed one wins): link them, once.
    if (real && isDbId(saved.id)) {
      const jar = await cookies();
      const typed = input.refCode?.trim().toLowerCase();
      const ref = typed && /^[a-z0-9]{3,20}$/.test(typed) ? typed : jar.get(REF_COOKIE)?.value;
      if (ref) {
        await dbRecordReferral(saved.id, ref).catch(() => false);
        if (jar.get(REF_COOKIE)) jar.delete(REF_COOKIE);
      }
    }
    await saveBookingSettings(user, {
      enabled: true,
      capacity: Math.max(1, Math.min(8, Math.round(input.capacity))),
      noticeMinutes: 120,
      aheadDays: 92,
      // Real services carry their minutes (save_services); the demo store keeps them here.
      minutes: real ? {} : Object.fromEntries(services.map((s) => [s.id!, s.minutes ?? null])),
    });
  } catch (e) {
    return { ok: false, error: e instanceof BusinessSaveError ? e.message : "We couldn't save your page. Try again." };
  }
  revalidatePath("/app", "layout");
  revalidatePath(`/${slug}`);
  return { ok: true, slug };
}

/**
 * The hours step: opening hours and how many at once, nothing else (14 Dec 2026). The page itself was
 * saved on the services screen; an owner who comes back to finish setup never rewrites it from here.
 */
export async function saveStartHours(input: { hours: OpeningHours; capacity: number }): Promise<Result> {
  const user = await setupOwner();
  if (!user) return { ok: false, error: "Sign in again to set up your business." };
  const b = await getBusiness(user);
  if (!b) return { ok: false, error: "Set up your page first." };
  const days = [input.hours.weekdays, input.hours.saturday, input.hours.sunday];
  const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if (!days.some((d) => d?.open) || days.some((d) => d?.open && (!ok(d.from) || !ok(d.to) || d.to <= d.from))) {
    return { ok: false, error: "Check your hours: closing time must be after opening time." };
  }
  const next: Business = { ...b, hours: input.hours };
  // Their best photo opens the page until they pick a cover under Your page.
  const first = next.portfolio.find((p) => p.kind !== "video");
  if (first && !next.page?.heroImageUrl) next.page = { ...next.page, heroImageUrl: first.url };
  try {
    await saveBusiness(user, next);
    await saveBookingSettings(user, { enabled: true, capacity: Math.max(1, Math.min(8, Math.round(input.capacity))), noticeMinutes: 120, aheadDays: 92, minutes: {} });
  } catch (e) {
    return { ok: false, error: e instanceof BusinessSaveError ? e.message : "We couldn't save your hours. Try again." };
  }
  revalidatePath("/app", "layout");
  return { ok: true, slug: b.slug };
}

/** Saves the deposit and booking rules (the ID and bank steps are pretend in the demo). */
export async function saveStartMoney(input: StartMoney): Promise<Result> {
  const user = await setupOwner();
  if (!user) return { ok: false, error: "Sign in again to set up your business." };
  const real = isDbId(user.id);
  const b = await getBusiness(user);
  if (!b) return { ok: false, error: "Set up your page first." };
  const d = input.deposit;
  const eventPercent = input.eventPercent == null ? undefined : Math.max(20, Math.min(100, Math.round(input.eventPercent)));
  if (d) {
    const percent = d.mode === "percent" ? Math.max(10, Math.min(100, Math.round(d.percent))) : undefined;
    const fixedKobo = d.mode === "fixed" ? Math.max(100_000, Math.min(100_000_000, naira(d.amount) * 100)) : undefined;
    if (real) {
      // Saved now, charged once the ID is approved and the bank account is in (no "switch on" later).
      const kind = await dbSaveDepositSettings(b.id, { mode: d.mode, percent: percent ?? null, fixedKobo: fixedKobo ?? null, counts: d.counts, services: {} }).catch(() => "error");
      if (kind !== "saved") return { ok: false, error: "We couldn't save your deposit. Try again." };
      if (eventPercent && (await dbSetEventDeposit(b.id, eventPercent).catch(() => "error")) !== "saved") return { ok: false, error: "We couldn't save your wedding deposit. Try again." };
    } else {
      await saveDemoDeposit(user, {
        ...(d.mode === "off" ? { mode: "off", counts: d.counts } : d.mode === "percent" ? { mode: "percent", percent: percent!, counts: d.counts } : { mode: "fixed", fixedKobo: fixedKobo!, counts: d.counts }),
        eventPercent,
      });
    }
  }
  const rules = input.rules.map((r) => r.trim().slice(0, 240)).filter(Boolean).slice(0, 10);
  try {
    await saveBusiness(user, { ...b, bookingRules: rules, ...(real ? {} : { setupDone: true }) });
  } catch (e) {
    return { ok: false, error: e instanceof BusinessSaveError ? e.message : "We couldn't save your rules. Try again." };
  }
  // Setup is finished: the dashboard stops sending them back into it.
  if (real) await dbFinishSetup(b.id).catch(() => undefined);
  const first = input.ownerName.trim().split(/\s+/)[0];
  if (!real && first) await setDemoSession({ ...user, name: first.slice(0, 30) });
  revalidatePath("/app", "layout");
  revalidatePath(`/${b.slug}`);
  return { ok: true, slug: b.slug };
}

/**
 * "Group your work" (19 Dec 2026): each group becomes a portfolio collection (a group of the same
 * name is reused), linked to the service it fits, and its photos are filed into it. Groups without
 * photos aren't made. Photos left out stay under "More work".
 */
export async function saveStartGroups(groups: { name: string; photoIds: string[] }[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await setupOwner();
  if (!user) return { ok: false, error: "Sign in again to set up your business." };
  try {
    let b = await getBusiness(user);
    if (!b) return { ok: false, error: "Set up your page first." };
    const mine = new Set(b.portfolio.map((p) => p.id));
    const wanted = groups
      .map((g) => ({ name: g.name.trim().slice(0, COLLECTION_NAME_MAX), photoIds: [...new Set(g.photoIds)].filter((id) => mine.has(id)) }))
      .filter((g) => g.name.length >= 2 && g.photoIds.length > 0)
      .slice(0, MAX_GROUPS);
    for (const g of wanted) {
      const same = (x: { name: string }) => x.name.trim().toLowerCase() === g.name.toLowerCase();
      let col: { id: string } | undefined = (b.collections ?? []).find(same);
      if (!col) {
        if ((b.collections ?? []).length >= MAX_GROUPS) break;
        b = (await saveCollection(user, { name: g.name, serviceName: serviceForGroup(g.name, b.services.filter((s) => s.id)) })) ?? b;
        col = (b.collections ?? []).find(same);
      }
      if (col) b = (await filePhotos(user, g.photoIds, col.id)) ?? b;
    }
    revalidatePath("/app", "layout");
    revalidatePath(`/${b.slug}`, "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof BusinessSaveError) return { ok: false, error: e.message };
    return { ok: false, error: "Your groups didn't save. Try again, or skip this for now." };
  }
}
