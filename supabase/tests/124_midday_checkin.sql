-- The 1pm check-in (20261231250000_midday_checkin.sql): today's booked and arrived appointments in
-- time order (not held, cancelled, no-shows, yesterday or tomorrow), whether they came, how many
-- bookings customers made today (not owner-added), first names but never a number, only owners'
-- phones with it on (never staff), a quiet day still gets a row, once per business per day, the
-- switch only on the caller's own phone, and the send itself is server only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c124-000000000001', 'owner124@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c124-000000000002', 'staff124@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c124-000000000003', 'quiet124@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c124-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Checkin', 'checkin124', 'CK', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c124-000000000003","role":"authenticated"}', true);
insert into t select 'quiet', public.create_business('Quiet', 'quiet124', 'QT', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c124-000000000002', 'staff');

-- Today (WAT) at 09:00 (came), 15:00 and 11:00 (booked); one held, one cancelled, one no-show,
-- one yesterday and one tomorrow. Made today by customers: rows 1, 2, 7 and 8 (page/tikka);
-- row 3 is owner-added.
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token, status, created_at)
select (select v from t where k = 'biz'), svc, 60, s, s + interval '1 hour', who, '+23480312400' || lpad(n::text, 2, '0'), src,
       'BK-CKMD' || (array['AA','AC','AD','AE','AF','AG','AH','AJ'])[n], md5('t124' || n), st,
       case when made_today then now() else now() - interval '3 days' end
from (values
  (1, 'Bisi', 'Braids', 15, 0, 'booked', 'page', true),
  (2, 'Ada', 'Knotless braids', 9, 0, 'arrived', 'tikka', true),
  (3, 'Chi', 'Nails', 11, 0, 'booked', 'owner', true),
  (4, 'Held', 'Braids', 12, 0, 'held', 'page', true),
  (5, 'Gone', 'Braids', 13, 0, 'cancelled', 'page', true),
  (6, 'Missed', 'Braids', 8, 0, 'no_show', 'page', false),
  (7, 'Yesterday', 'Braids', 10, -1, 'arrived', 'page', true),
  (8, 'Tomorrow', 'Braids', 10, 1, 'booked', 'page', true)
) x (n, who, svc, h, plus, st, src, made_today),
lateral (select ((((now() at time zone 'Africa/Lagos')::date + plus)::timestamp + make_interval(hours => h)) at time zone 'Africa/Lagos') s) y;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert not exists (select 1 from public.midday_checkins() where business_id = biz), 'no phone, no check-in';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c124-000000000002', 'https://push.test/124-staff', repeat('p', 40), 'auth-test-124s');
  assert not exists (select 1 from public.midday_checkins() where business_id = biz), 'staff phones don''t count';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c124-000000000001', 'https://push.test/124-owner', repeat('p', 40), 'auth-test-124o'),
         ((select v from t where k = 'quiet'), '00000000-0000-4000-c124-000000000003', 'https://push.test/124-quiet', repeat('p', 40), 'auth-test-124q');
end $$;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r record;
begin
  select * into r from public.midday_checkins() where business_id = biz;
  assert r.day = (now() at time zone 'Africa/Lagos')::date, 'today, WAT';
  assert jsonb_array_length(r.today) = 3, 'three today: ' || r.today::text;
  assert r.today -> 0 ->> 'first_name' = 'Ada' and (r.today -> 0 ->> 'came')::boolean, 'Ada came, first: ' || r.today::text;
  assert r.today -> 1 ->> 'first_name' = 'Chi' and not (r.today -> 1 ->> 'came')::boolean, 'Chi next';
  assert r.today -> 2 ->> 'service' = 'Braids', 'the service';
  -- Bookings customers made today (for any day): Bisi, Ada, Yesterday and Tomorrow; not Chi (owner-added), held or cancelled.
  assert r.new_today = 4, 'made today by customers: ' || r.new_today;
  assert r.today::text not like '%+234%' and r.today::text not like '%phone%', 'never a number';
  assert jsonb_array_length(r.subscriptions) = 1 and r.subscriptions -> 0 ->> 'endpoint' = 'https://push.test/124-owner', 'only the owner''s phone';

  -- A quiet day still gets a check-in.
  select * into r from public.midday_checkins() where business_id = (select v from t where k = 'quiet');
  assert r.business_id is not null and r.today = '[]'::jsonb and r.new_today = 0, 'quiet day: ' || coalesce(r.today::text, 'none');

  -- Once per business per day.
  assert public.midday_checkin_sent(biz, (now() at time zone 'Africa/Lagos')::date), 'first send recorded';
  assert not public.midday_checkin_sent(biz, (now() at time zone 'Africa/Lagos')::date), 'second send refused';
  assert not exists (select 1 from public.midday_checkins() where business_id = biz), 'already sent today';
  assert exists (select 1 from public.midday_checkins(true) where business_id = biz), 'send it again in development';

  -- Not for a suspended business.
  update public.businesses set suspended = true where id = biz;
  assert not exists (select 1 from public.midday_checkins(true) where business_id = biz), 'suspended';
  update public.businesses set suspended = false where id = biz;
end $$;

-- The switch: the owner's own phone only.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c124-000000000002","role":"authenticated"}', true);
do $$
begin
  assert not public.set_midday_checkin('https://push.test/124-owner', false), 'someone else''s phone';
  assert not public.set_midday_checkin('https://push.test/124-staff', true), 'staff have no check-in to switch';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c124-000000000001","role":"authenticated"}', true);
do $$
begin
  assert public.midday_checkin_on('https://push.test/124-owner'), 'on by default';
  assert public.set_midday_checkin('https://push.test/124-owner', false), 'switched off';
  assert not public.midday_checkin_on('https://push.test/124-owner'), 'now off';
  assert not public.midday_checkin_on('https://push.test/124-staff'), 'not their phone';
end $$;
-- The send is server only.
do $$
begin
  perform 1 from public.midday_checkins();
  raise exception 'an owner read midday_checkins()';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.midday_checkin_sent((select v from t where k = 'biz'), current_date);
  raise exception 'an owner marked a check-in sent';
exception when insufficient_privilege then null;
end $$;
reset role;

do $$
begin
  assert not exists (select 1 from public.midday_checkins(true) where business_id = (select v from t where k = 'biz')), 'switched off: nothing to send';
end $$;

rollback;
