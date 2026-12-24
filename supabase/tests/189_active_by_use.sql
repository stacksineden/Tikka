-- Active by use: photos and prices plus any real use in the last 14 days (a booking the owner added
-- counts); holds, cancelled and older ones don't; Tikka's own businesses never count; an owner-added
-- booking never earns the inviter a free month.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c189-000000000001', 'inviter189@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c189-000000000002', 'owner189@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c189-000000000003', 'admin189@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c189-000000000001","role":"authenticated"}', true);
insert into t select 'a', public.create_business('Inviter 189', 'inviter189', 'IV', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c189-000000000002","role":"authenticated"}', true);
insert into t select 'b', public.create_business('Owner 189', 'owner189', 'ON', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'b'), '[{"name":"Gel nails","price_kobo":1500000,"price_kind":"fixed","minutes":60}]');
reset role;
insert into public.referrals (referrer_id, referred_id) select (select v from t where k = 'a'), (select v from t where k = 'b');
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
select v, 'Gel nails', 60, now() + interval '2 days', now() + interval '2 days 1 hour', 'Ada', '+2348030890001', 'owner', 'booked', 'BK-PM6GVQ', 'zz9189zz9189zz9189zz9189' from t where k = 'b';

do $$
declare b uuid := (select v from t where k = 'b');
begin
  assert not private.is_active(b), 'no photos yet';
  insert into public.business_portfolio (business_id, kind, image_path, thumb_path)
  select b, 'photo', 'images/q' || g || '.webp', 'images/q' || g || 't.webp' from generate_series(1, 3) g;
  assert private.is_active(b), 'a booking the owner added counts';
  assert not private.earns_invite(b), 'but earns no free month';
  assert public.reward_referrals() = 0 or not exists (select 1 from public.referrals where referred_id = b and rewarded_at is not null), 'nothing rewarded';

  update public.bookings set status = 'held' where business_id = b;
  assert not private.is_active(b), 'a hold doesn''t count';
  update public.bookings set status = 'cancelled' where business_id = b;
  assert not private.is_active(b), 'nor a cancelled one';
  update public.bookings set status = 'booked', created_at = now() - interval '15 days' where business_id = b;
  assert not private.is_active(b), 'nor one from 15 days ago';
  insert into public.sales (business_id, name, item, total_kobo) values (b, 'Ada', 'Gel nails', 1500000);
  assert private.is_active(b), 'a recorded sale counts';

  update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c189-000000000002';
  assert not private.is_active(b), 'Tikka''s own business never counts';
end $$;
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c189-000000000003';
update public.profiles set is_admin = false where user_id = '00000000-0000-4000-c189-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c189-000000000003","role":"authenticated"}', true);
do $$
declare x jsonb;
begin
  select e into x from jsonb_array_elements(public.admin_active_businesses()) e where e ->> 'slug' = 'owner189';
  assert (x ->> 'active')::boolean and (x ->> 'sales')::int = 1 and (x ->> 'added')::int = 0, 'admin sees why: ' || x::text;
end $$;
reset role;
rollback;
