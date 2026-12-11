import type { MetadataRoute } from "next";
import { DISALLOW, SITE } from "@/lib/seo";

// usetikka.com/robots.txt: read everything public, skip private screens, find the sitemap.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: DISALLOW }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
