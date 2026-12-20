-- The owner's wedding deposit (20261231620000_event_deposit.sql): event days take 50% until the
-- owner picks another (20 to 100), only the owner can set it, other services keep the business's
-- deposit, and get_booking_setup() shows it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c159-000000000001', 'owner159@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c159-000000000002', 'staff159@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c159-000000000003', 'admin159@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c159-000000000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c159-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Bridal Glam', 'bridal159', 'BG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[
  {"name":"Soft glam","price_kobo":2000000,"price_kind":"fixed","minutes":60},
  {"name":"Bridal makeup","price_kobo":20000000,"price_kind":"fixed","minutes":180,"event_day":true}
]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 1, 0, 92, '{}');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c159-000000000002', 'staff');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 30 where business_id = (select v from t where k = 'biz');

-- A way to pay: ID approved, an account with a test-mode Paystack subaccount.
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status)
values ((select v from t where k = 'biz'), 'nin', 'Ronke Ade', '00000000-0000-4000-c159-000000000001/kyc/id.webp', 'no', 'submitted');
select public.save_payout_account((select v from t where k = 'biz'), '00000000-0000-4000-c159-000000000001', '50515', 'Moniepoint', '8123456789', 'RONKE ADE', 'ACCT_ev159', 'test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c159-000000000003","role":"authenticated"}', true);
select public.admin_review_kyc((select v from t where k = 'biz'), true, null, 50000000);
reset role;

create function pg_temp.dep(p_name text, p_total bigint) returns int language sql as $$
  select private.deposit_on((select v from t where k = 'biz'), s, p_total, 'test')
  from public.business_services s where s.business_id = (select v from t where k = 'biz') and s.name = p_name
$$;

do $$
begin
  assert private.pay_route((select v from t where k = 'biz'), 'test') is not null, 'a way to pay';
  assert pg_temp.dep('Bridal makeup', 20000000) = 10000000, '50% by default';
  assert pg_temp.dep('Soft glam', 2000000) = 600000, 'other services: the business''s 30%';
end $$;

-- Staff can't set it; the owner can, within 20 to 100.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c159-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.set_event_deposit((select v from t where k = 'biz'), 70);
    assert false, 'staff can''t set the wedding deposit';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c159-000000000001","role":"authenticated"}', true);
do $$
begin
  assert public.set_event_deposit((select v from t where k = 'biz'), 10) ->> 'kind' = 'bad_percent', 'at least 20';
  assert public.set_event_deposit((select v from t where k = 'biz'), 101) ->> 'kind' = 'bad_percent', 'at most 100';
  assert public.set_event_deposit((select v from t where k = 'biz'), 70) ->> 'kind' = 'saved', 'saved';
  assert (public.get_booking_setup((select v from t where k = 'biz')) -> 'deposit' ->> 'event_percent')::int = 70, 'shown to the owner';
end $$;
reset role;

do $$
begin
  assert pg_temp.dep('Bridal makeup', 20000000) = 14000000, '70% now';
  assert pg_temp.dep('Soft glam', 2000000) = 600000, 'other services unchanged';
end $$;

-- The full price, capped by the business's maximum (₦500,000 here).
update public.booking_settings set event_deposit_percent = 100 where business_id = (select v from t where k = 'biz');
do $$
begin
  assert pg_temp.dep('Bridal makeup', 20000000) = 20000000, 'the full price';
  assert pg_temp.dep('Bridal makeup', 80000000) = 50000000, 'never above the maximum';
end $$;

rollback;
