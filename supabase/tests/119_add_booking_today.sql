-- Add booking on Today (20261231200000_add_booking_today.sql): "Something else" books with its own name
-- and price and no service; bad ones are refused; a walk-in ("They're here now") goes in even with
-- bookings paused, can be marked Arrived straight away; a time later still needs bookings on.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c119-000000000001', 'owner119@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c119-000000000002', 'other119@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c119-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Walk In', 'walkin119', 'WI', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Pedicure","price_kobo":800000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 60, '{}');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
  bk uuid;
begin
  -- Something else, for later.
  r := public.add_booking(biz, null, date_trunc('hour', now()) + interval '2 days', 'Miriam', '+2348011900001', true, null, null,
                          '{"name":"Hair oil","price_kobo":350000}');
  assert r ->> 'kind' = 'booked', 'something else booked: ' || r::text;
  bk := (r ->> 'id')::uuid;
  assert (r ->> 'total_kobo')::int = 350000, 'its own price';
  insert into t values ('other_bk', bk);

  -- Refused: no words, no price, a negative price, nothing at all.
  assert public.add_booking(biz, null, date_trunc('hour', now()) + interval '2 days', 'Ada', '+2348011900002', true, null, null, '{"name":"x","price_kobo":100}') ->> 'kind' = 'bad_item', 'too short';
  assert public.add_booking(biz, null, date_trunc('hour', now()) + interval '2 days', 'Ada', '+2348011900002', true, null, null, '{"name":"Oil"}') ->> 'kind' = 'bad_item', 'no price';
  assert public.add_booking(biz, null, date_trunc('hour', now()) + interval '2 days', 'Ada', '+2348011900002', true, null, null, '{"name":"Oil","price_kobo":-5}') ->> 'kind' = 'bad_item', 'negative';
  assert public.add_booking(biz, null, date_trunc('hour', now()) + interval '2 days', 'Ada', '+2348011900002', true) ->> 'kind' = 'bad_item', 'nothing';

  -- Bookings paused: a walk-in now still goes in and is marked Arrived; a later time doesn't.
  perform public.save_booking_settings(biz, false, 2, 0, 60, '{}');
  r := public.add_booking(biz, (select id from public.business_services where business_id = biz), now(), 'Bisi', '+2348011900003', true);
  assert r ->> 'kind' = 'booked', 'walk-in with bookings paused: ' || r::text;
  insert into t values ('walk', (r ->> 'id')::uuid);
  assert public.mark_booking(biz, (r ->> 'id')::uuid, 'arrived') ->> 'kind' = 'arrived', 'marked arrived straight away';
  assert public.add_booking(biz, (select id from public.business_services where business_id = biz), date_trunc('hour', now()) + interval '2 days', 'Bisi', '+2348011900003', true) ->> 'kind' = 'off', 'later needs bookings on';
  -- A walk-in can be something else too.
  r := public.add_booking(biz, null, now(), 'Tolu', '+2348011900004', true, null, null, '{"name":"Lash glue","price_kobo":250000,"minutes":15}');
  assert r ->> 'kind' = 'booked', 'something else walk-in: ' || r::text;
end $$;
reset role;

do $$
begin
  assert (select service_id is null and service_name = 'Hair oil' and price_kobo = 350000 and price_kind = 'fixed' and minutes = 60 and source = 'owner'
          from public.bookings where id = (select v from t where k = 'other_bk')), 'something else kept on the booking';
  assert (select status = 'arrived' and price_kobo = 800000 from public.bookings where id = (select v from t where k = 'walk')), 'walk-in arrived with the service price';
  assert (select count(*) from public.leads where business_id = (select v from t where k = 'biz')) = 3, 'each number is a lead';
end $$;

-- Another owner can't add to this business.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c119-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.add_booking((select v from t where k = 'biz'), null, now(), 'Eve', '+2348011900009', true, null, null, '{"name":"Oil","price_kobo":100}');
  raise exception 'should not get here';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
