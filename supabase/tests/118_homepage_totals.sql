-- The homepage's live totals (20261231190000): bookings and their money count for real businesses
-- only; cancelled bookings and test deposits don't; a Tikka's booking counts towards drops.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
create temp table before (s jsonb);
insert into before select public.platform_stats();

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c118-000000000001', 'owner118@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c118-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Totals Studio', 'totalsstudio118', 'TS', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  s0 jsonb := (select s from before);
  s jsonb;
begin
  insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, status, source, code, view_token, deposit_paid_kobo, deposit_paid_at, deposit_mode)
  values (biz, 'Braids', 120, now() + interval '1 day', now() + interval '1 day 2 hours', 'Ada', '+2348031180001', 'booked', 'page', 'BK-ACDEF3', 'tok118a', 500000, now(), 'live'),
         (biz, 'Braids', 120, now() + interval '2 days', now() + interval '2 days 2 hours', 'Bisi', '+2348031180002', 'booked', 'page', 'BK-ACDEF4', 'tok118b', 700000, now(), 'test'),
         (biz, 'Braids', 120, now() + interval '3 days', now() + interval '3 days 2 hours', 'Chi', '+2348031180003', 'cancelled', 'page', 'BK-ACDEF6', 'tok118c', 900000, now(), 'live');
  s := public.platform_stats();
  assert (s ->> 'bookings')::int - (s0 ->> 'bookings')::int = 2, 'two bookings count, not the cancelled one: ' || s::text;
  assert (s ->> 'booking_kobo')::bigint - (s0 ->> 'booking_kobo')::bigint = 500000, 'only the live deposit counts: ' || s::text;
  assert (s ->> 'drop_kobo')::bigint = (s0 ->> 'drop_kobo')::bigint, 'bookings without a Tikka are not drop money';

  update public.businesses set is_demo = true where id = biz;
  s := public.platform_stats();
  assert (s ->> 'bookings')::int = (s0 ->> 'bookings')::int, 'demo businesses never count';
end $$;

rollback;
