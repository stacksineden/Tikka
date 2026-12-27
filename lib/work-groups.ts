// "Group your work" in setup (19 Dec 2026): ready group names per trade, in owners' words, and the
// service each group's Book button asks for. Each group becomes a portfolio collection
// (lib/portfolio.ts), free for everyone; nothing here is stored.
import { COLLECTION_NAME_MAX, PORTFOLIO_FREE } from "./portfolio";
import type { TradeId } from "./presets";

/** At most this many groups (the collections limit). */
export const MAX_GROUPS = PORTFOLIO_FREE.collections;

const IDEAS: Record<TradeId, string[]> = {
  makeup: ["Bridal", "Owambe", "Birthdays", "Soft glam", "Photoshoot"],
  lashes: ["Classic lashes", "Hybrid", "Volume", "Clusters", "Brows"],
  gele: ["Bridal gele", "Owambe", "Groups"],
  hair: ["Braids", "Wigs", "Natural hair", "Bridal hair"],
  nails: ["Gel X", "Acrylics", "BIAB", "Nail art"],
  barber: ["Cuts", "Beards", "Kids"],
  spa: ["Facials", "Massage", "Body"],
  photo: ["Weddings", "Portraits", "Birthdays", "Events"],
  video: ["Weddings", "Events", "Music videos"],
  content: ["The studio", "Product shoots", "Reels"],
  fashion: ["Bridal", "Ready to wear", "Alterations"],
};

/** Group names for their trades, first trade first, no repeats, at most 8. */
export function groupIdeas(trades: readonly TradeId[]): string[] {
  const out: string[] = [];
  for (const t of trades) for (const name of IDEAS[t] ?? []) if (!out.some((x) => same(x, name))) out.push(name);
  return out.slice(0, MAX_GROUPS);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/**
 * The service a group's Book button asks for: one whose name shares a word with the group
 * ("Bridal" → "Bridal makeup", "Weddings" → "Wedding photography"), else one in a service group of
 * that name; none when nothing fits.
 */
export function serviceForGroup(group: string, services: readonly { name: string; group?: string; quote?: boolean }[]): string | undefined {
  const g = words(group).map(stem);
  if (!g.length) return undefined;
  const hit = (s: string) => words(s).map(stem).some((w) => g.includes(w));
  return services.find((s) => hit(s.name))?.name ?? services.find((s) => s.group && hit(s.group))?.name;
}

// "Weddings" and "wedding", "Braids" and "braid".
const stem = (w: string) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);

/** What's wrong with a group name they typed, or null. */
export function groupNameProblem(name: string, others: readonly string[]): string | null {
  const n = name.trim();
  if (n.length < 2) return "Give it a name, like Bridal.";
  if (n.length > COLLECTION_NAME_MAX) return `Keep it under ${COLLECTION_NAME_MAX} characters.`;
  if (others.some((o) => same(o, n))) return "You already have that one.";
  return null;
}
