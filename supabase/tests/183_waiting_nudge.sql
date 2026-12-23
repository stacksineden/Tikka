-- The assistant's nudge (20261231870000_waiting_nudge.sql): only what has waited since at least
-- yesterday counts, handled things don't, never a number, owners' phones only, at most once every 3
-- days, and it takes the place of that day's 1pm check-in.
begin;
create temp table t (k text primary key, v uuid);
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c183-000000000001', 'owner183@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c183-000000000002', 'staff183@test.tikka', 'authenticated', 'authenticated');
grant all on t to authenticated, service_role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c183-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Nudge', 'nudge183', 'ND', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t), '00000000-0000-4000-c183-000000000002', 'staff');
insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth) values
  ((select v from t), '00000000-0000-4000-c183-000000000001', 'https://push.test/183-owner', repeat('p', 40), 'auth-test-183o'),
  ((select v from t), '00000000-0000-4000-c183-000000000002', 'https://push.test/183-staff', repeat('p', 40), 'auth-test-183s');

do $$
declare
  biz uuid := (select v from t);
  today date := (now() at time zone 'Africa/Lagos')::date;
  r record; sid uuid; st uuid;
begin
  assert not exists (select 1 from public.waiting_nudges() where business_id = biz), 'nothing waiting: no nudge';

  -- Only just happened: not yet.
  insert into public.quote_requests (business_id, service_name, first_name, phone) values (biz, 'Bridal makeup', 'Newbie', '+2348031830001');
  insert into public.booking_starts (business_id, phone, first_name, service_name, starts_at) values (biz, '+2348031830002', 'Fresh', 'Glam', now() + interval '3 days');
  insert into public.sales (business_id, name, item, total_kobo, phone) values (biz, 'Today', 'Glam', 500000, '+2348031830003');
  assert not exists (select 1 from public.waiting_nudges() where business_id = biz), 'today''s own things aren''t late';

  -- Left waiting.
  insert into public.quote_requests (business_id, service_name, first_name, phone, created_at) values (biz, 'Bridal makeup', 'Ada', '+2348031830004', now() - interval '2 days');
  insert into public.booking_starts (business_id, phone, first_name, service_name, starts_at, started_at)
    values (biz, '+2348031830005', 'Tola', 'Glam', now() + interval '3 days', now() - interval '2 days') returning id into st;
  insert into public.sales (business_id, name, item, total_kobo, phone, at) values (biz, 'Bisi', 'Glam', 600000, '+2348031830006', now() - interval '4 days') returning id into sid;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (sid, biz, 200000, 'cash');
  -- No number: there's no one to remind.
  insert into public.sales (business_id, name, item, total_kobo, at) values (biz, 'Walkin', 'Glam', 900000, now() - interval '4 days');
  select * into r from public.waiting_nudges() where business_id = biz;
  assert r.quotes = 1 and r.quote_name = 'Ada' and r.starts = 1 and r.start_name = 'Tola' and r.to_check = 0, row_to_json(r)::text;
  assert r.owed = 1 and r.owed_kobo = 400000 and r.owed_name = 'Bisi', 'what is left: ' || row_to_json(r)::text;
  assert row_to_json(r)::text not like '%+234%', 'never a number';
  assert jsonb_array_length(r.subscriptions) = 1 and r.subscriptions -> 0 ->> 'endpoint' = 'https://push.test/183-owner', 'the owner''s phone only';

  -- Handled: it drops off.
  insert into public.job_marks (business_id, kind, ref) values (biz, 'owed', sid::text);
  insert into public.follow_up_marks (business_id, phone, kind, ref) values (biz, '+2348031830005', 'started', st::text);
  select * into r from public.waiting_nudges() where business_id = biz;
  assert r.owed = 0 and r.starts = 0 and r.quotes = 1, 'reminded and messaged: ' || row_to_json(r)::text;
  -- The balance comes back once the reminder has rested.
  update public.job_marks set done_at = now() - interval '4 days' where business_id = biz;
  select * into r from public.waiting_nudges() where business_id = biz;
  assert r.owed = 1, 'back after 3 days';

  -- It takes the check-in's place, and rests for 3 days.
  assert exists (select 1 from public.midday_checkins() where business_id = biz), 'the check-in would go';
  assert public.waiting_nudge_sent(biz, today), 'sent';
  assert not public.waiting_nudge_sent(biz, today), 'once';
  assert not exists (select 1 from public.midday_checkins() where business_id = biz), 'instead of the check-in';
  assert not exists (select 1 from public.waiting_nudges() where business_id = biz), 'resting';
  assert exists (select 1 from public.waiting_nudges(true) where business_id = biz), 'again, in development';
  delete from public.midday_checkins_sent where business_id = biz;
  update public.waiting_nudges_sent set day = today - 2 where business_id = biz;
  assert not exists (select 1 from public.waiting_nudges() where business_id = biz) and not public.waiting_nudge_sent(biz, today), '2 days is too soon';
  update public.waiting_nudges_sent set day = today - 3 where business_id = biz;
  assert exists (select 1 from public.waiting_nudges() where business_id = biz), '3 days later';

  -- Never on top of a check-in that already went.
  perform public.midday_checkin_sent(biz, today);
  assert not exists (select 1 from public.waiting_nudges() where business_id = biz), 'the check-in went already';

  update public.push_subscriptions set remind_midday = false where business_id = biz;
  assert not exists (select 1 from public.waiting_nudges(true) where business_id = biz), 'switched off';
end $$;

set local role authenticated;
do $$
begin
  begin perform 1 from public.waiting_nudges(); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.waiting_nudge_sent((select v from t), current_date); assert false, 'server only'; exception when insufficient_privilege then null; end;
end $$;
rollback;
