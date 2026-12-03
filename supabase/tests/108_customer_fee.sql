-- The customer pays Tikka's fee: 5% on top, never more than ₦3,000, only on links and bookings made
-- after Tikka admin switched it on; the business is recorded as paid its own amount, Tikka's share is
-- the fee, Paystack must charge amount + fee, and switching off brings back the old 1%.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c108-000000000001', 'owner108@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c108-000000000002', 'admin108@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c108-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c108-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Customer Fee', 'custfee108', 'CF', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Braids","price_kobo":4000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 92, '{}');
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');

-- Only Tikka admin can switch it.
do $$
begin
  begin
    perform public.admin_set_customer_fee(true);
    assert false, 'owners can''t switch the fee';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Ada Obi', '00000000-0000-4000-c108-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.businesses set verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 100000000);
select public.save_payout((select v from t where k = 'biz'), '00000000-0000-4000-c108-000000000001', '033', 'UBA', '9526', 'ADA OBI', 'ACCT_custfee108', 'test');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 50 where business_id = (select v from t where k = 'biz');

-- A link made before the switch: it keeps the old 1%.
insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode, created_at)
values ((select v from t where k = 'biz'), 'custfeeold', 2000000, 'Before', 'ACCT_custfee108', 'test', now() - interval '1 hour');

create function pg_temp.at(p_days int) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days) + '10:00'::time) at time zone 'Africa/Lagos';
$$;
grant execute on function pg_temp.at(int) to anon, authenticated, service_role;

-- The admin switches it on.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c108-000000000002","role":"authenticated"}', true);
do $$
declare s jsonb := public.admin_set_customer_fee(true);
begin
  assert (s ->> 'on')::boolean, 'on: ' || s::text;
end $$;
reset role;
-- The switch went on a moment ago; everything below is made after it.
update public.customer_fee_switch set on_from = now() - interval '1 minute';

insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode)
values ((select v from t where k = 'biz'), 'custfeenew', 2000000, 'Braids balance', 'ACCT_custfee108', 'test'),
       ((select v from t where k = 'biz'), 'custfeebig', 30000000, 'Bridal', 'ACCT_custfee108', 'test');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  c jsonb;
  r jsonb;
  bk public.bookings;
begin
  -- The sums: 5% to the naira, never more than ₦3,000.
  assert private.customer_fee_kobo(2000000) = 100000, '₦20,000 → ₦1,000';
  assert private.customer_fee_kobo(501000) = 25100, '₦5,010 → ₦251 (₦250.50 rounds up)';
  assert private.customer_fee_kobo(6000000) = 300000, '₦60,000 → ₦3,000';
  assert private.customer_fee_kobo(30000000) = 300000, '₦300,000 → still ₦3,000';

  -- Old link: the old way.
  c := public.pay_link_checkout('custfeeold');
  assert (c ->> 'customer_fee_kobo')::int = 0 and (c ->> 'total_kobo')::int = 2000000 and (c ->> 'tikka_kobo')::int = 20000, 'old link keeps 1%: ' || c::text;
  assert public.customer_fee_for('pay_link', 'custfeeold') = 0, 'old link shows no fee';

  -- New link: the customer pays ₦21,000, Tikka's split is ₦1,000.
  assert public.customer_fee_for('pay_link', 'custfeenew') = 100000, 'shown before Pay';
  c := public.pay_link_checkout('custfeenew');
  assert (c ->> 'customer_fee_kobo')::int = 100000 and (c ->> 'total_kobo')::int = 2100000 and (c ->> 'tikka_kobo')::int = 100000, 'new link: ' || c::text;
  r := public.complete_pay_link('pl_custfeenew_x1', 2000000, 30000, 'x@y.z');
  assert r ->> 'kind' = 'wrong_amount', 'the business''s amount alone isn''t enough: ' || r::text;
  r := public.complete_pay_link('pl_custfeenew_x1', 2100000, 41500, 'x@y.z');
  assert r ->> 'kind' = 'paid', 'paid: ' || r::text;
  assert (select paid_kobo from public.pay_links where token = 'custfeenew') = 2000000, 'the business is paid its own amount';
  assert (select tikka_kobo from public.pay_links where token = 'custfeenew') = 100000, 'Tikka''s share is the fee';
  assert (select sp.kobo from public.sale_payments sp join public.pay_links p on p.sale_id = sp.sale_id where p.token = 'custfeenew') = 2000000, 'the sale counts the business''s amount';
  assert private.tikka_taken(biz, 'test') = 0, 'fees customers paid don''t use up the business''s month';

  -- Big link: the fee stops at ₦3,000.
  c := public.pay_link_checkout('custfeebig');
  assert (c ->> 'total_kobo')::int = 30300000, 'big link: ' || c::text;

  -- A deposit booked now: ₦20,000 (50% of ₦40,000) + ₦1,000.
  r := public.book_time_v2(biz, (select v from t where k = 'svc'), pg_temp.at(2), 'Tolu', '+2348030000081', '{}', null, null, null, false, null, 'test', 'tolu@example.com');
  assert r ->> 'kind' = 'pay', 'held: ' || r::text;
  select * into bk from public.bookings where id = (r ->> 'id')::uuid;
  assert public.customer_fee_for('booking', bk.view_token) = 100000, 'deposit fee shown before Pay';
  c := public.booking_checkout(bk.view_token);
  assert (c ->> 'total_kobo')::int = bk.deposit_kobo + 100000 and (c ->> 'tikka_kobo')::int = 100000, 'deposit: ' || c::text;
  r := public.complete_booking_deposit('bk_' || bk.view_token || '_x1', bk.deposit_kobo, 30000, 'tolu@example.com');
  assert r ->> 'kind' = 'wrong_amount', 'deposit without the fee: ' || r::text;
  r := public.complete_booking_deposit('bk_' || bk.view_token || '_x1', bk.deposit_kobo + 100000, 41500, 'tolu@example.com');
  assert r ->> 'kind' = 'paid', 'deposit paid: ' || r::text;
  select * into bk from public.bookings where id = bk.id;
  assert bk.deposit_paid_kobo = bk.deposit_kobo and bk.deposit_tikka_kobo = 100000 and bk.status = 'booked', 'deposit recorded: ' || row_to_json(bk)::text;
end $$;

-- Switched off: everything goes back to the old 1% at once.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c108-000000000002","role":"authenticated"}', true);
do $$
declare s jsonb := public.admin_set_customer_fee(false);
begin
  assert not (s ->> 'on')::boolean, 'off: ' || s::text;
end $$;
reset role;
do $$
declare c jsonb := public.pay_link_checkout('custfeebig');
begin
  assert (c ->> 'customer_fee_kobo')::int = 0 and (c ->> 'total_kobo')::int = 30000000, 'off again: ' || c::text;
  assert (select customer_fee_kobo from public.pay_links where token = 'custfeebig') is null, 'the link forgets the fee';
end $$;

-- Nobody outside the server reads the switch or the sums.
set local role anon;
do $$
begin
  begin
    perform public.customer_fee_state();
    assert false, 'anon can''t read the switch';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
