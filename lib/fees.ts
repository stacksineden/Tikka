// Tikka's fee on customer payments (payment links and booking deposits): 1% of each payment, never
// more than ₦8,000 a month per business (decided 1 Dec 2026; private.fee_cap_kobo() in
// supabase/migrations/20261228120000_fee_cap.sql must say the same).

export const FEE_PERCENT = 1;
export const FEE_CAP_NAIRA = 8_000;

/** "1%, never more than ₦8,000 a month" */
export const FEE_LINE = `${FEE_PERCENT}%, never more than ₦${FEE_CAP_NAIRA.toLocaleString("en-NG")} a month`;
