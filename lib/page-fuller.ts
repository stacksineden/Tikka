// "Make your page fuller" on Your page (19 Dec 2026): what a new page is still missing, most
// useful first, each with one place to go. Pure; worked out from the business each time.
import type { Business } from "./types";
import type { TradeId } from "./presets";
import { groupIdeas } from "./work-groups";

export interface FullerStep {
  id: "photos" | "groups" | "services" | "before" | "about" | "hero" | "faqs" | "review";
  title: string;
  why: string;
  href: string;
  action: string;
  done: boolean;
}

type PageFacts = Pick<Business, "portfolio" | "collections" | "about" | "page" | "reviewCount" | "trades"> & Partial<Pick<Business, "services">>;

/**
 * Services the page shows without a photo: no photo of their own and no group of work tied to
 * them (the page shows that group's cover, withServicePhotos() in lib/portfolio.ts).
 */
export function servicesWithoutPhoto(b: Pick<PageFacts, "services" | "collections" | "portfolio">) {
  const tied = new Set(
    (b.collections ?? []).filter((c) => c.serviceName && b.portfolio.some((p) => p.collectionId === c.id)).map((c) => c.serviceName),
  );
  return (b.services ?? []).filter((s) => !s.imageUrl && !tied.has(s.name));
}

/** `beforeSaid`: whether the owner has saved any "Before you come" note; left out, there's no step for it. */
export function pageFuller(b: PageFacts, beforeSaid?: boolean): FullerStep[] {
  const ideas = groupIdeas((b.trades ?? []) as TradeId[]);
  const like = ideas.length >= 2 ? `Like ${ideas[0]} and ${ideas[1]}. ` : "";
  const grouped = (b.collections ?? []).some((c) => b.portfolio.some((p) => p.collectionId === c.id));
  const bare = servicesWithoutPhoto(b);
  const first = bare.find((s) => s.id);
  return [
    { id: "photos", title: "Add photos of your work", why: "At least 6. This is what makes people book.", href: "#page-work", action: "Add photos", done: b.portfolio.length >= 6 },
    { id: "groups", title: "Group your work", why: `${like}Each group gets its own page with a Book button.`, href: "#page-work", action: "Make groups", done: grouped },
    {
      id: "services",
      title: "Add a photo to each service",
      why: bare.length === 1 ? `${bare[0].name} has no photo yet. Pick one from your work.` : `${bare.length} services have no photo yet. Pick them from your work.`,
      // Opens Services and prices, then that service's sheet.
      href: first ? `#page-services/svc-${first.id}` : "#page-services",
      action: "Add a photo",
      done: bare.length === 0,
    },
    ...(beforeSaid === undefined || !b.services?.length
      ? []
      : [{ id: "before" as const, title: "Tell clients how to get ready", why: "Like a bare face or washed hair. We've written it for you.", href: "#page-before", action: "See notes", done: beforeSaid }]),
    { id: "about", title: "Write a few lines about you", why: "Who you are and what you're known for.", href: "#page-about", action: "Write it", done: (b.about?.trim().length ?? 0) >= 40 },
    { id: "hero", title: "Add a cover photo", why: "The first thing people see on your page.", href: "#page-hero", action: "Add a photo", done: !!b.page?.heroImageUrl },
    { id: "faqs", title: "Answer common questions", why: "Like do you travel, and how early you can start.", href: "#page-faqs", action: "Add answers", done: !!b.page?.showFaqs && (b.page.faqs?.length ?? 0) > 0 },
    { id: "review", title: "Get your first review", why: "Ask a happy client. Reviews make new people trust you.", href: "/app/leads", action: "Ask someone", done: b.reviewCount > 0 },
  ];
}
