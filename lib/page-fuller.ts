// "Make your page fuller" on Your page (19 Dec 2026): what a new page is still missing, most
// useful first, each with one place to go. Pure; worked out from the business each time.
import type { Business } from "./types";
import type { TradeId } from "./presets";
import { groupIdeas } from "./work-groups";

export interface FullerStep {
  id: "photos" | "groups" | "about" | "hero" | "faqs" | "review";
  title: string;
  why: string;
  href: string;
  action: string;
  done: boolean;
}

type PageFacts = Pick<Business, "portfolio" | "collections" | "about" | "page" | "reviewCount" | "trades">;

export function pageFuller(b: PageFacts): FullerStep[] {
  const ideas = groupIdeas((b.trades ?? []) as TradeId[]);
  const like = ideas.length >= 2 ? `Like ${ideas[0]} and ${ideas[1]}. ` : "";
  const grouped = (b.collections ?? []).some((c) => b.portfolio.some((p) => p.collectionId === c.id));
  return [
    { id: "photos", title: "Add photos of your work", why: "At least 6. This is what makes people book.", href: "#page-work", action: "Add photos", done: b.portfolio.length >= 6 },
    { id: "groups", title: "Group your work", why: `${like}Each group gets its own page with a Book button.`, href: "#page-work", action: "Make groups", done: grouped },
    { id: "about", title: "Write a few lines about you", why: "Who you are and what you're known for.", href: "#page-about", action: "Write it", done: (b.about?.trim().length ?? 0) >= 40 },
    { id: "hero", title: "Add a cover photo", why: "The first thing people see on your page.", href: "#page-hero", action: "Add a photo", done: !!b.page?.heroImageUrl },
    { id: "faqs", title: "Answer common questions", why: "Like do you travel, and how early you can start.", href: "#page-faqs", action: "Add answers", done: !!b.page?.showFaqs && (b.page.faqs?.length ?? 0) > 0 },
    { id: "review", title: "Get your first review", why: "Ask a happy customer. Reviews make new people trust you.", href: "/app/leads", action: "Ask someone", done: b.reviewCount > 0 },
  ];
}
