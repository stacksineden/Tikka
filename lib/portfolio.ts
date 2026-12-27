// Portfolio collections (PRD A5). Pure rules shared by the editor, the business page, the demo
// store and the tests. The database decides for real accounts (portfolio_plan(), the limits and
// the collection functions in supabase/migrations/20261116130000_portfolio_collections.sql);
// this mirrors it for the demo and for what the screens say.

import { shortDate } from "./format";
import { bookingNumber, priceText } from "./page";
import type { Business, Drop, PortfolioCollection, PortfolioPhoto, ServiceItem } from "./types";
import type { Voucher } from "./vouchers";

/**
 * The free page: 20 photos and videos, sorted into collections (free for everyone since 27 Nov 2026).
 * For real accounts the 20 are uploads, once (decided 8 Dec 2026): removing one never gives it back,
 * and more come only with Tikka Plus (`PortfolioPlan.freeUsed`, private.portfolio_room()).
 */
export const PORTFOLIO_FREE = { items: 20, videos: 3, collections: 8 } as const;
/** With a paid drop: more room. */
export const PORTFOLIO_OPEN = { items: 60, videos: 8, collections: 8 } as const;
/** Collections stay open this many days after a paid drop ends. */
export const OPEN_DAYS_AFTER = 7;
export const COLLECTION_NAME_MAX = 30;

export interface PortfolioPlan {
  open: boolean;
  /** Why it's open: a founding member, a season pack waiting to be used, or a paid drop. */
  reason?: "founding" | "pack" | "drop" | "plus";
  /** When it closes (a paid drop: 7 days after it ends). None while there's no date yet. */
  until?: string;
  items: number;
  videos: number;
  collections: number;
  /** Tikka Plus: uploads this month (each month gives room for `perMonth` new ones, `max` in all). */
  plus?: { added: number; perMonth: number; max: number; monthEnds?: string };
  /** Without Plus: how many of the 20 free uploads are gone (real accounts; removing a photo doesn't give one back). */
  freeUsed?: number;
}

/** Free uploads still left, or null where uploads aren't counted (the demo, Plus, the room for 60). */
export function freeUploadsLeft(plan: PortfolioPlan, addedHere = 0): number | null {
  return plan.freeUsed === undefined ? null : Math.max(0, PORTFOLIO_FREE.items - plan.freeUsed - addedHere);
}

/** Tikka Plus (decided 3 Dec 2026): 60 new uploads each month, up to 300 in all. Mirrors private.portfolio_room(). */
export const PLUS_ROOM = { perMonth: 60, max: 300 } as const;

const closed: PortfolioPlan = { open: false, ...PORTFOLIO_FREE };
const opened = (reason: PortfolioPlan["reason"], until?: string): PortfolioPlan => ({ open: true, reason, until, ...PORTFOLIO_OPEN });

/**
 * Is the portfolio open? A founding member; or a season pack (or a paid drop that couldn't go
 * out) still waiting to be used; or a drop that wasn't the free first one, from publishing until
 * 7 days after it ends. Mirrors private.portfolio_window().
 */
export function portfolioPlan(input: {
  founding: boolean;
  vouchers: Pick<Voucher, "id" | "source" | "usedByDropId" | "expiresAt">[];
  drops: Pick<Drop, "id" | "status" | "endsAt" | "paidWith">[];
  now: Date;
}): PortfolioPlan {
  const { founding, vouchers, drops, now } = input;
  if (founding) return opened("founding");
  const waiting = vouchers.some((v) => (v.source === "pack" || v.source === "paid") && !v.usedByDropId && (!v.expiresAt || new Date(v.expiresAt) > now));
  if (waiting) return opened("pack");
  const paidFor = (d: Pick<Drop, "id" | "paidWith">) => {
    if (d.paidWith === "payment") return true;
    const used = vouchers.find((v) => v.usedByDropId === d.id);
    return d.paidWith === "voucher" && !!used && used.source !== "signup";
  };
  const ends = drops.filter((d) => d.status !== "draft" && paidFor(d)).map((d) => new Date(d.endsAt).getTime());
  if (!ends.length) return closed;
  const until = new Date(Math.max(...ends) + OPEN_DAYS_AFTER * 24 * 60 * 60 * 1000);
  return until > now ? opened("drop", until.toISOString()) : closed;
}

/** "Bridal & Gele" → "bridal-gele"; "-2", "-3" when the business already has one. Mirrors private.collection_slug(). */
export function collectionSlug(name: string, taken: string[] = []): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 27)
      .replace(/-+$/g, "") || "collection";
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
  return slug;
}

const GAMBLING = /\b(win|wins|winner|winning|luck|lucky|jackpot|odds|bet|stake|lottery|raffle|prize draw)\b/i;

/** What's wrong with a collection name, in the owner's words. */
export function collectionNameProblem(name: string, others: string[] = []): string | null {
  const n = name.trim();
  if (!n) return "Give it a name, like Bridal.";
  if (n.length > COLLECTION_NAME_MAX) return `Keep it under ${COLLECTION_NAME_MAX} characters.`;
  if (GAMBLING.test(n)) return "Avoid words like win or luck.";
  if (others.some((o) => o.trim().toLowerCase() === n.toLowerCase())) return "You already have one with that name.";
  return null;
}

export interface ShownCollection extends PortfolioCollection {
  photos: PortfolioPhoto[];
  cover: PortfolioPhoto;
  /** The service its Book button asks for, when it still exists. */
  service?: ServiceItem;
}

/**
 * What the business page shows: collections that hold something (in the owner's order, each
 * with its cover), and the photos in none of them. With no collections, everything is `rest`.
 */
export function portfolioView(b: Pick<Business, "portfolio" | "collections" | "services">): { collections: ShownCollection[]; rest: PortfolioPhoto[] } {
  const known = new Set((b.collections ?? []).map((c) => c.id));
  const collections = (b.collections ?? []).flatMap((c): ShownCollection[] => {
    const photos = b.portfolio.filter((p) => p.collectionId === c.id);
    if (!photos.length) return [];
    const cover = photos.find((p) => p.id === c.coverId) ?? photos[0];
    return [{ ...c, photos, cover, service: b.services.find((s) => s.name.trim().toLowerCase() === c.serviceName?.trim().toLowerCase()) }];
  });
  return { collections, rest: b.portfolio.filter((p) => !p.collectionId || !known.has(p.collectionId)) };
}

/** Under a cover: "14 looks · from ₦150,000". */
export function collectionLine(c: ShownCollection): string {
  const n = c.photos.length;
  const price = c.service && c.service.priceKind !== "ask" && c.service.price !== null ? priceText(c.service) : null;
  return [`${n} ${n === 1 ? "photo" : "photos"}`, price].filter(Boolean).join(" · ");
}

/** "Hi Maril Kay, I saw your Bridal work on Tikka and I'd like to book Bridal makeup (₦150,000)." */
export function collectionBookingLink(b: Pick<Business, "name" | "actions" | "ownerWhatsapp">, c: Pick<ShownCollection, "name" | "service">): string | null {
  const n = bookingNumber(b);
  if (!n) return null;
  const s = c.service;
  const what = s ? `${s.name}${s.priceKind === "ask" || s.price === null ? "" : ` (${priceText(s)})`}` : "an appointment";
  return `https://wa.me/${n.slice(1)}?text=${encodeURIComponent(`Hi ${b.name}, I saw your ${c.name} work on Tikka and I'd like to book ${what}.`)}`;
}

/** The editor's banner: what the owner has right now, in plain words. */
export function planMessage(plan: PortfolioPlan, used: { items: number; collections: number }): { tone: "open" | "free" | "locked"; title: string; body: string } {
  if (plan.open) {
    if (plan.plus) {
      const left = Math.max(0, plan.plus.perMonth - plan.plus.added);
      const full = used.items >= plan.plus.max;
      return {
        tone: "open",
        title: full ? `${plan.plus.max} photos and videos, the most a page can hold` : `Tikka Plus: ${left} new photo${left === 1 ? "" : "s"} left this month`,
        body: full
          ? "Remove a few to add new ones."
          : `Every month of Plus gives you room for ${plan.plus.perMonth} new photos and videos, on top of what's already there, up to ${plan.plus.max} in all.${
              plan.plus.monthEnds && left === 0 ? ` Your next ${plan.plus.perMonth} come when your next month starts, ${shortDate(plan.plus.monthEnds)}.` : ""
            }`,
      };
    }
    const title =
      plan.reason === "founding" ? `Room for ${plan.items} photos` : plan.until ? `Room for ${plan.items} photos till ${shortDate(plan.until)}` : `Room for ${plan.items} photos all season`;
    const body =
      plan.reason === "founding"
        ? `A founding member thank-you: ${plan.items} photos and ${plan.videos} videos, sorted into collections, each with its own link.`
        : plan.until
          ? `${plan.items} photos and ${plan.videos} videos until ${OPEN_DAYS_AFTER} days after your offer ends. Your collections stay free either way.`
          : `Your season pack gives you ${plan.items} photos and ${plan.videos} videos. Your collections stay free either way.`;
    return { tone: "open", title, body };
  }
  const freeLeft = freeUploadsLeft(plan);
  if (freeLeft === 0) {
    return {
      tone: "locked",
      title: `You've used your ${PORTFOLIO_FREE.items} free uploads`,
      body: `Everything stays on your page and you can still sort it into collections. To add more, get Tikka Plus: ${PLUS_ROOM.perMonth} new photos and videos every month.`,
    };
  }
  if (freeLeft !== null) {
    return {
      tone: "free",
      title: `${freeLeft} of your ${PORTFOLIO_FREE.items} free uploads left`,
      body: `Your first ${PORTFOLIO_FREE.items} photos and videos are free. Removing one doesn't give it back, so pick your best work. Each month of Tikka Plus adds ${PLUS_ROOM.perMonth} more.`,
    };
  }
  if (used.items > plan.items) {
    return {
      tone: "locked",
      title: `Over the free ${plan.items} photos`,
      body: "Everything stays on your page and you can still sort it into collections. To add more, remove a few or get Tikka Plus.",
    };
  }
  return {
    tone: "free",
    title: `Free page: ${plan.items} photos and ${plan.videos} videos`,
    body: `Sort them into collections like Bridal or Gele, each with its own link and Book button. Each month of Tikka Plus adds room for ${PLUS_ROOM.perMonth} more.`,
  };
}

/** A collection's cover as a still: a video cover shows its frame. */
export const coverStill = (c: ShownCollection) => (c.cover.kind === "video" ? c.cover.thumbUrl : c.cover.url);

/**
 * Services with a photo where one can be found (19 Dec 2026): the service's own, else the cover of
 * the collection tied to it (setup's Group your work ties "Bridal" to Bridal makeup). Never a
 * random work photo: a nails photo on a hair service would mislead. The owner's own photo always wins.
 */
export function withServicePhotos(services: ServiceItem[], collections: ShownCollection[]): ServiceItem[] {
  return services.map((s) => {
    if (s.imageUrl) return s;
    const tied = collections.find((c) => c.service?.name === s.name || c.serviceName === s.name);
    return tied ? { ...s, imageUrl: coverStill(tied), focal: { x: 0.5, y: 0.4 } } : s;
  });
}
