import { portfolioView, withServicePhotos } from "./portfolio";
import { bookableOnline, priceText, whereLine } from "./page";
import { hoursWords } from "./spark";
import type { Business, PortfolioPhoto, Review, ServiceItem } from "./types";

// Ready posts (Tikka Plus phase 2 step 3, docs/PLUS_PHASES.md): which photo, service and review each
// post uses. Every photo is the business's own work; the owner can change any of them.

export const POST_KINDS = ["service", "free", "review", "before_after"] as const;
export type PostKind = (typeof POST_KINDS)[number];
export const POST_NAMES: Record<PostKind, string> = {
  service: "A service and its price",
  free: "Free this week",
  review: "A review",
  before_after: "Before and after",
};

type B = Pick<Business, "portfolio" | "collections" | "services" | "page">;

/** Their work photos (not videos), as the picker shows them. */
export function workPhotos(b: Pick<Business, "portfolio">): PortfolioPhoto[] {
  return b.portfolio.filter((p) => p.kind !== "video" && p.url);
}

/** Services a post can show: priced and booked online (never "Price by quote"). */
export function postServices(b: Pick<Business, "services">): ServiceItem[] {
  return b.services.filter((s) => s.name.trim() && bookableOnline(s));
}

/** Their cover photo, else their first work photo. */
export function coverPhoto(b: B): string | undefined {
  return b.page?.heroImageUrl ?? workPhotos(b)[0]?.url;
}

/** A service's own photo, else the cover of the group tied to it, else their cover. */
export function servicePhoto(b: B, s: ServiceItem | undefined): string | undefined {
  if (!s) return coverPhoto(b);
  const shown = withServicePhotos([s], portfolioView(b).collections)[0];
  return shown.imageUrl ?? coverPhoto(b);
}

/** "2 hours · Lekki, Lagos" */
export function serviceDetail(s: Pick<ServiceItem, "minutes">, b: Pick<Business, "area" | "city" | "serveMode">): string {
  return [s.minutes ? hoursWords(s.minutes) : "", whereLine(b)].filter(Boolean).join(" · ");
}

export const servicePrice = (s: ServiceItem) => priceText(s);

/** Reviews worth posting, best first: shown on the page, 4 or 5 stars, with words. */
export function postReviews(reviews: Review[]): Review[] {
  const fit = (r: Review) => {
    const n = (r.text ?? "").trim().length;
    return n >= 20 && n <= 160 ? 0 : 1;
  };
  return reviews
    .filter((r) => r.status !== "hidden" && r.status !== "reported" && r.rating >= 4 && (r.text ?? "").trim().length >= 12)
    .sort((a, b) => b.rating - a.rating || fit(a) - fit(b) || b.at.localeCompare(a.at));
}

/** A review's words for a picture: at most 140 characters, cut at a word. */
export function quoteText(text: string): string {
  const t = text.trim().replace(/\s+/g, " ").replace(/^["“]|["”]$/g, "");
  if (t.length <= 140) return t;
  return `${t.slice(0, 140).replace(/\s+\S*$/, "")}…`;
}

/** The reviewer's first name. */
export const reviewerName = (r: Pick<Review, "name">) => r.name.trim().split(/\s+/)[0] || "A customer";
