-- A percent deposit on a big price is worked out without overflowing int (30% of ₦5,000,000, and
-- 100% of ₦1,000,000).
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c102-000000000001', 'owner102@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c102-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Big Prices', 'bigprices102', 'BP', 'Photography', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Wedding","price_kobo":100000,"price_kind":"fixed","minutes":480}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 1, 0, 30, '{}');
reset role;

insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
update public.business_services set price_kobo = 500000000 where id = (select v from t where k = 'svc');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 30 where business_id = (select v from t where k = 'biz');

do $$
begin
  assert private.deposit_wanted((select v from t where k = 'biz'), (select v from t where k = 'svc')) = 150000000,
    '30% of ₦5,000,000 is ₦1,500,000';
  assert private.deposit_for((select v from t where k = 'biz'), (select v from t where k = 'svc'), 'test') = 0,
    'no account yet, so no deposit, and no overflow';
end $$;

update public.business_services set price_kobo = 100000000 where id = (select v from t where k = 'svc');
update public.booking_settings set deposit_percent = 100 where business_id = (select v from t where k = 'biz');
do $$
begin
  assert private.deposit_wanted((select v from t where k = 'biz'), (select v from t where k = 'svc')) = 100000000,
    '100% of ₦1,000,000';
end $$;

rollback;
