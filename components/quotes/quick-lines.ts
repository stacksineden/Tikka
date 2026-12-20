import type { ServiceItem } from "@/lib/types";
import type { QuickLine } from "./QuoteForm";

/** The owner's own services as ready lines for a quote: each price, each option, each extra. */
export function quickLines(services: ServiceItem[]): QuickLine[] {
  const out: QuickLine[] = [];
  for (const s of services) {
    if (s.options?.length) {
      for (const o of s.options) if (o.price > 0) out.push({ label: `${s.name}: ${o.label}`, kobo: o.price * 100 });
    } else if (s.price && s.priceKind !== "ask") {
      out.push({ label: s.name, kobo: s.price * 100 });
    }
    for (const e of s.extras ?? []) if (e.price > 0) out.push({ label: e.name, kobo: e.price * 100 });
  }
  const seen = new Set<string>();
  return out.filter((l) => (seen.has(l.label) ? false : (seen.add(l.label), true))).map((l) => ({ ...l, label: l.label.slice(0, 60) })).slice(0, 40);
}
