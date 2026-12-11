import type { MetadataRoute } from "next";
import { helpGuides } from "@/lib/help";
import { sitemapEntries } from "@/lib/seo";
import { sitemapBusinesses } from "@/lib/sitemap-db";
import { caseStudies } from "@/lib/studio";

// usetikka.com/sitemap.xml: Tikka's own pages, Studio's case studies, help guides, and every real
// business page with its collections (lib/seo.ts).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapEntries({
    businesses: await sitemapBusinesses(),
    caseStudies: caseStudies().map((c) => c.slug),
    helpGuides: helpGuides().map((g) => g.slug),
  });
}
