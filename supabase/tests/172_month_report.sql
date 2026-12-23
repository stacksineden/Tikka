-- The monthly report's alert (20261231760000_month_report.sql): only businesses that recorded
-- something in the month just finished (WAT), only owners' phones, once per business per month, the
-- Plus flag, never suspended ones, server only; and Things to do's 'report' mark.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c172-000000000001', 'owner172@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c172-000000000002', 'staff172@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c172-000000000003', 'quiet172@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c172-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Monthly', 'monthly172', 'MO', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c172-000000000003","role":"authenticated"}', true);
insert into t select 'quiet', public.create_business('Quiet', 'quiet172', 'QM', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c172-000000000002', 'staff');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  quiet uuid := (select v from t where k = 'quiet');
  r record;
begin
  -- 31 December 23:30 UTC is 1 January in Nigeria: not December's.
  insert into public.expenses (business_id, at, kind, kobo) values (quiet, '2026-12-31T23:30:00Z', 'Products', 100000);
  -- 1 December 00:30 in Nigeria is December's.
  insert into public.expenses (business_id, at, kind, kobo) values (biz, '2026-11-30T23:30:00Z', 'Products', 100000);
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c172-000000000002', 'https://push.test/172-staff', repeat('p', 40), 'auth-test-172s');
  assert not exists (select 1 from public.month_report_alerts('2027-01-01') where business_id = biz), 'staff phones don''t count';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values (biz, '00000000-0000-4000-c172-000000000001', 'https://push.test/172-owner', repeat('p', 40), 'auth-test-172o'),
         (quiet, '00000000-0000-4000-c172-000000000003', 'https://push.test/172-quiet', repeat('p', 40), 'auth-test-172q');

  select * into r from public.month_report_alerts('2027-01-01') where business_id = biz;
  assert r.month = '2026-12-01' and not r.plus, 'December, Free';
  assert jsonb_array_length(r.subscriptions) = 1 and r.subscriptions -> 0 ->> 'endpoint' = 'https://push.test/172-owner', 'only the owner''s phone';
  assert not exists (select 1 from public.month_report_alerts('2027-01-01') where business_id = quiet), 'nothing in December, no alert';
  assert exists (select 1 from public.month_report_alerts('2027-02-01') where business_id = quiet), 'January has it';

  update public.businesses set plus_until = now() + interval '5 days' where id = biz;
  assert (select plus from public.month_report_alerts('2027-01-01') where business_id = biz), 'on Tikka Plus';

  assert public.month_report_sent(biz, '2026-12-01'), 'first send recorded';
  assert not public.month_report_sent(biz, '2026-12-01'), 'second send refused';
  assert not exists (select 1 from public.month_report_alerts('2027-01-02') where business_id = biz), 'already sent';
  assert exists (select 1 from public.month_report_alerts('2027-01-02', true) where business_id = biz), 'again in development';

  update public.businesses set suspended = true where id = biz;
  assert not exists (select 1 from public.month_report_alerts('2027-01-02', true) where business_id = biz), 'suspended';
  update public.businesses set suspended = false where id = biz;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c172-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert public.mark_job(biz, 'report', '2026-12'), 'the report job is marked';
  assert public.job_marks(biz)::text like '%2026-12%', 'and read back';
  assert public.mark_job(biz, 'status', '2026-12-23'), 'other kinds still work';
  assert not public.mark_job(biz, 'nonsense', 'x'), 'unknown kinds don''t';
end $$;
do $$
begin
  perform 1 from public.month_report_alerts();
  raise exception 'an owner read month_report_alerts()';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.month_report_sent((select v from t where k = 'biz'), '2026-12-01');
  raise exception 'an owner marked a report sent';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
