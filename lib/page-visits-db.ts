import "server-only";

import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";
import { isVisitSource, type PageVisitStats, type VisitSource } from "./page-visits";

// Page visits in Supabase (20261227110000_page_visits.sql). Recording and the weekly digest are
// server only; the numbers are the owner's (page_visit_stats() checks).

export async function dbRecordPageVisit(businessId: string, visitorHash: string, source: VisitSource): Promise<boolean> {
  const { data, error } = await adminClient().rpc("record_page_visit", { p_business: businessId, p_visitor_hash: visitorHash, p_source: source });
  return !error && data === true;
}

export async function dbPageVisitStats(businessId: string): Promise<PageVisitStats | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("page_visit_stats", { p_business: businessId });
  if (error || !data) return null;
  const j = data as { today: number; week: number; prev_week: number; month: number; total: number; days: { day: string; visits: number }[] | null; sources: { source: string; visits: number }[] | null };
  return {
    today: Number(j.today) || 0,
    week: Number(j.week) || 0,
    prevWeek: Number(j.prev_week) || 0,
    month: Number(j.month) || 0,
    total: Number(j.total) || 0,
    days: (j.days ?? []).map((d) => ({ day: String(d.day).slice(0, 10), visits: Number(d.visits) || 0 })),
    sources: (j.sources ?? []).map((s) => ({ source: isVisitSource(s.source) ? s.source : "other", visits: Number(s.visits) || 0 })),
  };
}

export interface VisitDigestRow {
  businessId: string;
  businessName: string;
  week: number;
  prevWeek: number;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
}

export async function dbVisitDigest(): Promise<VisitDigestRow[]> {
  const { data, error } = await adminClient().rpc("page_visit_digest");
  if (error || !data) return [];
  return (data as { business_id: string; business_name: string; week: number; prev_week: number; subscriptions: VisitDigestRow["subscriptions"] | null }[]).map((r) => ({
    businessId: r.business_id,
    businessName: r.business_name,
    week: Number(r.week) || 0,
    prevWeek: Number(r.prev_week) || 0,
    subscriptions: r.subscriptions ?? [],
  }));
}
