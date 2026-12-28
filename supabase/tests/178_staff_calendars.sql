-- Staff calendars (20261231820000_staff_calendars.sql): owner only, Tikka Plus to add people and give
-- out bookings, a clash is asked about, staff see which bookings are theirs and never a number,
-- taking someone off clears only what's still to come, and leaving the team drops their sign-in.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to authenticated;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c178-000000000001', 'owner178@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c178-000000000002', 'staff178@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c178-000000000003', 'other178@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c178-000000000003","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other 178', 'other178', 'OT', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c178-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Braids 178', 'braids178', 'BR', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 3, 0, 30, '{}');
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d timestamptz := ((now() at time zone 'Africa/Lagos')::date + 3 + time '14:00') at time zone 'Africa/Lagos';
  r jsonb;
begin
  assert public.save_booking_person(biz, null, 'Bisi') ->> 'kind' = 'needs_plus', 'adding needs Plus';
  r := public.add_booking(biz, null, d, 'Ada', '+2348031780001', true, null, null, '{"name":"Knotless","price_kobo":2000000,"minutes":120}');
  assert r ->> 'kind' = 'booked', r::text; insert into t values ('ada', (r ->> 'id')::uuid);
  r := public.add_booking(biz, null, d + interval '1 hour', 'Tolu', '+2348031780002', true, null, null, '{"name":"Cornrows","price_kobo":1000000,"minutes":60}');
  insert into t values ('tolu', (r ->> 'id')::uuid);
  r := public.add_booking(biz, null, d + interval '2 hours', 'Kemi', '+2348031780003', true, null, null, '{"name":"Wash","price_kobo":500000,"minutes":60}');
  insert into t values ('kemi', (r ->> 'id')::uuid);
end $$;
reset role;
update public.businesses set plus_until = now() + interval '20 days', pro_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c178-000000000002', 'staff');

set local role authenticated;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  staff uuid := '00000000-0000-4000-c178-000000000002';
  r jsonb;
begin
  r := public.save_booking_person(biz, null, '  Bisi ');
  assert r ->> 'kind' = 'saved', r::text; insert into t values ('bisi', (r ->> 'id')::uuid);
  assert public.save_booking_person(biz, null, 'bisi') ->> 'kind' = 'name_taken', 'one name each';
  assert public.save_booking_person(biz, null, 'B') ->> 'kind' = 'bad_name', 'too short';
  assert public.save_booking_person(biz, null, 'Tola', '00000000-0000-4000-c178-000000000003') ->> 'kind' = 'not_on_team', 'only the team';
  r := public.save_booking_person(biz, null, 'Tola', staff);
  assert r ->> 'kind' = 'saved', r::text; insert into t values ('tola', (r ->> 'id')::uuid);
  assert public.save_booking_person(biz, (select v from t where k = 'bisi'), 'Bisi', staff) ->> 'kind' = 'sign_in_taken', 'one sign-in each';
  assert jsonb_array_length(public.booking_people(biz)) = 3, 'the owner and two people';

  assert public.set_booking_person(biz, (select v from t where k = 'ada'), (select v from t where k = 'tola')) ->> 'kind' = 'saved', 'given';
  r := public.set_booking_person(biz, (select v from t where k = 'tolu'), (select v from t where k = 'tola'));
  assert r ->> 'kind' = 'busy' and r ->> 'first_name' = 'Ada', r::text;
  assert not (r ? 'phone'), 'no number';
  assert public.set_booking_person(biz, (select v from t where k = 'tolu'), (select v from t where k = 'tola'), true) ->> 'kind' = 'saved', 'the owner decides';
  assert public.set_booking_person(biz, (select v from t where k = 'tolu'), (select v from t where k = 'bisi')) ->> 'kind' = 'saved', 'changed';
  -- Right after another isn't a clash.
  assert public.set_booking_person(biz, (select v from t where k = 'kemi'), (select v from t where k = 'tola')) ->> 'kind' = 'saved', 'back to back';
  assert public.set_booking_person(biz, (select v from t where k = 'ada'), gen_random_uuid()) ->> 'kind' = 'no_person', 'no such person';
  begin
    perform public.booking_people((select v from t where k = 'other'));
    assert false, 'not another business';
  exception when insufficient_privilege then null; end;
  assert public.set_booking_person(biz, gen_random_uuid(), null) ->> 'kind' = 'not_found', 'no such booking';
  begin
    perform 1 from public.booking_people;
    assert false, 'no direct reads';
  exception when insufficient_privilege then null; end;
end $$;

-- Staff: their own are marked, never a number, and they can't change any of it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c178-000000000002","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  l jsonb := public.get_bookings(biz, now(), now() + interval '10 days');
begin
  assert (select count(*) from jsonb_array_elements(l) x where (x ->> 'mine')::boolean) = 2, l::text;
  assert (select x ->> 'person_name' from jsonb_array_elements(l) x where x ->> 'first_name' = 'Tolu') = 'Bisi', 'who has it';
  assert (select count(*) from jsonb_array_elements(l) x where x ->> 'phone' is not null) = 0, 'never a number';
  assert public.my_booking_person(biz) = 'Tola', 'knows themself';
  begin perform public.booking_people(biz); assert false, 'staff: no list'; exception when insufficient_privilege then null; end;
  begin perform public.save_booking_person(biz, null, 'Me'); assert false, 'staff: no adding'; exception when insufficient_privilege then null; end;
  begin perform public.set_booking_person(biz, (select v from t where k = 'ada'), null); assert false, 'staff: no giving out'; exception when insufficient_privilege then null; end;
  begin perform public.remove_booking_person(biz, (select v from t where k = 'tola')); assert false, 'staff: no removing'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Leaving the team keeps the person, without the sign-in. Then one of Tola's bookings is in the past.
delete from public.business_members where business_id = (select v from t where k = 'biz') and user_id = '00000000-0000-4000-c178-000000000002';
do $$ begin
  assert (select user_id is null and removed_at is null from public.booking_people where id = (select v from t where k = 'tola')), 'sign-in dropped';
end $$;
update public.bookings set starts_at = now() - interval '2 days', ends_at = now() - interval '47 hours', status = 'arrived' where id = (select v from t where k = 'kemi');
update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c178-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  -- Tikka Plus over: no giving out, taking off still works.
  assert public.set_booking_person(biz, (select v from t where k = 'tolu'), (select v from t where k = 'tola')) ->> 'kind' = 'needs_plus', 'needs Plus';
  assert public.set_booking_person(biz, (select v from t where k = 'tolu'), null) ->> 'kind' = 'saved', 'always off';
  r := public.remove_booking_person(biz, (select v from t where k = 'tola'));
  assert r ->> 'kind' = 'removed' and (r ->> 'given')::int = 1, r::text;
  r := public.get_bookings(biz, now() - interval '5 days', now() + interval '10 days');
  assert (select x ->> 'person_name' from jsonb_array_elements(r) x where x ->> 'first_name' = 'Kemi') = 'Tola', 'the past keeps the name';
  assert (select x ->> 'person_name' from jsonb_array_elements(r) x where x ->> 'first_name' = 'Ada') = 'owner178', 'still to come: the owner';
  assert jsonb_array_length(public.booking_people(biz)) = 2, 'off the list';
end $$;
reset role;
rollback;
