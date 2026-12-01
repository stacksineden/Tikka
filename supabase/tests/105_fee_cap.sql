-- Tikka's 1% stops at ₦8,000 a month per business: payment links and deposits share the cap, last
-- month and the other Paystack mode don't count, the checkout charges the capped share and the
-- payment records exactly that, and only the owner sees where they are.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c105-000000000001', 'owner105@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c105-000000000002', 'staff105@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c105-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Fee Cap', 'feecap105', 'FC', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Braids","price_kobo":5000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 92, '{}');
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c105-000000000002', 'staff');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Ada Obi', '00000000-0000-4000-c105-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.businesses set verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 50000000);
select public.save_payout((select v from t where k = 'biz'), '00000000-0000-4000-c105-000000000001', '033', 'UBA', '9526', 'ADA OBI', 'ACCT_feecap105', 'test');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 50 where business_id = (select v from t where k = 'biz');

-- Fees already taken: ₦7,900 this month (test mode), plus some that don't count.
insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode, status, paid_kobo, tikka_kobo, paid_at)
select (select v from t where k = 'biz'), tok, amt, 'Earlier', 'ACCT_feecap105', mode, 'paid', amt, fee, at
from (values ('feecapaaa1', 39000000, 390000, 'test', now()),
             ('feecapaaa2', 40000000, 400000, 'test', now()),
             ('feecapaaa3', 50000000, 500000, 'test', now() - interval '40 days'),
             ('feecapaaa4', 50000000, 500000, 'live', now())) x(tok, amt, fee, mode, at);
insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode)
values ((select v from t where k = 'biz'), 'feecapopen', 2000000, 'Braids balance', 'ACCT_feecap105', 'test'),
       ((select v from t where k = 'biz'), 'feecapnext', 1000000, 'Lashes', 'ACCT_feecap105', 'test');

create function pg_temp.at(p_days int) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days) + '10:00'::time) at time zone 'Africa/Lagos';
$$;
grant execute on function pg_temp.at(int) to anon, authenticated, service_role;

-- As the server (the private sums are checked directly).
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  c jsonb;
  r jsonb;
  bk public.bookings;
begin
  assert private.tikka_taken(biz, 'test') = 790000, 'this month, test mode only: ' || private.tikka_taken(biz, 'test');

  -- ₦20,000 link: 1% is ₦200, but only ₦100 is left under the cap.
  c := public.pay_link_checkout('feecapopen');
  assert (c ->> 'tikka_kobo')::int = 10000, 'capped share: ' || c::text;
  r := public.complete_pay_link('pl_feecapopen_x1', 2000000, 40000, 'x@y.z');
  assert r ->> 'kind' = 'paid', 'paid: ' || r::text;
  assert (select tikka_kobo from public.pay_links where token = 'feecapopen') = 10000, 'records what the checkout charged';
  assert private.tikka_taken(biz, 'test') = 800000, 'at the cap';

  -- At the cap: nothing more this month, for links or deposits.
  c := public.pay_link_checkout('feecapnext');
  assert (c ->> 'tikka_kobo')::int = 0, 'nothing once the cap is reached: ' || c::text;
  r := public.book_time_v2(biz, (select v from t where k = 'svc'), pg_temp.at(2), 'Tolu', '+2348030000021', '{}', null, null, null, false, null, 'test', 'tolu@example.com');
  assert r ->> 'kind' = 'pay', 'held: ' || r::text;
  select * into bk from public.bookings where id = (r ->> 'id')::uuid;
  c := public.booking_checkout(bk.view_token);
  assert (c ->> 'tikka_kobo')::int = 0, 'deposit share capped too: ' || c::text;
  r := public.complete_booking_deposit('bk_' || bk.view_token || '_x1', bk.deposit_kobo, 30000, 'tolu@example.com');
  assert r ->> 'kind' = 'paid', 'deposit paid: ' || r::text;
  assert (select deposit_tikka_kobo from public.bookings where id = bk.id) = 0, 'deposit records 0';

  -- The live account has its own month.
  assert private.tikka_share_for(biz, 2000000, 'live') = 20000, 'live: full 1% (₦5,000 taken of ₦8,000)';
  -- A payment completed without a checkout keeps the plain 1%.
  assert private.tikka_share(1000000) = 10000, '1% unchanged';
end $$;

-- The owner sees where they are; staff don't.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c105-000000000001","role":"authenticated"}', true);
do $$
declare s jsonb := public.fee_cap_state((select v from t where k = 'biz'), 'test');
begin
  assert (s ->> 'cap_kobo')::int = 800000 and (s ->> 'taken_kobo')::int = 800000, 'owner: ' || s::text;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c105-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.fee_cap_state((select v from t where k = 'biz'), 'test');
    assert false, 'staff never see money';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
