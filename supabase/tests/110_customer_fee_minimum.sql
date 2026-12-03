-- The customer's fee: 5% to the naira, at least ₦150, never more than ₦3,000 (20261229140000).
begin;
do $$
begin
  assert private.customer_fee_kobo(10000) = 15000, '₦100 → ₦150';
  assert private.customer_fee_kobo(100000) = 15000, '₦1,000 → ₦150';
  assert private.customer_fee_kobo(250000) = 15000, '₦2,500 → ₦150 (5% is ₦125)';
  assert private.customer_fee_kobo(300000) = 15000, '₦3,000 → ₦150';
  assert private.customer_fee_kobo(301000) = 15100, '₦3,010 → ₦151 (₦150.50 rounds up)';
  assert private.customer_fee_kobo(2000000) = 100000, '₦20,000 → ₦1,000';
  assert private.customer_fee_kobo(30000000) = 300000, '₦300,000 → ₦3,000';
  assert private.customer_fee_kobo(0) = 0, 'nothing on nothing';
end $$;
rollback;
