-- Didn't finish booking (20261231740000_booking_starts.sql): saving is server only; one row per number;
-- the owner sees it (never staff) until they book, it's marked, or the pay card shows it; one alert
-- after 30 minutes, none for a booked or copied one; deleted after 30 days and with the person.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c170-000000000001', 'owner170@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c170-000000000002', 'staff170@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c170-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Start Studio', 'startstudio170', 'SS', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name": "Gel X nails", "price_kobo": 800000, "price_kind": "fixed"}]');
do $$ begin
  begin
    perform public.record_booking_start((select v from t where k = 'biz'), gen_random_uuid(), now() + interval '2 days', 'Ada', '+2348031700001');
    assert false, 'server only';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.booking_start_alert(gen_random_uuid());
    assert false, 'alert is server only';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c170-000000000002', 'staff');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  svc uuid := (select id from public.business_services where business_id = (select v from t where k = 'biz'));
  first_id uuid;
  owner text := '{"sub":"00000000-0000-4000-c170-000000000001","role":"authenticated"}';
  a jsonb;
begin
  assert not public.record_booking_start(biz, svc, now() + interval '2 days', 'Ada', '0803'), 'bad number';
  assert not public.record_booking_start(biz, gen_random_uuid(), now() + interval '2 days', 'Ada', '+2348031700001'), 'not their service';
  assert not public.record_booking_start(biz, svc, now() - interval '2 days', 'Ada', '+2348031700001'), 'a past time';
  assert public.record_booking_start(biz, svc, now() + interval '2 days', 'Ada', '+2348031700001'), 'kept';
  assert public.record_booking_start(biz, svc, now() + interval '3 days', 'Ada', '+2348031700001'), 'again';
  assert (select count(*) from public.booking_starts where business_id = biz) = 1, 'one per number';
  assert not exists (select 1 from public.leads where business_id = biz), 'not a lead';
  select id into first_id from public.booking_starts where business_id = biz;

  -- Still on the last screen: nobody is told yet.
  perform set_config('request.jwt.claims', owner, true);
  assert jsonb_array_length(public.my_booking_starts(biz)) = 0, 'too soon to list';
  assert not public.booking_starts_to_alert() ? first_id::text, 'too soon to alert';

  update public.booking_starts set started_at = now() - interval '40 minutes' where id = first_id;
  a := public.my_booking_starts(biz);
  assert jsonb_array_length(a) = 1 and a -> 0 ->> 'service' = 'Gel X nails' and a -> 0 ->> 'phone' = '+2348031700001', 'listed';
  assert public.booking_starts_to_alert() ? first_id::text, 'due an alert';
  assert public.booking_start_alert(first_id)::text not like '%8031700001%', 'the alert has no number';
  assert public.booking_start_alert(first_id) ->> 'first_name' = 'Ada', 'first name';
  perform public.booking_start_alerted(first_id);
  assert not public.booking_starts_to_alert() ? first_id::text, 'one alert only';

  -- Trying again the same day: no second alert. A day later it's new.
  perform public.record_booking_start(biz, svc, now() + interval '3 days', 'Ada', '+2348031700001');
  assert (select id = first_id and alerted_at is not null from public.booking_starts where business_id = biz), 'same try';
  update public.booking_starts set started_at = now() - interval '2 days' where id = first_id;
  perform public.record_booking_start(biz, svc, now() + interval '3 days', 'Ada', '+2348031700001');
  assert (select id <> first_id and alerted_at is null from public.booking_starts where business_id = biz), 'a new try';
  update public.booking_starts set started_at = now() - interval '40 minutes' where business_id = biz;
  select id into first_id from public.booking_starts where business_id = biz;

  -- Send records it.
  assert public.mark_follow_up(biz, '+2348031700001', 'started', first_id::text), 'marked';

  -- They opened the payment and left: the pay card has them, and the alert still goes.
  insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token, hold_expires_at, created_at)
  values (biz, 'Gel X nails', 60, now() + interval '3 days', now() + interval '3 days 1 hour', 'Ada', '+2348031700001', 'page', 'held', 'BK-AAAAAA', 'tok170a', now() - interval '5 minutes', now() - interval '35 minutes');
  assert jsonb_array_length(public.my_booking_starts(biz)) = 0, 'the pay card shows it';
  assert public.booking_starts_to_alert() ? first_id::text, 'still alerted';
  update public.bookings set transfer_copied_at = now() where view_token = 'tok170a';
  assert not public.booking_starts_to_alert() ? first_id::text, 'copied has its own alert';
  update public.bookings set transfer_copied_at = null, hold_expires_at = now() + interval '5 minutes' where view_token = 'tok170a';
  assert not public.booking_starts_to_alert() ? first_id::text, 'still paying';
  update public.bookings set status = 'booked' where view_token = 'tok170a';
  assert not public.booking_starts_to_alert() ? first_id::text, 'booked';
  assert jsonb_array_length(public.my_booking_starts(biz)) = 0, 'booked, so off the list';
  delete from public.bookings where view_token = 'tok170a';
  assert jsonb_array_length(public.my_booking_starts(biz)) = 1, 'back';
end $$;

-- Staff never see it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c170-000000000002","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.my_booking_starts((select v from t where k = 'biz'));
    assert false, 'staff saw it';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.booking_starts;
    assert false, 'table is closed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Privacy: looked up, forgotten, and gone after 30 days.
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c170-000000000001';
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  svc uuid := (select id from public.business_services where business_id = (select v from t where k = 'biz'));
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c170-000000000001","role":"authenticated"}', true);
  assert jsonb_array_length(public.admin_person_lookup('+2348031700001') -> 'booking_starts') = 1, 'looked up';
  assert (public.admin_forget_person('+2348031700001') ->> 'booking_starts')::int = 1, 'counted';
  assert not exists (select 1 from public.booking_starts where phone = '+2348031700001'), 'forgotten';
  perform public.record_booking_start(biz, svc, now() + interval '3 days', 'Bisi', '+2348031700002');
  insert into public.follow_up_marks (business_id, phone, kind, ref, sent_at) values (biz, '+2348031700002', 'started', 'x', now() - interval '31 days');
  update public.booking_starts set started_at = now() - interval '31 days' where phone = '+2348031700002';
  assert public.purge_booking_starts() >= 1, 'purged';
  assert not exists (select 1 from public.booking_starts where phone = '+2348031700002'), 'gone';
  assert not exists (select 1 from public.follow_up_marks where phone = '+2348031700002'), 'mark gone';
end $$;

rollback;
