import "server-only";
import { cacheLife } from "next/cache";
import { adminClient } from "./supabase/admin";

/**
 * The business pages for the sitemap: real businesses (not demo, not suspended) with at least one
 * service, and their collections. Cached for hours; an empty list when the database can't be
 * reached, so the sitemap still lists Tikka's own pages.
 */
export async function sitemapBusinesses(): Promise<{ slug: string; collections: string[] }[]> {
  "use cache";
  cacheLife("hours");
  try {
    const sb = adminClient();
    const [{ data: bs }, { data: svc }, { data: cols }] = await Promise.all([
      sb.from("businesses").select("id, slug").eq("is_demo", false).eq("suspended", false).returns<{ id: string; slug: string }[]>(),
      sb.from("business_services").select("business_id").returns<{ business_id: string }[]>(),
      sb.from("business_collections").select("business_id, slug").order("position").returns<{ business_id: string; slug: string }[]>(),
    ]);
    const withServices = new Set((svc ?? []).map((s) => s.business_id));
    return (bs ?? [])
      .filter((b) => withServices.has(b.id))
      .map((b) => ({ slug: b.slug, collections: (cols ?? []).filter((c) => c.business_id === b.id).map((c) => c.slug) }));
  } catch {
    return [];
  }
}
