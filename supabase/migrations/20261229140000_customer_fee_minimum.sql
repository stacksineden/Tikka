-- The customer's fee has a minimum of ₦150 (decided 4 Dec 2026): 5% to the naira, at least ₦150,
-- never more than ₦3,000. Without it, payments of about ₦2,400 to ₦2,900 cost Tikka more in Paystack
-- fees (1.5% + ₦100 from ₦2,500) than the 5% brings in. lib/fees.ts says the same.
create or replace function private.customer_fee_kobo(p_kobo int) returns int
language sql immutable set search_path = '' as $$
  select case when coalesce(p_kobo, 0) <= 0 then 0
    else least(greatest(round(p_kobo * 0.05 / 100.0)::int * 100, 15000), 300000) end;
$$;
revoke all on function private.customer_fee_kobo(int) from public, anon, authenticated;
