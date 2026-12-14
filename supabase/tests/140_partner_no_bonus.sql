-- 140: partners earn only 30% of Tikka Plus (20261231430000_partner_no_bonus.sql, decided 14 Dec
-- 2026). A business that took a live deposit but never paid for Tikka Plus earns its partner
-- nothing; the first deposit still shows as a step; a Tikka Plus payment earns 30%, no bonus.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c140-000000000001', 'admin140@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c140-000000000002', 'owner140@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c140-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c140-000000000001","role":"authenticated"}', true);
insert into t select 'p', (public.admin_save_partner(null, 'Kemi Partner', '+2348031400001', 'kemi140', null) ->> 'id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c140-000000000002","role":"authenticated"}', true);
insert into t select 'b', public.create_business('Glow', 'glow140', 'GL', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
do $$ begin assert public.record_referral((select v from t where k = 'b'), 'kemi140'), 'linked to Kemi'; end $$;
reset role;

insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token, status, deposit_paid_at, deposit_mode, deposit_paid_kobo)
values ((select v from t where k = 'b'), 'Soft glam', 90, now() + interval '2 days', now() + interval '2 days 90 minutes', 'Tolu', '+2348031400011', 'page', 'BK-PTAAAD', md5('t140'), 'booked', now() - interval '1 day', 'live', 600000);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c140-000000000001","role":"authenticated"}', true);
do $$
declare p jsonb;
begin
  select x into p from jsonb_array_elements(public.admin_partners()) x where x ->> 'code' = 'kemi140';
  assert p -> 'businesses' -> 0 ->> 'first_deposit_at' is not null, 'the first deposit still shows: ' || p::text;
  assert (p ->> 'bonus_kobo')::int = 0, 'no bonus for a deposit: ' || p::text;
  assert (p ->> 'share_kobo')::int = 0, 'nothing without Tikka Plus';
end $$;
reset role;

insert into public.payments (business_id, kind, amount_kobo, paystack_reference, status, paid_at, plus_days)
values ((select v from t where k = 'b'), 'plus', 1000000, 'plus140a', 'paid', now(), 30);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c140-000000000001","role":"authenticated"}', true);
do $$
declare p jsonb;
begin
  select x into p from jsonb_array_elements(public.admin_partners()) x where x ->> 'code' = 'kemi140';
  assert (p ->> 'bonus_kobo')::int = 0 and (p ->> 'share_kobo')::int = 300000, '30% of ₦10,000 only: ' || p::text;
end $$;
reset role;

do $$
declare pg jsonb;
begin
  pg := public.partner_page((select page_token from public.partners where code = 'kemi140'));
  assert (pg ->> 'bonus_kobo')::int = 0 and (pg ->> 'share_kobo')::int = 300000, 'the page agrees: ' || pg::text;
end $$;

rollback;
