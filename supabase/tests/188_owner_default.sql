-- The owner is the default (20261231920000_owner_default.sql): on the list from the start, on every booking
-- while they work alone; with others, only when they're free and do it; never a blank to fill in by hand.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
create temp table s (k text primary key, at timestamptz);
-- Days it's open (never a Sunday).
insert into s select 'd' || row_number() over (order by n), ((now() at time zone 'Africa/Lagos')::date + n + time '11:00') at time zone 'Africa/Lagos'
from generate_series(1, 60) n where extract(dow from (now() at time zone 'Africa/Lagos')::date + n) <> 0;
grant all on s to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-c188-000000000001', 'owner188@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c188-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Choose Nails', 'choosenails188', 'BN', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 5, 0, 60, '{}');
reset role;
insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position) values
  ((select v from t where k = 'biz'), 'Gel nails', 1500000, 'fixed', 60, 0),
  ((select v from t where k = 'biz'), 'Pedicure', 1500000, 'fixed', 60, 1);
insert into t select case name when 'Gel nails' then 'gel' else 'ped' end, id from public.business_services where business_id = (select v from t where k = 'biz');
update public.businesses set plus_until = now() + interval '20 days', verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 10000000);
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Pack Owner', '00000000-0000-4000-c188-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.app_switches set direct_transfers = true;
select public.save_payout_account((select v from t where k = 'biz'), '00000000-0000-4000-c188-000000000001', '50515', 'Moniepoint', '8123456789', 'PACK OWNER', null, 'live');
update public.business_payouts set account_checked_at = now() + interval '1 second' where business_id = (select v from t where k = 'biz');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 30, no_show_full = true where business_id = (select v from t where k = 'biz');

update public.booking_settings set deposit_mode = 'off' where business_id = (select v from t where k = 'biz');
insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position, event_day)
values ((select v from t where k = 'biz'), 'Wedding', 9000000, 'fixed', 60, 2, true);
insert into t select 'wed', id from public.business_services where business_id = (select v from t where k = 'biz') and name = 'Wedding';

insert into t select 'me', private.owner_person((select v from t where k = 'biz'));
update public.businesses set plus_until = null where id = (select v from t where k = 'biz');

do $$
declare
  biz uuid := (select v from t where k = 'biz'); gel uuid := (select v from t where k = 'gel'); me uuid := (select v from t where k = 'me');
  d3 timestamptz := (select at from s where k = 'd3'); r jsonb;
begin
  assert me is not null and (select name from public.booking_people where id = me) = 'owner188', 'on the list from the start';
  r := public.book_time_v2(biz, gel, d3, 'Bisi', '+2348031880001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked' and (select person_id = me and asked_person_id is null from public.bookings where id = (r ->> 'id')::uuid), 'theirs: ' || r::text;
  insert into t values ('b1', (r ->> 'id')::uuid);
  r := public.book_time_v2(biz, gel, d3, 'Kemi', '+2348031880002', '{}', null, null, null, false, 'v', 'live', null);
  assert (select person_id = me from public.bookings where id = (r ->> 'id')::uuid), 'alone, two at once are both theirs';
  insert into t values ('b2', (r ->> 'id')::uuid);
end $$;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); me uuid := (select v from t where k = 'me'); r jsonb;
begin
  -- Free: their own name can change, nobody else can be added, and they can't leave an empty list.
  assert public.save_booking_person(biz, me, 'Maria', null) ->> 'kind' = 'saved', 'rename on Free';
  assert public.booking_people(biz) -> 0 ->> 'name' = 'Maria' and (public.booking_people(biz) -> 0 ->> 'owner')::boolean
    and public.booking_people(biz) -> 0 ->> 'user_id' = '00000000-0000-4000-c188-000000000001', 'still them';
  assert public.save_booking_person(biz, null, 'Tola') ->> 'kind' = 'needs_plus', 'others need Plus';
  assert public.remove_booking_person(biz, me) ->> 'kind' = 'only_you', 'working alone';
  r := public.add_booking(biz, (select v from t where k = 'gel'), (select at from s where k = 'd5'), 'Uju', '+2348031880003', false);
  assert r ->> 'kind' = 'booked', r::text;
  assert (select e ->> 'person_name' = 'Maria' from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '60 days')) e where e ->> 'first_name' = 'Uju'), 'one they add';
  assert public.set_booking_person(biz, (select v from t where k = 'b1'), null) ->> 'kind' = 'saved', 'off it';
  assert public.set_booking_person(biz, (select v from t where k = 'b1'), me, true) ->> 'kind' = 'saved', 'and back, on Free';
end $$;
reset role;

update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz');
begin
  insert into t values ('tola', (public.save_booking_person(biz, null, 'Tola') ->> 'id')::uuid);
  assert public.set_choose_person(biz, true) = 'saved', 'on';
end $$;
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz'); gel uuid := (select v from t where k = 'gel'); ped uuid := (select v from t where k = 'ped');
  me uuid := (select v from t where k = 'me'); tola uuid := (select v from t where k = 'tola'); d7 timestamptz := (select at from s where k = 'd7'); r jsonb;
begin
  assert (public.booking_choosers(biz) -> 0 ->> 'owner')::boolean and not (public.booking_choosers(biz) -> 1 ->> 'owner')::boolean, 'the owner first';
  r := public.book_time_v2(biz, gel, d7, 'Chi', '+2348031880004', '{}', null, null, null, false, 'v', 'live', null);
  assert (select person_id = me from public.bookings where id = (r ->> 'id')::uuid), 'anyone goes to the owner';
  r := public.book_time_v2(biz, gel, d7, 'Ngozi', '+2348031880005', '{}', null, null, null, false, 'v', 'live', null);
  assert (select person_id is null from public.bookings where id = (r ->> 'id')::uuid), 'busy: the owner decides';
  r := public.book_time_with(tola, biz, gel, d7, 'Zee', '+2348031880006', '{}', null, null, null, false, 'v', 'live', null);
  assert (select person_id = tola and asked_person_id = tola from public.bookings where id = (r ->> 'id')::uuid), 'chosen wins: ' || r::text;
  r := public.book_time_with(tola, biz, gel, (select at from s where k = 'd8'), 'Ola', '+2348031880007', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked', r::text;
  update public.booking_people set services = array['gel nails'] where id = me;
  r := public.book_time_v2(biz, ped, (select at from s where k = 'd9'), 'Ife', '+2348031880008', '{}', null, null, null, false, 'v', 'live', null);
  assert (select person_id is null from public.bookings where id = (r ->> 'id')::uuid), 'not something they do';
end $$;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  -- Tola leaves: the one at a time the owner is free is theirs. Then they are alone again.
  r := public.remove_booking_person(biz, (select v from t where k = 'tola'));
  assert r ->> 'kind' = 'removed' and (r ->> 'given')::int = 2, r::text;
  insert into t values ('ada', (public.save_booking_person(biz, null, 'Ada') ->> 'id')::uuid);
  assert public.remove_booking_person(biz, (select v from t where k = 'me')) ->> 'kind' = 'removed', 'an owner who only runs it';
  assert public.remove_booking_person(biz, (select v from t where k = 'ada')) ->> 'kind' = 'removed', 'the last one';
  assert jsonb_array_length(public.booking_people(biz)) = 1 and (public.booking_people(biz) -> 0 ->> 'owner')::boolean, 'the owner is back';
end $$;
rollback;
