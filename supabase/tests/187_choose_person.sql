-- Customers choose who they want (20261231910000_choose_person.sql): off until the owner says, with Tikka
-- Plus; only people who do that service; never someone who's booked or off; all or nothing; a hold that
-- comes back too late loses the person, not the booking; no numbers in what the browser reads.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
create temp table s (k text primary key, at timestamptz);
-- Days it's open (never a Sunday).
insert into s select 'd' || row_number() over (order by n), ((now() at time zone 'Africa/Lagos')::date + n + time '11:00') at time zone 'Africa/Lagos'
from generate_series(1, 60) n where extract(dow from (now() at time zone 'Africa/Lagos')::date + n) <> 0;
grant all on s to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-c187-000000000001', 'owner187@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c187-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Choose Nails', 'choosenails187', 'BN', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 5, 0, 60, '{}');
reset role;
insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position) values
  ((select v from t where k = 'biz'), 'Gel nails', 1500000, 'fixed', 60, 0),
  ((select v from t where k = 'biz'), 'Pedicure', 1500000, 'fixed', 60, 1);
insert into t select case name when 'Gel nails' then 'gel' else 'ped' end, id from public.business_services where business_id = (select v from t where k = 'biz');
update public.businesses set plus_until = now() + interval '20 days', pro_until = now() + interval '20 days', verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 10000000);
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Pack Owner', '00000000-0000-4000-c187-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.app_switches set direct_transfers = true;
select public.save_payout_account((select v from t where k = 'biz'), '00000000-0000-4000-c187-000000000001', '50515', 'Moniepoint', '8123456789', 'PACK OWNER', null, 'live');
update public.business_payouts set account_checked_at = now() + interval '1 second' where business_id = (select v from t where k = 'biz');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 30, no_show_full = true where business_id = (select v from t where k = 'biz');

update public.booking_settings set deposit_mode = 'off' where business_id = (select v from t where k = 'biz');
insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position, event_day)
values ((select v from t where k = 'biz'), 'Wedding', 9000000, 'fixed', 60, 2, true);
insert into t select 'wed', id from public.business_services where business_id = (select v from t where k = 'biz') and name = 'Wedding';

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz');
begin
  insert into t values ('tola', (public.save_booking_person(biz, null, 'Tola') ->> 'id')::uuid), ('ada', (public.save_booking_person(biz, null, 'Ada') ->> 'id')::uuid);
  assert public.choose_person_state(biz) = '{"on": false, "capacity": 5}'::jsonb, 'off to start with';
  begin perform public.booking_choosers(biz); assert false, 'server only'; exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz'); gel uuid := (select v from t where k = 'gel'); ped uuid := (select v from t where k = 'ped');
  tola uuid := (select v from t where k = 'tola'); r jsonb;
begin
  assert public.booking_choosers(biz) is null, 'not offered';
  r := public.book_time_with(tola, biz, gel, (select at from s where k = 'd3'), 'Bisi', '+2348031870001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'no_person', 'not turned on: ' || r::text;
end $$;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); tola uuid := (select v from t where k = 'tola'); ada uuid := (select v from t where k = 'ada');
begin
  assert public.set_choose_person(biz, true) = 'saved', 'on';
  assert public.set_person_services(biz, ada, array[' Pedicure ', 'pedicure', '']) = 'saved', 'only pedicure';
  assert public.booking_people(biz) -> 1 -> 'services' = '["pedicure"]'::jsonb, (public.booking_people(biz))::text;
  assert public.set_person_services(biz, gen_random_uuid(), null) = 'not_found', 'unknown';
  perform public.add_time_off(biz, tola, (select at from s where k = 'd10') - interval '3 hours', (select at from s where k = 'd10') + interval '3 hours');
end $$;
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz'); gel uuid := (select v from t where k = 'gel'); ped uuid := (select v from t where k = 'ped');
  tola uuid := (select v from t where k = 'tola'); ada uuid := (select v from t where k = 'ada'); d3 timestamptz := (select at from s where k = 'd3');
  r jsonb; tok text; n int;
begin
  r := public.book_time_with(ada, biz, gel, d3, 'Bisi', '+2348031870001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'no_person', 'Ada doesn''t do gel: ' || r::text;
  r := public.book_time_with(tola, biz, (select v from t where k = 'wed'), d3, 'Bisi', '+2348031870001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'no_person', 'never whole days: ' || r::text;
  r := public.book_time_with(tola, biz, gel, d3, 'Bisi', '+2348031870001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked', r::text; tok := r ->> 'token';
  insert into t values ('bk', (r ->> 'id')::uuid);
  assert (select person_id = tola and asked_person_id = tola from public.bookings where id = (r ->> 'id')::uuid), 'Tola has it';
  assert public.booking_pass(tok) ->> 'with_person' = 'Tola' and public.booking_pass(tok) ->> 'chosen_person' = tola::text, 'on the pass';
  assert jsonb_array_length(public.booking_choosers(biz) -> 2 -> 'busy') = 2 and public.booking_choosers(biz)::text not like '%Bisi%', (public.booking_choosers(biz))::text;
  -- Taken, half over it, and nothing is left behind (no booking, no lead).
  r := public.book_time_with(tola, biz, ped, d3 + interval '30 minutes', 'Kemi', '+2348031870002', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'person_busy', r::text;
  assert not exists (select 1 from public.bookings where phone = '+2348031870002') and not exists (select 1 from public.leads where phone = '+2348031870002'), 'undone';
  r := public.book_time_with(ada, biz, ped, d3, 'Kemi', '+2348031870002', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked', 'Ada is free: ' || r::text;
  r := public.book_time_with(tola, biz, ped, d3 + interval '1 hour', 'Kemi', '+2348031870002', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked', 'right after is fine: ' || r::text;
  r := public.book_time_with(tola, biz, gel, (select at from s where k = 'd10'), 'Kemi', '+2348031870003', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'person_busy', 'off that day: ' || r::text;
  r := public.book_time_v2(biz, gel, d3, 'Zainab', '+2348031870004', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked' and (select person_id = private.owner_person(biz) and asked_person_id is null from public.bookings where id = (r ->> 'id')::uuid), 'anyone goes to the owner';
  -- Moving it from the pass keeps the person, so the time must suit them.
  assert public.change_from_pass(tok, 'move', d3 + interval '1 hour') ->> 'kind' = 'person_busy', 'Tola has Kemi then';
  assert public.change_from_pass(tok, 'move', (select at from s where k = 'd4')) ->> 'kind' = 'moved', 'a free day';

  -- A deposit: the hold keeps Tola's time; run out, someone else takes it; paid late, the owner decides.
  update public.booking_settings set deposit_mode = 'percent', deposit_percent = 30 where business_id = biz;
  r := public.book_time_with(tola, biz, gel, (select at from s where k = 'd6'), 'Chi', '+2348031870005', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'pay', r::text; tok := r ->> 'token';
  assert public.book_time_with(tola, biz, gel, (select at from s where k = 'd6'), 'Uju', '+2348031870006', '{}', null, null, null, false, 'v', 'live', null) ->> 'kind' = 'person_busy', 'held';
  update public.bookings set hold_expires_at = now() - interval '1 minute' where view_token = tok;
  assert public.book_time_with(tola, biz, gel, (select at from s where k = 'd6'), 'Uju', '+2348031870006', '{}', null, null, null, false, 'v', 'live', null) ->> 'kind' = 'pay', 'free again';
  assert public.mark_transfer_sent(tok) ->> 'kind' not in ('not_found', 'taken'), 'still theirs to pay';
  assert (select person_id = private.owner_person(biz) and asked_person_id = tola from public.bookings where view_token = tok), 'back to the owner';
end $$;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); tola uuid := (select v from t where k = 'tola'); ada uuid := (select v from t where k = 'ada'); bk uuid := (select v from t where k = 'bk'); x jsonb;
begin
  -- Given to Ada instead: the owner is reminded until they've told the customer.
  assert public.set_booking_person(biz, bk, ada, true) ->> 'kind' = 'saved', 'given to Ada';
  select e into x from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '60 days')) e where e ->> 'id' = bk::text;
  assert x ->> 'asked_name' = 'Tola' and x ->> 'person_name' = 'Ada' and not (x ->> 'asked_told')::boolean, x::text;
  assert public.person_change_told(biz, bk), 'told';
  select e into x from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '60 days')) e where e ->> 'id' = bk::text;
  assert (x ->> 'asked_told')::boolean, 'remembered';
  assert public.set_booking_person(biz, bk, null, true) ->> 'kind' = 'saved', 'nobody';
  select e into x from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '60 days')) e where e ->> 'id' = bk::text;
  assert not (x ->> 'asked_told')::boolean, 'a new change is news again';
end $$;
reset role;

-- Tikka Plus over: not offered, and turning it off still works.
update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'biz');
do $$ begin assert public.booking_choosers((select v from t where k = 'biz')) is null, 'needs Plus'; end $$;
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz');
begin
  assert public.set_choose_person(biz, true) = 'needs_plus' and public.set_choose_person(biz, false) = 'saved', 'off always works';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c187-000000000009","role":"authenticated"}', true);
  begin perform public.set_choose_person(biz, true); assert false, 'owner only'; exception when insufficient_privilege then null; end;
  begin perform public.person_change_told(biz, (select v from t where k = 'bk')); assert false, 'owner only'; exception when insufficient_privilege then null; end;
end $$;
rollback;
