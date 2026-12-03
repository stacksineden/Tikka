-- Tomorrow's appointments (20261229100000_tomorrow_reminder.sql): only tomorrow's booked
-- appointments (not held, cancelled, today or the day after), first names and services but never a
-- number, only owners' phones with the reminder on (never staff), once per business per day, the
-- switch only on the caller's own phone, and the send itself is server only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c107-000000000001', 'owner107@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c107-000000000002', 'staff107@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c107-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Remind', 'remind107', 'RM', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c107-000000000002', 'staff');

-- Tomorrow (WAT) at 10:00, 14:00 and 16:00; one held, one cancelled, one today and one the day after.
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token, status)
select (select v from t where k = 'biz'), svc, 60, s, s + interval '1 hour', who, '+23480300000' || lpad(n::text, 2, '0'), 'page',
       'BK-RMDR' || (array['AA','AC','AD','AE','AF','AG','AH'])[n], md5('t107' || n), st
from (values
  (1, 'Bisi', 'Braids', 14, 1, 'booked'),
  (2, 'Ada', 'Knotless braids', 10, 1, 'booked'),
  (3, 'Chi', 'Nails', 16, 1, 'booked'),
  (4, 'Held', 'Braids', 12, 1, 'held'),
  (5, 'Gone', 'Braids', 13, 1, 'cancelled'),
  (6, 'Today', 'Braids', 23, 0, 'booked'),
  (7, 'Later', 'Braids', 9, 2, 'booked')
) x (n, who, svc, h, plus, st),
lateral (select ((((now() at time zone 'Africa/Lagos')::date + plus)::timestamp + make_interval(hours => h)) at time zone 'Africa/Lagos') s) y;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert not exists (select 1 from public.tomorrow_reminders() where business_id = biz), 'no phone, no reminder';
  -- A staff member's phone never gets it.
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c107-000000000002', 'https://push.test/107-staff', repeat('p', 40), 'auth-test-107s');
  assert not exists (select 1 from public.tomorrow_reminders() where business_id = biz), 'staff phones don''t count';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c107-000000000001', 'https://push.test/107-owner', repeat('p', 40), 'auth-test-107o');
end $$;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r record;
begin
  select * into r from public.tomorrow_reminders() where business_id = biz;
  assert r.total = 3, 'three booked tomorrow: ' || r.total;
  assert r.day = (now() at time zone 'Africa/Lagos')::date + 1, 'tomorrow, WAT';
  assert r.bookings -> 0 ->> 'first_name' = 'Ada', 'in time order: ' || r.bookings::text;
  assert r.bookings -> 0 ->> 'service' = 'Knotless braids', 'the service';
  assert r.bookings -> 2 ->> 'first_name' = 'Chi', 'last one';
  assert r.bookings::text not like '%+234%' and r.bookings::text not like '%phone%', 'never a number';
  assert jsonb_array_length(r.subscriptions) = 1 and r.subscriptions -> 0 ->> 'endpoint' = 'https://push.test/107-owner', 'only the owner''s phone';

  -- Once per business per day.
  assert public.tomorrow_reminder_sent(biz, r.day), 'first send recorded';
  assert not public.tomorrow_reminder_sent(biz, r.day), 'second send refused';
  assert not exists (select 1 from public.tomorrow_reminders() where business_id = biz), 'already sent today';
  assert exists (select 1 from public.tomorrow_reminders(true) where business_id = biz), 'send it again in development';

  -- Not for a suspended business.
  update public.businesses set suspended = true where id = biz;
  assert not exists (select 1 from public.tomorrow_reminders(true) where business_id = biz), 'suspended';
  update public.businesses set suspended = false where id = biz;
end $$;

-- The switch: the owner's own phone only.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c107-000000000002","role":"authenticated"}', true);
do $$
begin
  assert not public.set_tomorrow_reminder('https://push.test/107-owner', false), 'someone else''s phone';
  assert not public.set_tomorrow_reminder('https://push.test/107-staff', true), 'staff have no reminder to switch';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c107-000000000001","role":"authenticated"}', true);
do $$
begin
  assert public.tomorrow_reminder_on('https://push.test/107-owner'), 'on by default';
  assert public.set_tomorrow_reminder('https://push.test/107-owner', false), 'switched off';
  assert not public.tomorrow_reminder_on('https://push.test/107-owner'), 'now off';
  assert not public.tomorrow_reminder_on('https://push.test/107-staff'), 'not their phone';
end $$;
-- The send is server only.
do $$
begin
  perform 1 from public.tomorrow_reminders();
  raise exception 'an owner read tomorrow_reminders()';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.tomorrow_reminder_sent((select v from t where k = 'biz'), current_date);
  raise exception 'an owner marked a reminder sent';
exception when insufficient_privilege then null;
end $$;
reset role;

do $$
begin
  assert not exists (select 1 from public.tomorrow_reminders(true) where business_id = (select v from t where k = 'biz')), 'switched off: nothing to send';
end $$;

rollback;
