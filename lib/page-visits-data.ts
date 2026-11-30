import "server-only";

import { connection } from "next/server";
import { getBusiness, isDbId, memberBusinessId } from "./data";
import { dbPageVisitStats, dbRecordPageVisit } from "./page-visits-db";
import type { PageVisitStats, VisitSource } from "./page-visits";
import type { SessionUser } from "./types";

// Page visits for the page tab and the beacon: real businesses in Supabase, the demo in memory.

type DemoVisits = Map<string, VisitSource>; // "YYYY-MM-DD|visitorHash" → source
const demo: Map<string, DemoVisits> = ((globalThis as { __tikkaPageVisits?: Map<string, DemoVisits> }).__tikkaPageVisits ??= new Map());

const watDay = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10);

/** One visit per visitor per day. `ownerKey` is the business's owner id (demo) or the business id. */
export async function recordPageVisit(ownerKey: string, businessId: string, visitorHash: string, source: VisitSource): Promise<boolean> {
  if (isDbId(businessId)) return dbRecordPageVisit(businessId, visitorHash, source);
  const m = demo.get(ownerKey) ?? new Map();
  demo.set(ownerKey, m);
  const key = `${watDay(Date.now())}|${visitorHash}`;
  if (m.has(key)) return false;
  m.set(key, source);
  return true;
}

function demoStats(ownerKey: string): PageVisitStats {
  const m = demo.get(ownerKey) ?? new Map<string, VisitSource>();
  const now = Date.now();
  const day = (i: number) => watDay(now - i * 86_400_000);
  const byDay = new Map<string, number>();
  const sources = new Map<VisitSource, number>();
  for (const [k, s] of m) {
    const d = k.slice(0, 10);
    byDay.set(d, (byDay.get(d) ?? 0) + 1);
    if (d >= day(29)) sources.set(s, (sources.get(s) ?? 0) + 1);
  }
  const sum = (from: number, to: number) => {
    let t = 0;
    for (let i = from; i <= to; i++) t += byDay.get(day(i)) ?? 0;
    return t;
  };
  return {
    today: byDay.get(day(0)) ?? 0,
    week: sum(0, 6),
    prevWeek: sum(7, 13),
    month: sum(0, 29),
    total: m.size,
    days: Array.from({ length: 14 }, (_, i) => ({ day: day(13 - i), visits: byDay.get(day(13 - i)) ?? 0 })),
    sources: [...sources].map(([source, visits]) => ({ source, visits })).sort((a, b) => b.visits - a.visits),
  };
}

/** Your page: the owner's visit numbers. Staff never see them. */
export async function getPageVisitStats(user: Pick<SessionUser, "id" | "role" | "businessOwnerId">): Promise<PageVisitStats | null> {
  await connection();
  if (user.role !== "owner") return null;
  const key = await memberBusinessId(user);
  if (!key) return null;
  if (isDbId(user.id)) {
    const b = await getBusiness(user);
    return b ? dbPageVisitStats(b.id) : null;
  }
  return demoStats(key);
}
