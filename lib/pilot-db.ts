import "server-only";

import { ownedBusinessId } from "./business-db";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// The pilot's tools (supabase/migrations/20261224150000_active_and_referrals.sql; what counts as active: 20261231930000_active_by_use.sql): who counts as an
// active business, Tikka admin's "link in bio" tick, and invites that earn a free month of Plus.

export interface ActiveRow {
  id: string;
  name: string;
  slug: string;
  city: string;
  createdAt: string;
  active: boolean;
  /** 3+ photos and a priced service. */
  page: boolean;
  bookings: boolean;
  /** Tikka admin ticked: their Tikka link is in their bio. */
  bio: boolean;
  /** Used Tikka in the last 14 days, in any of the ways below. */
  used: boolean;
  /** In the last 14 days: booked by customers online, and added by the owner. */
  online: number;
  added: number;
  linksPaid: number;
  sales: number;
  redeemed: number;
  lastBooking?: string;
}

/** admin_active_businesses(): every real business with its checks, active first. */
export async function dbAdminActive(): Promise<ActiveRow[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_active_businesses");
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    slug: String(r.slug),
    city: String(r.city ?? ""),
    createdAt: String(r.created_at),
    active: r.active === true,
    page: r.page === true,
    bookings: r.bookings === true,
    bio: r.bio === true,
    used: r.used === true,
    online: Number(r.online ?? 0),
    added: Number(r.added ?? 0),
    linksPaid: Number(r.links_paid ?? 0),
    sales: Number(r.sales ?? 0),
    redeemed: Number(r.redeemed ?? 0),
    lastBooking: (r.last_booking as string | null) ?? undefined,
  }));
}

export async function dbSetBioLink(businessId: string, on: boolean): Promise<boolean> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_set_bio_link", { p_business: businessId, p_on: on });
  return !error;
}

async function mine() {
  const sb = await createClient();
  const { data } = await sb.auth.getClaims();
  const uid = data?.claims?.sub;
  return { sb, businessId: uid ? await ownedBusinessId(sb, uid) : null };
}

/** A business that joined with the owner's invite link. */
export interface InvitedBusiness {
  name: string;
  joinedAt: string;
  active: boolean;
  /** When it earned the owner their free month. */
  rewardedAt?: string;
}

/** my_referral(): the owner's invite code, how many signed up through it, how many earned a month, and who. */
export async function dbMyReferral(): Promise<{ code: string; joined: number; rewarded: number; businesses: InvitedBusiness[] } | null> {
  const { sb, businessId } = await mine();
  if (!businessId) return null;
  const { data, error } = await sb.rpc("my_referral", { p_business: businessId });
  if (error || !data) return null;
  const r = data as { code: string; joined: number; rewarded: number; businesses?: Record<string, unknown>[] };
  return {
    code: r.code,
    joined: Number(r.joined),
    rewarded: Number(r.rewarded),
    businesses: (r.businesses ?? []).map((b) => ({ name: String(b.name), joinedAt: String(b.joined_at), active: b.active === true, rewardedAt: (b.rewarded_at as string | null) ?? undefined })),
  };
}

/** record_referral(): a new business that came through an invite (does nothing for a bad code). */
export async function dbRecordReferral(businessId: string, code: string): Promise<boolean> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("record_referral", { p_business: businessId, p_code: code });
  return !error && data === true;
}

/** reward_referrals(): the daily job. Server only. */
export async function dbRewardReferrals(): Promise<number> {
  const { data, error } = await adminClient().rpc("reward_referrals");
  return error ? -1 : Number(data ?? 0);
}

/** The cookie that carries an invite code from /join/<code> to the new business. */
export const REF_COOKIE = "tikka_ref";
