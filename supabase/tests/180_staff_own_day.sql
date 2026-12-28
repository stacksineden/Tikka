-- Staff look after their own day (20261231840000_staff_own_day.sql): one link connects a person's sign-in
-- to their name, once; staff mark only their own days off; alerts reach only their phones.
begin;
create temp table t (k text primary key, v uuid);
create temp table s (k text primary key, v text);
grant all on t, s to authenticated;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c180-000000000001', 'owner180@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c180-000000000002', 'tola180@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c180-000000000003', 'other180@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c180-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Braids 180', 'braids180', 'BR', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 3, 0, 30, '{}');
reset role;
update public.businesses set plus_until = now() + interval '20 days', pro_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
set local role authenticated;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  insert into t values ('tola', (public.save_booking_person(biz, null, 'Tola') ->> 'id')::uuid), ('bisi', (public.save_booking_person(biz, null, 'Zainab') ->> 'id')::uuid);
  r := public.invite_person(biz, (select v from t where k = 'tola'));
  assert r ->> 'kind' = 'invited', r::text;
  insert into s values ('tok', r ->> 'token');
  assert public.invite_person(biz, (select v from t where k = 'tola')) ->> 'token' = r ->> 'token', 'the same link again';
  assert (public.booking_people(biz) -> 1 ->> 'invited')::boolean, 'shown as invited';
  assert public.invite_info(r ->> 'token') ->> 'person' = 'Tola' and public.invite_info(r ->> 'token') ->> 'email' is null, 'whose';
  assert public.invite_person(biz, gen_random_uuid()) ->> 'kind' = 'not_found', 'unknown';
  -- Off the list: the link dies.
  insert into s values ('bisi', public.invite_person(biz, (select v from t where k = 'bisi')) ->> 'token');
  perform public.remove_booking_person(biz, (select v from t where k = 'bisi'));
  assert public.invite_info((select v from s where k = 'bisi')) is null, 'gone with the name';
  insert into t values ('bisi2', (public.save_booking_person(biz, null, 'Zainab') ->> 'id')::uuid);
  r := public.add_booking(biz, null, date_trunc('hour', now()) + interval '2 days', 'Ada', '+2348031800001', true, null, null, '{"name":"Knotless","price_kobo":2000000,"minutes":60}');
  insert into t values ('bk', (r ->> 'id')::uuid);
  perform public.set_booking_person(biz, (r ->> 'id')::uuid, (select v from t where k = 'tola'), false);
  -- The owner opening the link themself changes nothing.
  perform public.accept_invite((select v from s where k = 'tok'));
  assert public.booking_people(biz) -> 1 ->> 'user_id' is null, 'not the owner''s name';
end $$;
-- Tola joins with any email.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c180-000000000002","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  day timestamptz := date_trunc('day', now()) + interval '2 days';
  r jsonb;
begin
  assert public.accept_invite((select v from s where k = 'tok')) ->> 'kind' = 'joined', 'joined';
  assert public.my_booking_person(biz) = 'Tola', 'connected by itself';
  assert (public.get_bookings(biz, now(), now() + interval '7 days') -> 0 ->> 'mine')::boolean, 'sees their own';
  -- Days off.
  assert public.add_time_off(biz, null, day, day) ->> 'kind' = 'bad_time', 'no length';
  assert public.add_time_off(biz, null, now() - interval '3 days', now() - interval '2 days') ->> 'kind' = 'bad_time', 'past';
  assert public.add_time_off(biz, null, day, day + interval '61 days') ->> 'kind' = 'bad_time', 'too long';
  r := public.add_time_off(biz, null, day - interval '1 day', day + interval '2 days');
  assert r ->> 'kind' = 'saved' and (r ->> 'bookings')::int = 1, r::text;
  insert into t values ('off', (r ->> 'id')::uuid);
  assert public.add_time_off(biz, null, day, day + interval '1 day') ->> 'kind' = 'already', 'covered';
  assert jsonb_array_length(public.my_time_off(biz)) = 1, 'listed';
  begin perform public.add_time_off(biz, (select v from t where k = 'bisi2'), day, day + interval '1 day'); assert false, 'not someone else''s'; exception when insufficient_privilege then null; end;
  begin perform public.invite_person(biz, (select v from t where k = 'bisi2')); assert false, 'staff can''t invite'; exception when insufficient_privilege then null; end;
  assert public.save_staff_push(biz, 'https://push.test/180', repeat('p', 80), repeat('a', 20)), 'alerts on';
  assert public.staff_push_on(biz, 'https://push.test/180'), 'on';
  begin perform public.save_push_subscription(biz, 'https://push.test/180', repeat('p', 80), repeat('a', 20)); assert false, 'never the owner''s alerts'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.person_time_off; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
-- Used once: nobody else gets in with it, and a stranger can't touch the business.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c180-000000000003","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert public.accept_invite((select v from s where k = 'tok')) ->> 'kind' = 'accepted', 'once';
  begin perform public.add_time_off(biz, null, now(), now() + interval '1 day'); assert false, 'stranger'; exception when insufficient_privilege then null; end;
  begin perform public.save_staff_push(biz, 'https://push.test/x', repeat('p', 80), repeat('a', 20)); assert false, 'stranger'; exception when insufficient_privilege then null; end;
  assert public.my_time_off(biz) = '[]'::jsonb, 'nothing';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c180-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  assert jsonb_array_length(public.booking_people(biz) -> 1 -> 'off') = 1, 'the owner sees it';
  assert public.invite_person(biz, (select v from t where k = 'tola')) ->> 'kind' = 'connected', 'already in';
  perform public.set_booking_person(biz, (select v from t where k = 'bk'), null, false);
  assert public.set_booking_person(biz, (select v from t where k = 'bk'), (select v from t where k = 'tola'), false) ->> 'kind' = 'off', 'off then';
  assert public.set_booking_person(biz, (select v from t where k = 'bk'), (select v from t where k = 'tola'), true) ->> 'kind' = 'saved', 'the owner decides';
  assert public.add_time_off(biz, (select v from t where k = 'bisi2'), now(), now() + interval '1 day') ->> 'kind' = 'saved', 'the owner, for anyone';
  assert public.remove_time_off(biz, (select v from t where k = 'off')), 'removed';
end $$;
reset role;
do $$
declare
  bk uuid := (select v from t where k = 'bk');
  r jsonb := public.staff_booking_alert(bk, null, null);
begin
  assert jsonb_array_length(r -> 'subscriptions') = 1 and r ->> 'first_name' = 'Ada' and r::text not like '%8031800001%', r::text;
  assert jsonb_array_length(public.staff_booking_alert(bk, null, (select v from t where k = 'bisi2')) -> 'subscriptions') = 0, 'only their own';
  -- Left the team: no more alerts.
  delete from public.business_members where user_id = '00000000-0000-4000-c180-000000000002';
  assert jsonb_array_length(public.staff_booking_alert(bk, null, (select v from t where k = 'tola')) -> 'subscriptions') = 0, 'left';
end $$;
rollback;
