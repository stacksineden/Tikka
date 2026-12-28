import "server-only";

import { ownedBusinessId } from "./business-db";
import { dbPayment } from "./drop-db";
import { SPACE_BYTES, type Plan } from "./plus";
import type { Payment } from "./payments";
import type { PlusSale } from "./promo";
import { cacheLife, cacheTag } from "next/cache";
import { PRICES_TAG } from "./admin-db";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// Tikka Plus for businesses in Supabase (supabase/migrations/20261224140000_tikka_plus.sql). The
// database checks the owner and prices it; this file only calls it.

type Row = Record<string, unknown>;

export interface PlusState {
  /** Plus until (ISO), or none. */
  until?: string;
  plan: Plan;
  /** Tikka Pro until (ISO): any days after it are Tikka Plus. */
  proUntil?: string;
  /** Tikka Pro, a month (null if not on sale). */
  proKobo: number | null;
  /** Clients' photos and videos: held now, and the most this plan holds. */
  spaceUsed: number;
  spaceLimit: number;
  /** Tikka Plus, a month. */
  priceKobo: number;
  days: number;
  /** 3 months of Tikka Pro (null if not on sale): price, days and drops included. */
  quarter: { priceKobo: number; days: number; drops: number } | null;
  /** This month's drop hasn't been used yet. */
  dropLeft: boolean;
  /** Plus drops not used yet (3 months gives 3). */
  dropsLeft: number;
  /** The Plus sale they can still use (one month at this price), if any. */
  sale?: { label: string; priceKobo: number; endsAt: string };
  /** Their open request for their own web address. */
  domain?: { domain?: string; status: "new" | "contacted"; at: string };
}

async function mine() {
  const sb = await createClient();
  const { data } = await sb.auth.getClaims();
  const uid = data?.claims?.sub;
  return { sb, businessId: uid ? await ownedBusinessId(sb, uid) : null };
}

/** plus_state(): the owner's Plus, its price, this month's drop and their web-address request. */
export async function dbPlusState(): Promise<PlusState | null> {
  const { sb, businessId } = await mine();
  if (!businessId) return null;
  const { data, error } = await sb.rpc("plus_state", { p_business: businessId });
  if (error || !data) return null;
  const r = data as Row;
  const d = r.domain as Row | null;
  return {
    until: (r.until as string | null) ?? undefined,
    plan: r.plan === "pro" || r.plan === "plus" ? r.plan : "free",
    proUntil: (r.pro_until as string | null) ?? undefined,
    proKobo: r.pro_kobo ? Number(r.pro_kobo) : null,
    spaceUsed: Number(r.space_used ?? 0),
    spaceLimit: Number(r.space_limit ?? SPACE_BYTES.free),
    priceKobo: Number(r.price_kobo ?? 0),
    days: Number(r.days ?? 30),
    quarter: r.quarter_kobo ? { priceKobo: Number(r.quarter_kobo), days: Number(r.quarter_days ?? 90), drops: Number(r.quarter_drops ?? 3) } : null,
    dropLeft: r.drop_left === true,
    dropsLeft: Number(r.drops_left ?? (r.drop_left === true ? 1 : 0)),
    sale: r.sale ? { label: String((r.sale as Row).label), priceKobo: Number((r.sale as Row).price_kobo), endsAt: String((r.sale as Row).ends_at) } : undefined,
    domain: d ? { domain: (d.domain as string | null) ?? undefined, status: d.status as "new" | "contacted", at: String(d.at) } : undefined,
  };
}

/** When this business first paid for Tikka Plus (owners read their own payments), or null (a gifted month, or none). */
export async function dbPlusFrom(businessId: string): Promise<Date | null> {
  const sb = await createClient();
  const { data } = await sb.from("payments").select("paid_at").eq("business_id", businessId).eq("kind", "plus").eq("status", "paid").not("paid_at", "is", null).order("paid_at").limit(1).maybeSingle<{ paid_at: string }>();
  return data ? new Date(data.paid_at) : null;
}

/** What can be bought: a month of Tikka Plus, a month of Tikka Pro, or 3 months of Tikka Pro. */
export type PlusPlan = "monthly" | "pro" | "quarter";

/** buy_plus(): a pending payment for a month or 3 months, at the server's price. */
export async function dbBuyPlus(plan: PlusPlan = "monthly"): Promise<Payment | null> {
  const { sb, businessId } = await mine();
  if (!businessId) return null;
  const { data, error } = await sb.rpc("buy_plus", { p_business: businessId, p_plan: plan });
  if (error || !data) return null;
  return dbPayment((data as { payment_id: string }).payment_id);
}

/** request_domain(): ask Tikka to set up their own web address. */
export async function dbRequestDomain(domain: string, note: string): Promise<boolean> {
  const { sb, businessId } = await mine();
  if (!businessId) return false;
  const { error } = await sb.rpc("request_domain", { p_business: businessId, p_domain: domain, p_note: note });
  return !error;
}

export interface AdminPlus {
  businesses: { id: string; name: string; slug: string; until: string; active: boolean; pro?: boolean }[];
  requests: { id: string; business: string; slug: string; domain?: string; note?: string; status: string; at: string }[];
}

/** admin_plus(): who has Plus (and who had it in the last 30 days), and the web-address requests. */
export async function dbAdminPlus(): Promise<AdminPlus> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_plus");
  if (error || !data) return { businesses: [], requests: [] };
  const r = data as { businesses?: AdminPlus["businesses"]; requests?: AdminPlus["requests"] };
  return { businesses: r.businesses ?? [], requests: r.requests ?? [] };
}

export async function dbAdminDomainRequest(id: string, status: "new" | "contacted" | "done" | "declined"): Promise<boolean> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_domain_request", { p_id: id, p_status: status });
  return !error;
}

/** The price a month: public, read without cookies and cached like the drop prices (admin saves clear the tag). */
export async function dbPlusPrice(): Promise<number | null> {
  "use cache";
  cacheTag(PRICES_TAG);
  cacheLife("hours");
  const { data, error } = await adminClient().from("plus_prices").select("price_kobo").eq("id", "monthly").eq("active", true).maybeSingle<{ price_kobo: number }>();
  // A failed read throws, so it isn't cached for hours; callers fall back to no Plus card.
  if (error) throw new Error("plus_prices");
  return data ? Number(data.price_kobo) : null;
}

/** The Plus sale on now (homepage, pricing, the pop-up), cached like the prices; pages also check its end. */
export async function dbPlusSale(): Promise<PlusSale | null> {
  "use cache";
  cacheTag(PRICES_TAG);
  cacheLife("hours");
  const { data, error } = await adminClient().rpc("plus_sale");
  if (error) throw new Error("plus_sale");
  const r = data as Row | null;
  return r ? { id: String(r.id), label: String(r.label), priceKobo: Number(r.price_kobo), fullKobo: r.full_kobo ? Number(r.full_kobo) : null, endsAt: String(r.ends_at) } : null;
}

/** The plans' prices (and the price of another drop that month), cached like dbPlusPrice(). */
export async function dbPlusPrices(): Promise<{ monthKobo: number; proKobo: number | null; extraKobo: number; quarterKobo: number | null } | null> {
  "use cache";
  cacheTag(PRICES_TAG);
  cacheLife("hours");
  const { data, error } = await adminClient()
    .from("plus_prices")
    .select("id, price_kobo, extra_drop_kobo")
    .in("id", ["monthly", "pro", "quarter"])
    .eq("active", true)
    .returns<{ id: string; price_kobo: number; extra_drop_kobo: number }[]>();
  if (error) throw new Error("plus_prices");
  const month = data?.find((r) => r.id === "monthly");
  const pro = data?.find((r) => r.id === "pro");
  const quarter = data?.find((r) => r.id === "quarter");
  return month ? { monthKobo: Number(month.price_kobo), proKobo: pro ? Number(pro.price_kobo) : null, extraKobo: Number(month.extra_drop_kobo), quarterKobo: quarter ? Number(quarter.price_kobo) : null } : null;
}
