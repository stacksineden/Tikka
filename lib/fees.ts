// Tikka's fees on customer payments (payment links and booking deposits paid online).
//
// From 4 Dec 2026 (decided 3 Dec, cleared by Tikka's lawyer): the customer pays a fee on top, 5% of
// the payment, never more than ₦3,000, and the business keeps 100% of its amount. Paystack's fee comes
// out of Tikka's 5%. It's switched on by Tikka admin (customer_fee_switch); private.customer_fee_kobo()
// in supabase/migrations/20261229110000_customer_fee.sql must work it out the same way.
//
// Before that (and if it's switched off): 1% from the business, never more than ₦8,000 a month
// (private.fee_cap_kobo() in supabase/migrations/20261228120000_fee_cap.sql).

export const CUSTOMER_FEE_PERCENT = 5;
export const CUSTOMER_FEE_CAP_NAIRA = 3_000;

/** The customer's fee on a payment, in kobo: 5% rounded to the naira, never more than ₦3,000. */
export function customerFeeKobo(kobo: number): number {
  const naira = Math.round((Math.max(0, kobo) * CUSTOMER_FEE_PERCENT) / 100 / 100);
  return Math.min(naira * 100, CUSTOMER_FEE_CAP_NAIRA * 100);
}

/** "5%, never more than ₦3,000" */
export const CUSTOMER_FEE_LINE = `${CUSTOMER_FEE_PERCENT}%, never more than ₦${CUSTOMER_FEE_CAP_NAIRA.toLocaleString("en-NG")}`;

/** The line owners read wherever payments are sold (bold: it's the line that wins against others). */
export const KEEP_ALL = "You keep 100% of every payment";

/** What it means, in one sentence for owners. */
export const KEEP_ALL_HOW = `Your customer pays a small service fee on top when they pay online (${CUSTOMER_FEE_LINE}). Paystack's fee comes out of it, not out of your money.`;

// The old fee, for businesses' payments made before the switch (and if it's ever switched off).
export const FEE_PERCENT = 1;
export const FEE_CAP_NAIRA = 8_000;

/** "1%, never more than ₦8,000 a month" */
export const FEE_LINE = `${FEE_PERCENT}%, never more than ₦${FEE_CAP_NAIRA.toLocaleString("en-NG")} a month`;
