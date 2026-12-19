-- Whole-day bookings a year ahead: a service booked as a whole day can start up to 365 days ahead
-- whatever "how far ahead" says, normal appointments keep the setting; the waitlist follows, and a
-- full event day on a closed weekday can still be waitlisted.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c158-000000000001', 'owner158@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c158-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Far Glam', 'farglam158', 'FG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[
  {"name":"Soft glam","price_kobo":2500000,"price_kind":"fixed","minutes":90},
  {"name":"Bridal makeup","price_kobo":15000000,"price_kind":"fixed","minutes":180,"event_day":true}
]');
-- 30 days ahead for normal appointments.
select public.save_booking_settings((select v from t where k = 'biz'), true, 1, 60, 30, '{}');
reset role;
insert into t select 'glam', id from public.business_services where business_id = (select v from t where k = 'biz') and name = 'Soft glam';
insert into t select 'bridal', id from public.business_services where business_id = (select v from t where k = 'biz') and name = 'Bridal makeup';
-- Open every day but Sunday.
update public.businesses set hours = '{"weekdays":{"open":true,"from":"09:00","to":"18:00"},"saturday":{"open":true,"from":"09:00","to":"18:00"},"sunday":{"open":false,"from":"09:00","to":"18:00"}}'
where id = (select v from t where k = 'biz');

create function pg_temp.at(p_days int, p_hm text) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days)::text || ' ' || p_hm)::timestamp at time zone 'Africa/Lagos'
$$;
-- The next Sunday at least p_days from today.
create function pg_temp.sunday_after(p_days int) returns date language sql as $$
  select d + ((7 - extract(dow from d)::int) % 7) from (select (now() at time zone 'Africa/Lagos')::date + p_days as d) x
$$;
grant execute on function pg_temp.at(int, text), pg_temp.sunday_after(int) to service_role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  -- Normal appointments keep the setting.
  assert private.choice_problem(biz, pg_temp.at(40, '10:00'), 90, 0, false, null) = 'too_far', 'soft glam: 30 days';
  -- Whole days go a year ahead, never further.
  assert coalesce(private.choice_problem(biz, pg_temp.at(300, '06:00'), 180, 0, true, null), 'ok') = 'ok', 'a wedding 300 days ahead';
  assert private.choice_problem(biz, pg_temp.at(370, '06:00'), 180, 0, true, null) = 'too_far', 'not past a year';
  -- A setting above a year would win, but the setting stops at 183, so a year it is.
end $$;

set local role service_role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  sun date := pg_temp.sunday_after(200);
begin
  assert public.join_waitlist(biz, (select v from t where k = 'glam'), (now() at time zone 'Africa/Lagos')::date + 40, 'Ada', '+2348031580001', null) ->> 'kind' = 'closed', 'soft glam waitlist: 30 days';
  assert public.join_waitlist(biz, (select v from t where k = 'bridal'), (now() at time zone 'Africa/Lagos')::date + 300, 'Ada', '+2348031580001', null) ->> 'kind' = 'joined', 'wedding waitlist 300 days ahead';
  assert public.join_waitlist(biz, (select v from t where k = 'bridal'), sun, 'Bisi', '+2348031580002', null) ->> 'kind' = 'joined', 'a Sunday wedding, though Sunday is closed';
  assert public.join_waitlist(biz, (select v from t where k = 'glam'), pg_temp.sunday_after(1), 'Bisi', '+2348031580002', null) ->> 'kind' = 'closed', 'soft glam on a closed Sunday';
end $$;
reset role;

rollback;
