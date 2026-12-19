// What Tikka tells search engines (11 Dec 2026): the sitemap's entries, robots.txt's rules and the
// homepage's structured data. Pure, so it's tested without a database.

export const SITE = "https://usetikka.com";

/** Tikka's own profiles, linked from the structured data so Google ties them to usetikka.com.
 *  Only real, confirmed accounts go here. */
export const TIKKA_PROFILES: string[] = [];

export type SitemapEntry = { url: string; changeFrequency?: "daily" | "weekly" | "monthly" | "yearly"; priority?: number };

/** Tikka's own public pages. Not /business (its canonical is /) or /search (noindex). */
export const STATIC_PATHS: { path: string; changeFrequency: SitemapEntry["changeFrequency"]; priority: number }[] = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/find", changeFrequency: "daily", priority: 0.8 },
  { path: "/studio", changeFrequency: "monthly", priority: 0.7 },
  { path: "/studio/work", changeFrequency: "monthly", priority: 0.6 },
  { path: "/studio/contact", changeFrequency: "yearly", priority: 0.4 },
  { path: "/help", changeFrequency: "monthly", priority: 0.5 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.2 },
  { path: "/acceptable-use", changeFrequency: "yearly", priority: 0.2 },
];

export type SitemapInput = {
  businesses: { slug: string; collections: string[] }[];
  caseStudies: string[];
  helpGuides: string[];
};

/** Every page Google should know about: Tikka's own, then each business page and its collections. */
export function sitemapEntries(input: SitemapInput): SitemapEntry[] {
  const out: SitemapEntry[] = STATIC_PATHS.map((p) => ({ url: SITE + (p.path === "/" ? "" : p.path), changeFrequency: p.changeFrequency, priority: p.priority }));
  for (const s of input.caseStudies) out.push({ url: `${SITE}/studio/work/${s}`, changeFrequency: "monthly", priority: 0.5 });
  for (const s of input.helpGuides) out.push({ url: `${SITE}/help/${s}`, changeFrequency: "monthly", priority: 0.3 });
  for (const b of input.businesses) {
    out.push({ url: `${SITE}/${b.slug}`, changeFrequency: "weekly", priority: 0.7 });
    for (const c of b.collections) out.push({ url: `${SITE}/${b.slug}/work/${c}`, changeFrequency: "weekly", priority: 0.5 });
  }
  return out;
}

/** Private screens search engines never need: the dashboard, admin, passes, cards, receipts, pay
 *  pages, loyalty cards, claim pages, the API and development tools. */
export const DISALLOW = ["/app", "/admin", "/api", "/dev", "/bk/", "/t/", "/d/", "/r/", "/pay/", "/qt/", "/l/", "/p/", "/q/", "/c/", "/join/", "/auth"];

/** The homepage's structured data: Tikka the company, and its website. */
export function organizationJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE}/#organization`,
        name: "Tikka",
        alternateName: ["usetikka", "Tikka Nigeria", "usetikka.com"],
        url: SITE,
        logo: `${SITE}/brand/tikka-app-icon-1024.png`,
        description: "Free booking pages, deposits and payment links for beauty businesses and photographers in Nigeria.",
        areaServed: { "@type": "Country", name: "Nigeria" },
        ...(TIKKA_PROFILES.length ? { sameAs: TIKKA_PROFILES } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${SITE}/#website`,
        name: "Tikka",
        alternateName: "usetikka",
        url: SITE,
        publisher: { "@id": `${SITE}/#organization` },
        inLanguage: "en-NG",
      },
    ],
  };
}
