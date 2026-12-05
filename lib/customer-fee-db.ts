import "server-only";

import { adminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

// The customer's fee (lib/fees.ts, supabase/migrations/20261229110000_customer_fee.sql): Tikka admin's
// on/off switch, and the fee a customer would pay on a payment link or a held booking, for the page
// they see before Pay. Amounts only.

export interface CustomerFeeState {
  on: boolean;
  /** When it was switched on (links and bookings made from then carry it). */
  onFrom: string | null;
  changedAt: string | null;
  /** The December 2026 fee (3%, the owner chooses who pays) is on for links and bookings made from choiceFrom. */
  choiceOn: boolean;
  choiceFrom: string | null;
}

const OFF: CustomerFeeState = { on: false, onFrom: null, changedAt: null, choiceOn: false, choiceFrom: null };

const state = (r: Record<string, unknown>): CustomerFeeState => ({
  on: r.on === true,
  onFrom: (r.on_from as string | null) ?? null,
  changedAt: (r.changed_at as string | null) ?? null,
  choiceOn: r.choice_on === true,
  choiceFrom: (r.choice_from as string | null) ?? null,
});

/** Is the customer's fee on right now? Off if the database can't say. */
export async function dbCustomerFeeState(): Promise<CustomerFeeState> {
  const { data, error } = await adminClient()
    .rpc("customer_fee_state")
    .then((r) => r, () => ({ data: null, error: true }));
  if (error || !data) return OFF;
  return state(data as Record<string, unknown>);
}

/** The fee on a payment link or held booking, in kobo; 0 when it doesn't carry one. */
export async function dbCustomerFeeFor(kind: "pay_link" | "booking", token: string): Promise<number> {
  const { data, error } = await adminClient()
    .rpc("customer_fee_for", { p_kind: kind, p_token: token })
    .then((r) => r, () => ({ data: null, error: true }));
  if (error || data == null) return 0;
  return Math.max(0, Number(data) || 0);
}

/** Tikka admin switches it on (from now) or off. The database checks is_admin(). */
export async function dbSetCustomerFee(on: boolean): Promise<CustomerFeeState | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_set_customer_fee", { p_on: on });
  if (error || !data) return null;
  return state(data as Record<string, unknown>);
}

/** "First drop free" for new businesses (app_switches), off since 5 Dec 2026. Null if unknown. */
export async function dbFirstDropFree(): Promise<boolean | null> {
  const { data, error } = await adminClient()
    .rpc("app_switch_state")
    .then((r) => r, () => ({ data: null, error: true }));
  if (error || !data) return null;
  return (data as Record<string, unknown>).first_drop_free === true;
}

/** Tikka admin switches the December 2026 fee on (from now) or off. The database checks is_admin(). */
export async function dbSetFeeChoice(on: boolean): Promise<CustomerFeeState | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_set_fee_choice", { p_on: on });
  if (error || !data) return null;
  return state(data as Record<string, unknown>);
}

export interface FeeChoiceState {
  /** Who pays now: the business until the owner chooses. */
  feePayer: "customer" | "business";
  chosen: boolean;
  /** The December 2026 fee is switched on. */
  live: boolean;
}

/** The owner's choice (owner only). Null if the database can't say. */
export async function dbGetFeePayer(businessId: string): Promise<FeeChoiceState | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("get_fee_payer", { p_business: businessId });
  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  return { feePayer: r.fee_payer === "customer" ? "customer" : "business", chosen: r.chosen === true, live: r.live === true };
}

export async function dbSetFeePayer(businessId: string, payer: "customer" | "business"): Promise<FeeChoiceState | null> {
  const sb = await createClient();
  const { data, error } = await sb.rpc("set_fee_payer", { p_business: businessId, p_payer: payer });
  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  return { feePayer: r.fee_payer === "customer" ? "customer" : "business", chosen: r.chosen === true, live: r.live === true };
}

/**
 * What the booking sheet adds on top of a deposit before the booking exists (deposit_fee_preview()):
 * the 3% when this business's customers pay it, else the old 5% if that's on, else 0. 0 if unsure.
 */
export async function dbDepositFeePreview(businessId: string, depositKobo: number): Promise<number> {
  if (!(depositKobo > 0)) return 0;
  const { data, error } = await adminClient()
    .rpc("deposit_fee_preview", { p_business: businessId, p_deposit_kobo: depositKobo })
    .then((r) => r, () => ({ data: null, error: true }));
  if (error || data == null) return 0;
  return Math.max(0, Number(data) || 0);
}
