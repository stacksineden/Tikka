-- Page visits (20261227110000_page_visits.sql): one per visitor per business per day, never for a
-- suspended or demo business, numbers for the owner only, and the weekly push only for businesses
-- with visits and an owner's phone turned on.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c101-000000000001', 'owner101@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c101-000000000002', 'other101@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c101-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Visits', 'visits101', 'VI', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  s jsonb;
begin
  assert public.record_page_visit(biz, 'visitor-aaaa', 'instagram'), 'first visit counts';
  assert not public.record_page_visit(biz, 'visitor-aaaa', 'whatsapp'), 'same visitor, same day: once';
  assert public.record_page_visit(biz, 'visitor-bbbb', 'whatsapp'), 'second visitor';
  assert public.record_page_visit(biz, 'visitor-cccc', 'nonsense'), 'unknown source';
  assert (select source from public.page_visits where visitor_hash = 'visitor-cccc') = 'other', 'unknown source becomes other';
  assert not public.record_page_visit(biz, 'x', 'direct'), 'visitor hash too short';
  -- Last week's visits, for the comparison.
  insert into public.page_visits (business_id, day, visitor_hash, source)
  values (biz, (now() at time zone 'Africa/Lagos')::date - 9, 'visitor-old1', 'direct');

  update public.businesses set suspended = true where id = biz;
  assert not public.record_page_visit(biz, 'visitor-dddd', 'direct'), 'a suspended business isn''t counted';
  update public.businesses set suspended = false where id = biz;
end $$;

-- The owner sees the numbers; another signed-in person doesn't.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c101-000000000001","role":"authenticated"}', true);
do $$
declare
  s jsonb := public.page_visit_stats((select v from t where k = 'biz'));
begin
  assert (s ->> 'today')::int = 3, 'three today: ' || s::text;
  assert (s ->> 'week')::int = 3, 'three this week';
  assert (s ->> 'prev_week')::int = 1, 'one the week before';
  assert (s ->> 'month')::int = 4, 'four in 30 days';
  assert jsonb_array_length(s -> 'days') = 14, 'fourteen days';
  assert (s -> 'sources' -> 0 ->> 'visits')::int = 1, 'sources listed';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c101-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.page_visit_stats((select v from t where k = 'biz'));
  raise exception 'another person read the visits';
exception when insufficient_privilege then null;
end $$;
-- Nobody signed in reads the table or records a visit directly.
do $$
begin
  perform 1 from public.page_visits;
  raise exception 'read page_visits directly';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role anon;
do $$
begin
  perform public.record_page_visit((select v from t where k = 'biz'), 'visitor-eeee', 'direct');
  raise exception 'anon recorded a visit directly';
exception when insufficient_privilege then null;
end $$;
reset role;

-- The weekly push: only with an owner's phone turned on.
do $$
begin
  assert not exists (select 1 from public.page_visit_digest() where business_id = (select v from t where k = 'biz')), 'no phone, no push';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
  values ((select v from t where k = 'biz'), '00000000-0000-4000-c101-000000000001', 'https://push.test/101', repeat('p', 40), 'auth-test-101');
  assert (select week from public.page_visit_digest() where business_id = (select v from t where k = 'biz')) = 3, 'this week''s visits';
  assert (select prev_week from public.page_visit_digest() where business_id = (select v from t where k = 'biz')) = 1, 'last week''s visits';
end $$;

rollback;
