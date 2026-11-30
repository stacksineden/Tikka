-- The admin day log: admins only, and it shows the day's bookings, sales, payments and pay links.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c096-000000000001', 'owner96@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c096-000000000002', 'admin96@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c096-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c096-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Day Log', 'daylog96', 'DL', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Facial","price_kobo":1000000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
select public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'), date_trunc('hour', now()) + interval '1 hour', 'Ada', '+2348096000001', true);
select public.record_sale((select v from t where k = 'biz'), 'Dammy', 'Photos', 1600000, 1200000, 'transfer', null, '+2348096005703');

-- The owner can't read it.
do $$
begin
  begin
    perform public.admin_day_log((select v from t where k = 'biz'), (now() at time zone 'Africa/Lagos')::date);
    raise exception 'an owner read the admin day log';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c096-000000000002","role":"authenticated"}', true);
do $$
declare
  r jsonb := public.admin_day_log((select v from t where k = 'biz'), (now() at time zone 'Africa/Lagos')::date);
begin
  assert r -> 'business' ->> 'name' = 'Day Log', 'the business';
  assert exists (select 1 from jsonb_array_elements(r -> 'events') e where e ->> 'kind' = 'booking_made' and e ->> 'name' = 'Ada'), 'the booking';
  assert exists (select 1 from jsonb_array_elements(r -> 'events') e where e ->> 'kind' = 'sale_made' and (e ->> 'kobo')::int = 1600000), 'the sale';
  assert exists (select 1 from jsonb_array_elements(r -> 'events') e where e ->> 'kind' = 'payment' and e ->> 'method' = 'transfer'), 'the payment';
  assert (r -> 'owed' -> 0 ->> 'owed_kobo')::int = 400000, '₦4,000 still owed';
  assert (select e ->> 'phone' from jsonb_array_elements(r -> 'events') e where e ->> 'kind' = 'sale_made') = '5703', 'only the last 4 digits';
end $$;
reset role;

rollback;
