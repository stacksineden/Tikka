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
}

const OFF: CustomerFeeState = { on: false, onFrom: null, changedAt: null };

/** Is the customer's fee on right now? Off if the database can't say. */
export async function dbCustomerFeeState(): Promise<CustomerFeeState> {
  const { data, error } = await adminClient()
    .rpc("customer_fee_state")
    .then((r) => r, () => ({ data: null, error: true }));
  if (error || !data) return OFF;
  const r = data as Record<string, unknown>;
  return { on: r.on === true, onFrom: (r.on_from as string | null) ?? null, changedAt: (r.changed_at as string | null) ?? null };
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
  const r = data as Record<string, unknown>;
  return { on: r.on === true, onFrom: (r.on_from as string | null) ?? null, changedAt: (r.changed_at as string | null) ?? null };
}
