// Tikka's fees on customer payments (payment links and booking deposits paid online).
//
// December 2026 (docs/PLAN_DEC_2026.md, supabase/migrations/20261231100000_fee_choice.sql): 3% of the
// payment, rounded to the naira, at least ₦200, never more than ₦2,500, with Paystack's fee paid out of
// it. The owner chooses who pays it ("My customer pays the fee" / "I'll pay the fee"); until they
// choose, the business pays. On from when Tikka admin switches it on (customer_fee_switch.choice_from);
// links and bookings made before keep the rules below. private.tikka_fee_kobo() must match.

export const TIKKA_FEE_PERCENT = 3;
export const TIKKA_FEE_MIN_NAIRA = 200;
export const TIKKA_FEE_CAP_NAIRA = 2_500;

export type FeePayer = "customer" | "business";

/** The fee on a payment, in kobo: 3% rounded to the naira, at least ₦200, never more than ₦2,500. */
export function tikkaFeeKobo(kobo: number): number {
  if (!(kobo > 0)) return 0;
  const naira = Math.round((kobo * TIKKA_FEE_PERCENT) / 100 / 100);
  return Math.min(Math.max(naira, TIKKA_FEE_MIN_NAIRA), TIKKA_FEE_CAP_NAIRA) * 100;
}

/** What the customer pays and what the business receives on a price, for whoever pays the fee. */
export function feeSplit(priceKobo: number, payer: FeePayer): { feeKobo: number; customerPaysKobo: number; ownerGetsKobo: number } {
  const feeKobo = tikkaFeeKobo(priceKobo);
  return payer === "customer"
    ? { feeKobo, customerPaysKobo: priceKobo + feeKobo, ownerGetsKobo: priceKobo }
    : { feeKobo, customerPaysKobo: priceKobo, ownerGetsKobo: priceKobo - feeKobo };
}

/** "3%, at least ₦200, never more than ₦2,500" */
export const TIKKA_FEE_LINE = `${TIKKA_FEE_PERCENT}%, at least ₦${TIKKA_FEE_MIN_NAIRA}, never more than ₦${TIKKA_FEE_CAP_NAIRA.toLocaleString("en-NG")}`;

/** The short line owners read wherever payments are sold. */
export const FEE_HEADLINE = `${TIKKA_FEE_PERCENT}% per online payment. You choose who pays it.`;

/** What it means, in plain words for owners. */
export const FEE_HOW = `Tikka's fee is ${TIKKA_FEE_LINE} on each deposit or payment link, and Paystack's fee comes out of it. You choose: your customer pays it on top, or it comes out of the payment. Nothing monthly.`;

/** Under the amount on a payment-link sheet. */
export const FEE_SHEET_LINE = `Tikka's fee: ${TIKKA_FEE_LINE}. Who pays it is set in Get paid.`;

// ---- Before December 2026 ----
//
// From 4 Dec 2026 (decided 3 Dec, cleared by Tikka's lawyer): the customer pays a fee on top, 5% of
// the payment, at least ₦150 (from 4 Dec 2026, so small payments cover Paystack's ₦100), never more than
// ₦3,000, and the business keeps 100% of its amount. Paystack's fee comes
// out of Tikka's 5%. It's switched on by Tikka admin (customer_fee_switch); private.customer_fee_kobo()
// in supabase/migrations/20261229110000_customer_fee.sql must work it out the same way.
//
// Before that (and if it's switched off): 1% from the business, never more than ₦8,000 a month
// (private.fee_cap_kobo() in supabase/migrations/20261228120000_fee_cap.sql).

export const CUSTOMER_FEE_PERCENT = 5;
export const CUSTOMER_FEE_CAP_NAIRA = 3_000;
export const CUSTOMER_FEE_MIN_NAIRA = 150;

/** The customer's fee on a payment, in kobo: 5% rounded to the naira, at least ₦150, never more than ₦3,000. */
export function customerFeeKobo(kobo: number): number {
  if (!(kobo > 0)) return 0;
  const naira = Math.round((kobo * CUSTOMER_FEE_PERCENT) / 100 / 100);
  return Math.min(Math.max(naira, CUSTOMER_FEE_MIN_NAIRA), CUSTOMER_FEE_CAP_NAIRA) * 100;
}

/** "5%, at least ₦150, never more than ₦3,000" */
export const CUSTOMER_FEE_LINE = `${CUSTOMER_FEE_PERCENT}%, at least ₦${CUSTOMER_FEE_MIN_NAIRA}, never more than ₦${CUSTOMER_FEE_CAP_NAIRA.toLocaleString("en-NG")}`;

// The old fee, for businesses' payments made before the switch (and if it's ever switched off).
export const FEE_PERCENT = 1;
export const FEE_CAP_NAIRA = 8_000;

/** "1%, never more than ₦8,000 a month" */
export const FEE_LINE = `${FEE_PERCENT}%, never more than ₦${FEE_CAP_NAIRA.toLocaleString("en-NG")} a month`;
