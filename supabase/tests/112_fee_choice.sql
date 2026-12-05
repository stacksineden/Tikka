-- The fee, December 2026 (20261231100000): 3%, at least ₦200, at most ₦2,500; the owner chooses who
-- pays it (the business until they choose); links and bookings keep the rule they were made with;
-- older rows keep the old rules; Money's owner_fee_kobo is what came out of the business's money.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c112-000000000001', 'owner112@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c112-000000000002', 'admin112@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c112-000000000003', 'other112@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c112-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c112-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Fee Choice', 'feechoice112', 'FC', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Braids","price_kobo":4000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 92, '{}');
reset role;
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Ada Obi', '00000000-0000-4000-c112-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.businesses set verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 100000000);
select public.save_payout((select v from t where k = 'biz'), '00000000-0000-4000-c112-000000000001', '033', 'UBA', '9526', 'ADA OBI', 'ACCT_feechoice112', 'test');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 50 where business_id = (select v from t where k = 'biz');

create function pg_temp.at(p_days int) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days) + '10:00'::time) at time zone 'Africa/Lagos';
$$;
grant execute on function pg_temp.at(int) to anon, authenticated, service_role;

-- The sums.
do $$
begin
  assert private.tikka_fee_kobo(0) = 0, 'nothing on nothing';
  assert private.tikka_fee_kobo(200000) = 20000, '₦2,000 → ₦200 (3% is ₦60)';
  assert private.tikka_fee_kobo(500000) = 20000, '₦5,000 → ₦200 (3% is ₦150)';
  assert private.tikka_fee_kobo(1000000) = 30000, '₦10,000 → ₦300';
  assert private.tikka_fee_kobo(1001700) = 30100, '₦10,017 → ₦301 (₦300.51 rounds up)';
  assert private.tikka_fee_kobo(5000000) = 150000, '₦50,000 → ₦1,500';
  assert private.tikka_fee_kobo(10000000) = 250000, '₦100,000 → ₦2,500 (the most)';
end $$;

-- Before the switch: a link carries no choice and keeps the old rules.
insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode)
values ((select v from t where k = 'biz'), 'fcbefore01', 1000000, 'Before', 'ACCT_feechoice112', 'test');
do $$
begin
  assert (select fee_payer from public.pay_links where token = 'fcbefore01') is null, 'no choice before the switch';
end $$;

-- Owners only set their own choice; admins only switch it on.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c112-000000000003","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.set_fee_payer((select v from t where k = 'biz'), 'customer');
    assert false, 'someone else can''t choose';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_set_fee_choice(true);
    assert false, 'non-admins can''t switch it';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c112-000000000002","role":"authenticated"}', true);
do $$
declare s jsonb := public.admin_set_fee_choice(true);
begin
  assert (s ->> 'choice_on')::boolean, 'on: ' || s::text;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c112-000000000001","role":"authenticated"}', true);
do $$
declare s jsonb := public.get_fee_payer((select v from t where k = 'biz'));
begin
  assert s ->> 'fee_payer' = 'business' and not (s ->> 'chosen')::boolean and (s ->> 'live')::boolean, 'business pays until chosen: ' || s::text;
end $$;
reset role;
update public.customer_fee_switch set choice_from = now() - interval '1 minute';

-- Not chosen yet: the business pays. The customer pays ₦10,000; the business receives ₦9,700.
insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode)
values ((select v from t where k = 'biz'), 'fcbizpays1', 1000000, 'Balance', 'ACCT_feechoice112', 'test');

do $$
declare
  c jsonb;
  r jsonb;
begin
  assert (select fee_payer from public.pay_links where token = 'fcbizpays1') = 'business', 'stamped: business';
  assert public.customer_fee_for('pay_link', 'fcbizpays1') = 0, 'nothing shown on top';
  c := public.pay_link_checkout('fcbizpays1');
  assert (c ->> 'total_kobo')::int = 1000000 and (c ->> 'tikka_kobo')::int = 30000 and c ->> 'bearer' = 'account'
     and (c ->> 'owner_gets_kobo')::int = 970000, 'business pays: ' || c::text;
  r := public.complete_pay_link('pl_fcbizpays1_x1', 1000000, 25000, 'x@y.z');
  assert r ->> 'kind' = 'paid', 'paid: ' || r::text;
  assert (select tikka_kobo from public.pay_links where token = 'fcbizpays1') = 30000, 'Tikka''s share is the fee';
  assert (select sp.kobo from public.sale_payments sp join public.pay_links p on p.sale_id = sp.sale_id where p.token = 'fcbizpays1') = 1000000, 'the bill is settled by the price';

  -- The link made before the switch still uses the old rules (the 5% switch is off: the old 1%).
  c := public.pay_link_checkout('fcbefore01');
  assert (c ->> 'total_kobo')::int = 1000000 and c ->> 'bearer' = 'subaccount', 'before stays old: ' || c::text;
end $$;

-- The owner picks "My customer pays the fee": the customer pays ₦10,300; the business receives ₦10,000.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c112-000000000001","role":"authenticated"}', true);
do $$
declare s jsonb := public.set_fee_payer((select v from t where k = 'biz'), 'customer');
begin
  assert s ->> 'fee_payer' = 'customer' and (s ->> 'chosen')::boolean, 'chosen: ' || s::text;
end $$;
reset role;
insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode)
values ((select v from t where k = 'biz'), 'fccustpay1', 1000000, 'Balance', 'ACCT_feechoice112', 'test');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  c jsonb;
  r jsonb;
  bk public.bookings;
begin
  assert public.customer_fee_for('pay_link', 'fccustpay1') = 30000, 'shown before Pay';
  c := public.pay_link_checkout('fccustpay1');
  assert (c ->> 'total_kobo')::int = 1030000 and (c ->> 'tikka_kobo')::int = 30000 and c ->> 'bearer' = 'account'
     and (c ->> 'owner_gets_kobo')::int = 1000000, 'customer pays: ' || c::text;
  r := public.complete_pay_link('pl_fccustpay1_x1', 1000000, 25000, 'x@y.z');
  assert r ->> 'kind' = 'wrong_amount', 'the price alone isn''t enough: ' || r::text;
  r := public.complete_pay_link('pl_fccustpay1_x1', 1030000, 25000, 'x@y.z');
  assert r ->> 'kind' = 'paid', 'paid: ' || r::text;

  -- The link the business paid on keeps its rule after the owner changed the choice.
  assert (select fee_payer from public.pay_links where token = 'fcbizpays1') = 'business', 'old link keeps its rule';

  -- The booking sheet shows the fee before the booking exists.
  assert public.deposit_fee_preview(biz, 2000000) = 60000, 'preview: ₦20,000 deposit → ₦600';

  -- A deposit: ₦20,000 (50% of ₦40,000) + ₦600.
  r := public.book_time_v2(biz, (select v from t where k = 'svc'), pg_temp.at(2), 'Tolu', '+2348030000112', '{}', null, null, null, false, null, 'test', 'tolu@example.com');
  assert r ->> 'kind' = 'pay', 'held: ' || r::text;
  select * into bk from public.bookings where id = (r ->> 'id')::uuid;
  assert bk.deposit_fee_payer = 'customer', 'booking stamped: customer';
  c := public.booking_checkout(bk.view_token);
  assert (c ->> 'total_kobo')::int = bk.deposit_kobo + 60000 and (c ->> 'tikka_kobo')::int = 60000 and c ->> 'bearer' = 'account', 'deposit: ' || c::text;
  r := public.complete_booking_deposit('bk_' || bk.view_token || '_x1', bk.deposit_kobo + 60000, 40000, 'tolu@example.com');
  assert r ->> 'kind' = 'paid', 'deposit paid: ' || r::text;
  select * into bk from public.bookings where id = bk.id;
  assert bk.deposit_paid_kobo = bk.deposit_kobo and bk.deposit_tikka_kobo = 60000, 'deposit recorded: ' || row_to_json(bk)::text;
end $$;

-- Money: what came out of the business's money.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c112-000000000001","role":"authenticated"}', true);
do $$
declare
  links jsonb := public.get_pay_links((select v from t where k = 'biz'));
  deps jsonb := public.get_deposits((select v from t where k = 'biz'));
begin
  assert (select (l ->> 'owner_fee_kobo')::int from jsonb_array_elements(links) l where l ->> 'token' = 'fcbizpays1') = 30000, 'business paid the ₦300';
  assert (select (l ->> 'owner_fee_kobo')::int from jsonb_array_elements(links) l where l ->> 'token' = 'fccustpay1') = 0, 'customer paid it: nothing off';
  assert (select (d ->> 'owner_fee_kobo')::int from jsonb_array_elements(deps) d limit 1) = 0, 'deposit: customer paid it';
end $$;
reset role;

-- Nobody outside the server reads the preview.
set local role anon;
do $$
begin
  begin
    perform public.deposit_fee_preview((select v from t where k = 'biz'), 100000);
    assert false, 'anon can''t read the preview';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
