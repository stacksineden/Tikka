-- Forgetting a person counts and removes their booking reviews (and reports on them) and their
-- bookings, including one the owner added without a lead, and their "forgiven" record.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c106-000000000001', 'owner106@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c106-000000000002', 'admin106@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c106-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c106-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Forget', 'forget106', 'FG', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Braids","price_kobo":2000000,"price_kind":"fixed","minutes":120}]');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

-- A page booking with a lead (reviewed and reported), and one the owner added without a lead.
insert into t select 'lead', private.booking_lead((select v from t where k = 'biz'), '+2348030000106', 'Bisi');
with x as (
  insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, lead_id, source, code, view_token, status)
  values ((select v from t where k = 'biz'), (select v from t where k = 'svc'), 'Braids', 120, now() - interval '3 days', now() - interval '3 days' + interval '2 hours',
          'Bisi', '+2348030000106', (select v from t where k = 'lead'), 'page', 'BK-QQQQCA', md5('t106a'), 'arrived'),
         ((select v from t where k = 'biz'), (select v from t where k = 'svc'), 'Braids', 120, now() - interval '9 days', now() - interval '9 days' + interval '2 hours',
          'Bisi', '+2348030000106', null, 'owner', 'BK-QQQQCC', md5('t106b'), 'no_show')
  returning id, source)
insert into t select 'bk_' || source, id from x;
insert into public.reviews (booking_id, business_id, rating, body, display_name, service_name)
values ((select v from t where k = 'bk_page'), (select v from t where k = 'biz'), 5, 'Lovely', 'Bisi', 'Braids');
insert into public.reports (target_type, target_id, reason, reporter_business_id)
select 'review', id, 'Not a real customer', (select v from t where k = 'biz') from public.reviews where booking_id = (select v from t where k = 'bk_page');
insert into public.no_show_forgiven (business_id, phone) values ((select v from t where k = 'biz'), '+2348030000106');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c106-000000000002","role":"authenticated"}', true);
insert into res select 'forget', public.admin_forget_person('+2348030000106');
reset role;

do $$
declare c jsonb := (select v from res where k = 'forget');
begin
  assert (c ->> 'reviews')::int = 1, 'the booking review is counted: ' || c::text;
  assert (c ->> 'bookings')::int = 2, 'both bookings counted: ' || c::text;
  assert (c ->> 'forgiven')::int = 1, 'forgiven record: ' || c::text;
  assert not exists (select 1 from public.bookings where phone = '+2348030000106'), 'bookings gone, with or without a lead';
  assert not exists (select 1 from public.reviews where booking_id in ((select v from t where k = 'bk_page'), (select v from t where k = 'bk_owner'))), 'booking review gone';
  assert not exists (select 1 from public.reports where reason = 'Not a real customer' and reporter_business_id = (select v from t where k = 'biz')), 'its report gone';
  assert not exists (select 1 from public.no_show_forgiven where phone = '+2348030000106'), 'forgiven record gone';
  assert (select counts ->> 'reviews' from public.privacy_requests where kind = 'deleted' order by created_at desc limit 1) = '1', 'logged with the count';
end $$;

rollback;
