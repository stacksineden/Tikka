-- The morning brief (20261231570000_morning_brief.sql): today's booked and arrived appointments in
-- time order (not held, cancelled, no-shows, yesterday or tomorrow), first names but never a number,
-- what's owed from sales before today (not today's, not paid ones), transfers waiting for the owner,
-- only owners' phones with it on (never staff), a quiet day still gets a row, once per business per
-- day, the switch only on the caller's own phone, and the send itself is server only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c154-000000000001', 'owner154@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c154-000000000002', 'staff154@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c154-000000000003', 'quiet154@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c154-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Morning', 'morning154', 'MO', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c154-000000000003","role":"authenticated"}', true);
insert into t select 'quiet', public.create_business('Quiet', 'quiet154', 'QM', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c154-000000000002', 'staff');

-- Today (WAT) at 09:00 (arrived), 15:00 and 11:00 (booked); one held, one cancelled, one no-show,
-- one yesterday and one tomorrow.
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token, status)
select (select v from t where k = 'biz'), svc, 60, s, s + interval '1 hour', who, '+23480315400' || lpad(n::text, 2, '0'), 'page',
       'BK-MDKR' || (array['AA','AC','AD','AE','AF','AG','AH','AJ'])[n], md5('t154' || n), st
from (values
  (1, 'Bisi', 'Braids', 15, 0, 'booked'),
  (2, 'Ada', 'Knotless braids', 9, 0, 'arrived'),
  (3, 'Chi', 'Nails', 11, 0, 'booked'),
  (4, 'Held', 'Braids', 12, 0, 'held'),
  (5, 'Gone', 'Braids', 13, 0, 'cancelled'),
  (6, 'Missed', 'Braids', 8, 0, 'no_show'),
  (7, 'Yesterday', 'Braids', 10, -1, 'arrived'),
  (8, 'Tomorrow', 'Braids', 10, 1, 'booked')
) x (n, who, svc, h, plus, st),
lateral (select ((((now() at time zone 'Africa/Lagos')::date + plus)::timestamp + make_interval(hours => h)) at time zone 'Africa/Lagos') s) y;

-- The held one says they sent a transfer and waits for the owner.
update public.bookings set pay_by = 'transfer', deposit_kobo = 500000, transfer_sent_at = now()
where code = 'BK-MDKRAE';

-- Sales: two from earlier days still owing (₦6,000 and ₦15,000 left), one earlier paid in full,
-- one today owing (not counted: today's are on Today already).
insert into t values ('s1', gen_random_uuid()), ('s2', gen_random_uuid()), ('s3', gen_random_uuid()), ('s4', gen_random_uuid());
insert into public.sales (id, business_id, at, name, item, total_kobo, phone) values
  ((select v from t where k = 's1'), (select v from t where k = 'biz'), now() - interval '3 days', 'Bisi', 'Braids', 1600000, '+2348031540101'),
  ((select v from t where k = 's2'), (select v from t where k = 'biz'), now() - interval '6 days', 'Ngozi', 'Makeup', 1500000, '+2348031540102'),
  ((select v from t where k = 's3'), (select v from t where k = 'biz'), now() - interval '2 days', 'Paid', 'Nails', 800000, '+2348031540103'),
  ((select v from t where k = 's4'), (select v from t where k = 'biz'), now(), 'Today', 'Nails', 900000, '+2348031540104');
insert into public.sale_payments (sale_id, business_id, kobo, method) values
  ((select v from t where k = 's1'), (select v from t where k = 'biz'), 1000000, 'cash'),
  ((select v from t where k = 's3'), (select v from t where k = 'biz'), 800000, 'transfer');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert not exists (select 1 from public.morning_briefs() where business_id = biz), 'no phone, no brief';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c154-000000000002', 'https://push.test/154-staff', repeat('p', 40), 'auth-test-154s');
  assert not exists (select 1 from public.morning_briefs() where business_id = biz), 'staff phones don''t count';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c154-000000000001', 'https://push.test/154-owner', repeat('p', 40), 'auth-test-154o'),
         ((select v from t where k = 'quiet'), '00000000-0000-4000-c154-000000000003', 'https://push.test/154-quiet', repeat('p', 40), 'auth-test-154q');
end $$;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r record;
begin
  select * into r from public.morning_briefs() where business_id = biz;
  assert r.day = (now() at time zone 'Africa/Lagos')::date, 'today, WAT';
  assert jsonb_array_length(r.today) = 3, 'three today: ' || r.today::text;
  assert r.today -> 0 ->> 'first_name' = 'Ada', 'Ada first: ' || r.today::text;
  assert r.today -> 1 ->> 'first_name' = 'Chi' and r.today -> 2 ->> 'service' = 'Braids', 'in time order';
  assert r.today::text not like '%+234%' and r.today::text not like '%phone%', 'never a number';
  assert r.owed_count = 2 and r.owed_kobo = 2100000, 'owed from earlier days: ' || r.owed_count || ' / ' || r.owed_kobo;
  assert r.to_check = 1, 'one transfer to check: ' || r.to_check;
  assert jsonb_array_length(r.subscriptions) = 1 and r.subscriptions -> 0 ->> 'endpoint' = 'https://push.test/154-owner', 'only the owner''s phone';

  -- A quiet day still gets a brief.
  select * into r from public.morning_briefs() where business_id = (select v from t where k = 'quiet');
  assert r.business_id is not null and r.today = '[]'::jsonb and r.owed_count = 0 and r.owed_kobo = 0 and r.to_check = 0, 'quiet day';

  -- Once per business per day.
  assert public.morning_brief_sent(biz, (now() at time zone 'Africa/Lagos')::date), 'first send recorded';
  assert not public.morning_brief_sent(biz, (now() at time zone 'Africa/Lagos')::date), 'second send refused';
  assert not exists (select 1 from public.morning_briefs() where business_id = biz), 'already sent today';
  assert exists (select 1 from public.morning_briefs(true) where business_id = biz), 'send it again in development';

  -- Not for a suspended business.
  update public.businesses set suspended = true where id = biz;
  assert not exists (select 1 from public.morning_briefs(true) where business_id = biz), 'suspended';
  update public.businesses set suspended = false where id = biz;
end $$;

-- The switch: the owner's own phone only.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c154-000000000002","role":"authenticated"}', true);
do $$
begin
  assert not public.set_morning_brief('https://push.test/154-owner', false), 'someone else''s phone';
  assert not public.set_morning_brief('https://push.test/154-staff', true), 'staff have no brief to switch';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c154-000000000001","role":"authenticated"}', true);
do $$
begin
  assert public.morning_brief_on('https://push.test/154-owner'), 'on by default';
  assert public.set_morning_brief('https://push.test/154-owner', false), 'switched off';
  assert not public.morning_brief_on('https://push.test/154-owner'), 'now off';
  assert not public.morning_brief_on('https://push.test/154-staff'), 'not their phone';
end $$;
-- The send is server only.
do $$
begin
  perform 1 from public.morning_briefs();
  raise exception 'an owner read morning_briefs()';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.morning_brief_sent((select v from t where k = 'biz'), current_date);
  raise exception 'an owner marked a brief sent';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Switched off on the owner's phone: no brief for that business.
do $$
begin
  assert not exists (select 1 from public.morning_briefs(true) where business_id = (select v from t where k = 'biz')), 'off on the only owner phone';
end $$;

rollback;
