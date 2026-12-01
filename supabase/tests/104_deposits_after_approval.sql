-- Deposits start the moment Tikka approves the owner's ID: the owner picks 30% in setup (saved
-- before any approval), customers pay nothing until the ID is approved and the bank account is in,
-- then the next booking asks for 30% with no further steps. The moment is recorded once (for the
-- push and the Today card), whichever of approval and bank account comes last.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c104-000000000001', 'owner104@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c104-000000000002', 'admin104@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c104-000000000003', 'owner104b@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c104-000000000002';
insert into storage.objects (bucket_id, name) values
  ('kyc', '00000000-0000-4000-c104-000000000001/kyc/id.webp'),
  ('kyc', '00000000-0000-4000-c104-000000000003/kyc/id.webp');

-- Setup: page live (booking settings made), then "How much deposit?" → 30%, counts towards the bill.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c104-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Approved', 'approved104', 'AP', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Braids","price_kobo":2000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 92, '{}');
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');
do $$
begin
  assert public.save_deposit_settings((select v from t where k = 'biz'), 'percent', 30, null, true, '{}') ->> 'kind' = 'saved', 'saved in setup, before any approval';
  assert public.submit_kyc((select v from t where k = 'biz'), 'nin', 'Ada Obi', '00000000-0000-4000-c104-000000000001/kyc/id.webp', 'no', null, null) ->> 'kind' = 'submitted', 'ID sent';
  assert public.deposit_live_notice((select v from t where k = 'biz')) is null, 'no card yet';
end $$;
reset role;
-- The bank account (allowed once the ID is sent; save_payout() is server only).
select public.save_payout((select v from t where k = 'biz'), '00000000-0000-4000-c104-000000000001', '033', 'UBA', '9526', 'ADA OBI', 'ACCT_appr104', 'test');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

create function pg_temp.at(p_days int) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days) + '10:00'::time) at time zone 'Africa/Lagos';
$$;
grant execute on function pg_temp.at(int) to anon, authenticated, service_role;

-- Waiting for approval: customers book without paying.
set local role service_role;
do $$
declare r jsonb;
begin
  assert (public.price_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'), '{}', 'test') ->> 'deposit_kobo')::int = 0, 'nothing before approval';
  r := public.book_time_v2((select v from t where k = 'biz'), (select v from t where k = 'svc'), pg_temp.at(2), 'Tolu', '+2348030000011', '{}', null, null, null, false, null, 'test', null);
  assert r ->> 'kind' = 'booked', 'booked without a deposit: ' || r::text;
  assert not public.note_deposits_live((select v from t where k = 'biz')), 'not live yet';
end $$;
reset role;

-- Tikka approves.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c104-000000000002","role":"authenticated"}', true);
insert into res select 'approve', public.admin_review_kyc((select v from t where k = 'biz'), true, null, 5000000);
reset role;

set local role service_role;
do $$
declare r jsonb := (select v from res where k = 'approve');
begin
  assert r ->> 'kind' = 'approved' and (r ->> 'deposits_live')::boolean, 'approved, deposits live: ' || r::text;
  assert not public.note_deposits_live((select v from t where k = 'biz')), 'recorded once';
  assert public.deposits_live_alert((select v from t where k = 'biz')) ->> 'business_name' = 'Approved'
     and (public.deposits_live_alert((select v from t where k = 'biz')) ->> 'percent')::int = 30, 'the push knows the deposit';
  r := public.book_time_v2((select v from t where k = 'biz'), (select v from t where k = 'svc'), pg_temp.at(3), 'Bisi', '+2348030000012', '{}', null, null, null, false, null, 'test', 'bisi@example.com');
  assert r ->> 'kind' = 'pay' and (r ->> 'deposit_kobo')::int = 600000, 'the next booking asks for 30%: ' || r::text;
end $$;
reset role;

-- The owner's Today card, until they close it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c104-000000000001","role":"authenticated"}', true);
do $$
declare n jsonb := public.deposit_live_notice((select v from t where k = 'biz'));
begin
  assert n is not null and n ->> 'mode' = 'percent' and (n ->> 'percent')::int = 30, 'the card: ' || coalesce(n::text, 'null');
  perform public.seen_deposit_live((select v from t where k = 'biz'));
  assert public.deposit_live_notice((select v from t where k = 'biz')) is null, 'closed for good';
end $$;
reset role;

-- A second business: approved first, bank account after. Live when the account comes in.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c104-000000000003","role":"authenticated"}', true);
insert into t select 'biz2', public.create_business('Bank Later', 'banklater104', 'BL', 'Beauty', 'Lagos', 'Lagos', 'Ikeja', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz2'), true, 1, 0, 92, '{}');
select public.save_deposit_settings((select v from t where k = 'biz2'), 'fixed', null, 500000, true, '{}');
select public.submit_kyc((select v from t where k = 'biz2'), 'nin', 'Ola Ade', '00000000-0000-4000-c104-000000000003/kyc/id.webp', 'no', null, null);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c104-000000000002","role":"authenticated"}', true);
insert into res select 'approve2', public.admin_review_kyc((select v from t where k = 'biz2'), true, null, 5000000);
reset role;
select public.save_payout((select v from t where k = 'biz2'), '00000000-0000-4000-c104-000000000003', '033', 'UBA', '1111', 'OLA ADE', 'ACCT_later104', 'test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c104-000000000003","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.note_deposits_live((select v from t where k = 'biz2'));
    assert false, 'owners can''t mark it themselves';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set local role service_role;
do $$
begin
  assert not ((select v from res where k = 'approve2') ->> 'deposits_live')::boolean, 'no bank account at approval: not live yet';
  assert public.note_deposits_live((select v from t where k = 'biz2')), 'live once the account is in';
  assert not public.note_deposits_live((select v from t where k = 'biz2')), 'once';
end $$;
reset role;

rollback;
