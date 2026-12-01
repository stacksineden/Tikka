-- No-show protection: a number with 2 missed bookings (last 12 months, since forgiven) pays the
-- full price to book again; everyone else pays the normal deposit; the owner can switch it off,
-- change the number or forgive a customer; the price with a number is server only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c103-000000000001', 'owner103@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c103-000000000002', 'staff103@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c103-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Missed', 'missed103', 'MS', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Braids","price_kobo":2000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 92, '{}');
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c103-000000000002', 'staff');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

-- Payments ready, a 30% deposit that doesn't count towards the bill.
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Ada Obi', '00000000-0000-4000-c103-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.businesses set verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 5000000);
select public.save_payout((select v from t where k = 'biz'), '00000000-0000-4000-c103-000000000001', '033', 'UBA', '9526', 'ADA OBI', 'ACCT_missed103', 'test');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 30, deposit_counts = false where business_id = (select v from t where k = 'biz');

-- Two missed bookings for +2348030000001 (one 13 months ago, which doesn't count), one for ...02.
insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token, status)
select (select v from t where k = 'biz'), (select v from t where k = 'svc'), 'Braids', 120, s, s + interval '2 hours', 'Bisi', p, 'page',
       'BK-QQQQ' || (array['AA','AC','AD','AE'])[n], md5('t103' || n), 'no_show'
from (values (1, '+2348030000001', now() - interval '10 days'),
             (2, '+2348030000001', now() - interval '40 days'),
             (3, '+2348030000002', now() - interval '5 days'),
             (4, '+2348030000002', now() - interval '13 months')) x(n, p, s);

create function pg_temp.at(p_days int) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days) + '10:00'::time) at time zone 'Africa/Lagos';
$$;
grant execute on function pg_temp.at(int) to anon, authenticated, service_role;

set local role service_role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  svc uuid := (select v from t where k = 'svc');
  p jsonb;
  r jsonb;
  b public.bookings;
begin
  p := public.price_booking(biz, svc, '{}', 'test', '+2348030000001');
  assert (p ->> 'deposit_kobo')::int = 2000000 and (p ->> 'full')::boolean and (p ->> 'deposit_counts')::boolean, '2 missed: pays in full: ' || p::text;
  p := public.price_booking(biz, svc, '{}', 'test', '+2348030000002');
  assert (p ->> 'deposit_kobo')::int = 600000 and not (p ->> 'full')::boolean, 'one missed in 12 months: the normal 30%: ' || p::text;
  p := public.price_booking(biz, svc, '{}', 'test', null);
  assert (p ->> 'deposit_kobo')::int = 600000 and not (p ->> 'full')::boolean, 'no number yet: the normal deposit';
  p := public.price_booking(biz, svc, '{}', 'test');
  assert (p ->> 'deposit_kobo')::int = 600000, 'the 4-argument price stays the normal deposit';

  r := public.book_time_v2(biz, svc, pg_temp.at(3), 'Bisi', '+2348030000001', '{}', null, null, null, false, null, 'test', 'bisi@example.com');
  assert r ->> 'kind' = 'pay' and (r ->> 'deposit_kobo')::int = 2000000 and (r ->> 'full')::boolean, 'booked: full price held: ' || r::text;
  select * into b from public.bookings where id = (r ->> 'id')::uuid;
  assert b.deposit_kobo = 2000000 and b.deposit_counts, 'a full payment counts towards the bill';

  r := public.book_time_v2(biz, svc, pg_temp.at(4), 'Tobi', '+2348030000009', '{}', null, null, null, false, null, 'test', 'tobi@example.com');
  assert r ->> 'kind' = 'pay' and (r ->> 'deposit_kobo')::int = 600000 and not (r ->> 'full')::boolean, 'everyone else: 30%: ' || r::text;
  assert not (select deposit_counts from public.bookings where id = (r ->> 'id')::uuid), 'the owner''s "on top of the bill" stays';

  -- Above the business's maximum per payment: capped, still more than the deposit.
  update public.business_payments set max_kobo = 1500000 where business_id = biz;
  p := public.price_booking(biz, svc, '{}', 'test', '+2348030000001');
  assert (p ->> 'deposit_kobo')::int = 1500000 and (p ->> 'full')::boolean, 'capped at the maximum: ' || p::text;
  update public.business_payments set max_kobo = 5000000 where business_id = biz;

  -- No live account: nothing online, rule or not.
  p := public.price_booking(biz, svc, '{}', 'live', '+2348030000001');
  assert (p ->> 'deposit_kobo')::int = 0, 'no account of this mode: nothing';
end $$;
reset role;

-- The owner: the rule, a customer's status, forgiving, switching off, the number.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c103-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  s jsonb;
begin
  s := public.get_no_show_rule(biz);
  assert (s ->> 'on')::boolean and (s ->> 'limit')::int = 2, 'on by default, 2: ' || s::text;
  s := public.no_show_status(biz, '+2348030000001');
  assert (s ->> 'count')::int = 2 and (s ->> 'pays_in_full')::boolean, 'status: ' || s::text;

  assert public.set_no_show_rule(biz, true, 1) = 'saved', 'limit 1';
  assert (public.no_show_status(biz, '+2348030000002') ->> 'pays_in_full')::boolean, 'one missed is enough at 1';
  assert public.set_no_show_rule(biz, true, 9) = 'bad_limit', '1 to 5';
  assert public.set_no_show_rule(biz, true, 2) = 'saved', 'back to 2';

  assert public.forgive_no_shows(biz, '+2348030000001') = 'saved', 'forgiven';
  s := public.no_show_status(biz, '+2348030000001');
  assert (s ->> 'count')::int = 0 and not (s ->> 'pays_in_full')::boolean and s ->> 'forgiven_at' is not null, 'forgiven: ' || s::text;
  assert public.forgive_no_shows(biz, '0803') = 'bad_phone', 'a real number';

  assert public.set_no_show_rule(biz, false, 2) = 'saved', 'switched off';
end $$;
reset role;

set local role service_role;
do $$
begin
  assert (select count(*) from public.bookings where business_id = (select v from t where k = 'biz') and phone = '+2348030000001' and status = 'no_show') = 2, 'forgiving keeps the history';
  -- Switched off: even a number with missed bookings pays the normal deposit.
  update public.no_show_forgiven set forgiven_at = now() - interval '2 years';
  assert (public.price_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'), '{}', 'test', '+2348030000001') ->> 'deposit_kobo')::int = 600000, 'rule off: normal deposit';
end $$;
reset role;

-- Staff and strangers: none of it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c103-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.no_show_status((select v from t where k = 'biz'), '+2348030000001');
    assert false, 'staff never see a customer''s missed bookings';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.forgive_no_shows((select v from t where k = 'biz'), '+2348030000001');
    assert false, 'staff never forgive';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.price_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'), '{}', 'test', '+2348030000001');
    assert false, 'the price with a number is server only';
  exception when insufficient_privilege then null;
  end;
  assert not exists (select 1 from public.no_show_forgiven), 'the table is closed (row level security, no policies)';
end $$;
reset role;

rollback;
