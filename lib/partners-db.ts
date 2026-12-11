import "server-only";

import type { Partner, PartnerPage } from "./partners";
import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// Partners in the database (supabase/migrations/20261231320000_partners.sql). Admins only: every
// function checks is_admin() again.

const opt = (v: unknown) => (v == null || v === "" ? undefined : String(v));

/** admin_partners(): every partner, newest first, with their businesses and what they've earned. */
export async function dbAdminPartners(): Promise<Partner[]> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_partners");
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((p) => ({
    id: String(p.id),
    name: String(p.name),
    phone: String(p.phone),
    code: String(p.code),
    pageToken: String(p.page_token ?? ""),
    bank: p.account_number
      ? { code: opt(p.bank_code), name: String(p.bank_name), number: String(p.account_number), accountName: opt(p.account_name), setAt: opt(p.bank_set_at) }
      : undefined,
    note: opt(p.note),
    pausedAt: opt(p.paused_at),
    createdAt: String(p.created_at),
    businesses: ((p.businesses as Record<string, unknown>[]) ?? []).map((b) => ({
      id: String(b.id),
      name: String(b.name),
      slug: String(b.slug),
      joinedAt: String(b.joined_at),
      active: b.active === true,
      suspended: b.suspended === true,
      firstDepositAt: opt(b.first_deposit_at),
      plusKobo: Number(b.plus_kobo ?? 0),
      plusUntil: opt(b.plus_until),
    })),
    bonusKobo: Number(p.bonus_kobo ?? 0),
    shareKobo: Number(p.share_kobo ?? 0),
    paidOutKobo: Number(p.paid_out_kobo ?? 0),
    payouts: ((p.payouts as Record<string, unknown>[]) ?? []).map((o) => ({ amountKobo: Number(o.amount_kobo), paidOn: String(o.paid_on), note: opt(o.note) })),
  }));
}

/** admin_save_partner(): add (id null) or change one. Answers an error code from PARTNER_ERRORS, or null. */
export async function dbSavePartner(id: string | null, input: { name: string; phone: string; code: string; note: string }): Promise<string | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_save_partner", { p_id: id, p_name: input.name, p_phone: input.phone, p_code: input.code, p_note: input.note });
  if (error || !data) return "failed";
  const r = data as { ok: boolean; error?: string };
  return r.ok ? null : (r.error ?? "failed");
}

export async function dbPausePartner(id: string, paused: boolean): Promise<boolean> {
  const sb = await createClient();
  const { error } = await sb.rpc("admin_pause_partner", { p_id: id, p_paused: paused });
  return !error;
}

/** admin_record_partner_payout(): a payout Tikka sent by hand. Answers an error code, or null. */
export async function dbRecordPartnerPayout(id: string, amountKobo: number, paidOn: string | null, note: string): Promise<string | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_record_partner_payout", { p_partner: id, p_amount_kobo: amountKobo, p_paid_on: paidOn, p_note: note });
  if (error || !data) return "failed";
  const r = data as { ok: boolean; error?: string };
  return r.ok ? null : (r.error ?? "failed");
}

/** admin_link_partner_business(): link a business the link missed, by its page link. Error code or null. */
export async function dbLinkPartnerBusiness(id: string, slug: string): Promise<string | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_link_partner_business", { p_partner: id, p_slug: slug });
  if (error || !data) return "failed";
  const r = data as { ok: boolean; error?: string };
  return r.ok ? null : (r.error ?? "failed");
}

/** partner_page(): the partner's own page by its private token. Server only. */
export async function dbPartnerPage(token: string): Promise<PartnerPage | null> {
  if (!/^[a-f0-9]{24}$/.test(token)) return null;
  const { data, error } = await adminClient().rpc("partner_page", { p_token: token });
  if (error || !data) return null;
  const p = data as Record<string, unknown>;
  return {
    name: String(p.name),
    code: String(p.code),
    paused: p.paused === true,
    since: String(p.since),
    bank: p.bank ? (({ bank_name, last4, account_name }: Record<string, unknown>) => ({ bankName: String(bank_name), last4: String(last4), accountName: opt(account_name) }))(p.bank as Record<string, unknown>) : undefined,
    businesses: ((p.businesses as Record<string, unknown>[]) ?? []).map((b) => ({
      name: String(b.name),
      slug: opt(b.slug),
      joinedAt: String(b.joined_at),
      endsAt: String(b.ends_at),
      firstDepositAt: opt(b.first_deposit_at),
      plusKobo: Number(b.plus_kobo ?? 0),
      onPlus: b.on_plus === true,
    })),
    bonusKobo: Number(p.bonus_kobo ?? 0),
    shareKobo: Number(p.share_kobo ?? 0),
    paidOutKobo: Number(p.paid_out_kobo ?? 0),
    payouts: ((p.payouts as Record<string, unknown>[]) ?? []).map((o) => ({ amountKobo: Number(o.amount_kobo), paidOn: String(o.paid_on) })),
  };
}

/** referral_who(): whose code this is (a business's invite or a partner's), for setup. Server only. */
export async function dbReferralWho(code: string): Promise<{ kind: "business" | "partner"; name: string } | null> {
  const c = code.trim().toLowerCase();
  if (!/^[a-z0-9]{3,20}$/.test(c)) return null;
  const { data, error } = await adminClient().rpc("referral_who", { p_code: c });
  if (error || !data) return null;
  const r = data as { kind: "business" | "partner"; name: string };
  return { kind: r.kind, name: r.name };
}

/** admin_save_partner_bank(): save (or, with no number, remove) where Tikka pays a partner. Error code or null. */
export async function dbSavePartnerBank(id: string, bank: { code: string; name: string; number: string; accountName?: string } | null): Promise<string | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_save_partner_bank", {
    p_id: id,
    p_bank_code: bank?.code ?? null,
    p_bank_name: bank?.name ?? null,
    p_number: bank?.number ?? null,
    p_account_name: bank?.accountName ?? null,
  });
  if (error || !data) return "failed";
  const r = data as { ok: boolean; error?: string };
  return r.ok ? null : (r.error ?? "failed");
}
