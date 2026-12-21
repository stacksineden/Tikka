import type { MetadataRoute } from "next";
import { helpGuides } from "@/lib/help";
import { sitemapEntries } from "@/lib/seo";
import { sitemapBusinesses } from "@/lib/sitemap-db";

// usetikka.com/sitemap.xml: Tikka's own pages, help guides, and every real business page with its
// collections (lib/seo.ts). Studio's case studies are out: /studio sends people to Tikka Stores.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapEntries({
    businesses: await sitemapBusinesses(),
    caseStudies: [],
    helpGuides: helpGuides().map((g) => g.slug),
  });
}
