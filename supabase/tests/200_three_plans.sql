-- Free, Tikka Plus and Tikka Pro (20261231995000_three_plans.sql): prices and plans; paid days are never
-- lost when moving between them; space held at once; 1 staff member below Pro; nobody is taken off when a
-- plan ends; gifts by plan; the reminder names the plan that ends first; owners can't write their own plan.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c200-000000000001', 'a200@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c200-000000000002', 's200@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c200-000000000003', 'admin200@test.tikka', 'authenticated', 'authenticated');
insert into public.profiles (user_id, is_admin) values ('00000000-0000-4000-c200-000000000003', true) on conflict (user_id) do update set is_admin = true;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c200-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Lash Room', 'lash200', 'LR', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
with k as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
  values ((select v from t where k = 'biz'), 'Lashes', 60, now() - interval '1 day', now() - interval '23 hours', 'Bimpe', '+2348032000001', 'page', 'arrived', 'BK-ACDEH4', 'pass200a') returning id)
insert into t select 'bk', id from k;

-- Buying: the server's price and plan. Free: 1 GB, and sending works.
set local role authenticated;
do $$
declare b uuid := (select v from t where k = 'biz'); r jsonb; d uuid;
begin
  r := public.plus_state(b);
  assert r ->> 'plan' is null and (r ->> 'price_kobo')::int = 1000000 and (r ->> 'pro_kobo')::int = 2500000 and (r ->> 'quarter_kobo')::int = 6500000, r::text;
  assert (r ->> 'space_limit')::bigint = 1000000000 and (r ->> 'space_used')::bigint = 0, 'free space';
  r := public.open_delivery(b, (select v from t where k = 'bk'));
  assert r ->> 'kind' = 'open' and (r ->> 'limit')::bigint = 1000000000, r::text;
  d := (r #>> '{delivery,id}')::uuid;
  insert into t values ('d', d);
  assert public.add_client_file(d, 'a.mp4', 'video', 'video/mp4', 900000000, 'v1') ->> 'kind' = 'added', 'fits';
  assert public.add_client_file(d, 'b.mp4', 'video', 'video/mp4', 200000000, 'v2') ->> 'kind' = 'too_big', 'over 1 GB';
  assert public.save_booking_person(b, null, 'Tola') ->> 'kind' = 'needs_plus', 'people need a plan';
  assert public.invite_staff(b, 'one200@test.tikka') ->> 'kind' = 'invited', 'one on Free';
  assert public.invite_staff(b, 'two200@test.tikka') ->> 'kind' = 'needs_pro', 'not two';
  insert into t values ('pay1', (public.buy_plus(b, 'monthly') ->> 'payment_id')::uuid), ('pay2', (public.buy_plus(b, 'pro') ->> 'payment_id')::uuid), ('pay3', (public.buy_plus(b, 'monthly') ->> 'payment_id')::uuid);
  begin perform public.buy_plus(b, 'studio'); assert false, 'unknown plan'; exception when check_violation then null; end;
  begin update public.businesses set pro_until = now() + interval '1 year' where id = b; assert false, 'owners cannot'; exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$
declare b uuid := (select v from t where k = 'biz'); p public.payments; x public.businesses;
begin
  -- A month of Plus.
  select * into p from public.payments where id = (select v from t where k = 'pay1');
  assert p.amount_kobo = 1000000 and p.plus_plan = 'plus', 'plus price';
  perform public.complete_payment(p.paystack_reference, p.amount_kobo);
  select * into x from public.businesses where id = b;
  assert x.plus_until = now() + interval '30 days' and x.pro_until is null, 'on Plus';
  assert private.has_plus(b) and not private.has_pro(b) and private.space_limit(b) = 50000000000, '50 GB';
  -- Then Pro the same day: Pro now, and the 30 days of Plus follow it.
  select * into p from public.payments where id = (select v from t where k = 'pay2');
  assert p.amount_kobo = 2500000 and p.plus_plan = 'pro', 'pro price';
  perform public.complete_payment(p.paystack_reference, p.amount_kobo);
  select * into x from public.businesses where id = b;
  assert x.pro_until = now() + interval '30 days' and x.plus_until = now() + interval '60 days', 'no days lost';
  assert private.has_pro(b) and private.space_limit(b) = 200000000000, '200 GB';
  -- Paid twice by Paystack: counted once.
  perform public.complete_payment(p.paystack_reference, p.amount_kobo);
  assert (select pro_until from public.businesses where id = b) = now() + interval '30 days', 'once';
  -- Plus bought while on Pro waits until Pro ends.
  select * into p from public.payments where id = (select v from t where k = 'pay3');
  perform public.complete_payment(p.paystack_reference, p.amount_kobo);
  select * into x from public.businesses where id = b;
  assert x.pro_until = now() + interval '30 days' and x.plus_until = now() + interval '90 days', 'after Pro';
end $$;

-- Pro: the whole team.
set local role authenticated;
do $$
declare b uuid := (select v from t where k = 'biz');
begin
  assert public.plus_state(b) ->> 'plan' = 'pro' and public.plus_state(b) ->> 'pro_until' is not null, 'state says Pro';
  assert public.invite_staff(b, 'two200@test.tikka') ->> 'kind' = 'invited', 'two on Pro';
  assert public.save_booking_person(b, null, 'Tola') ->> 'kind' = 'saved' and public.save_booking_person(b, null, 'Ada') ->> 'kind' = 'saved', 'everyone on Pro';
  assert public.add_client_file((select v from t where k = 'd'), 'b.mp4', 'video', 'video/mp4', 60000000000 - 10000000001, 'v3') ->> 'kind' = 'added', 'plenty of room';
end $$;
reset role;

-- Pro ends, Plus goes on: nobody is taken off, files stay, only adding stops.
update public.businesses set pro_until = now() - interval '1 minute' where id = (select v from t where k = 'biz');
set local role authenticated;
do $$
declare b uuid := (select v from t where k = 'biz'); r jsonb;
begin
  r := public.plus_state(b);
  assert r ->> 'plan' = 'plus' and r -> 'pro_until' = 'null'::jsonb and (r ->> 'space_used')::bigint > (r ->> 'space_limit')::bigint, r::text;
  assert (select count(*) from jsonb_array_elements(public.booking_people(b))) = 3, 'still three';
  assert public.save_booking_person(b, null, 'Kemi') ->> 'kind' = 'needs_pro', 'no more people';
  assert public.save_booking_person(b, (select (p ->> 'id')::uuid from jsonb_array_elements(public.booking_people(b)) p where p ->> 'name' = 'Ada'), 'Adaeze') ->> 'kind' = 'saved', 'names can change';
  assert public.add_client_file((select v from t where k = 'd'), 'c.jpg', 'photo', 'image/jpeg', 1000, 'p1') ->> 'kind' = 'too_big', 'full';
  assert public.add_client_file((select v from t where k = 'd'), 'a.mp4', 'video', 'video/mp4', 900000000, 'v1') ->> 'kind' = 'added', 'one already counted carries on';
  assert public.delete_delivery((select v from t where k = 'd')), 'deleted';
  assert (public.plus_state(b) ->> 'space_used')::bigint = 0, 'deleting gives the room back';
end $$;

-- Tikka admin: gifts by plan, prices, the list.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c200-000000000003","role":"authenticated"}', true);
do $$
declare b uuid := (select v from t where k = 'biz');
begin
  perform public.admin_gift_plus(b, 10);
  perform public.admin_gift_plus(b, 5, 'Early buyer', 'pro');
  perform public.admin_save_plan_prices(1100000, 2600000, 6600000);
  assert exists (select 1 from jsonb_array_elements(public.admin_plus() -> 'businesses') x where x ->> 'slug' = 'lash200' and (x ->> 'pro')::boolean), 'listed as Pro';
end $$;
reset role;
do $$
declare b uuid := (select v from t where k = 'biz'); x public.businesses;
begin
  select * into x from public.businesses where id = b;
  assert x.plus_until = now() + interval '105 days' and x.pro_until = now() + interval '5 days', 'gifts';
  assert (select string_agg(price_kobo::text, ',' order by id) from public.plus_prices where id in ('monthly', 'pro', 'quarter')) = '1100000,2600000,6600000', 'prices';
  -- Brought forward by admin: Pro never outlasts it.
  update public.businesses set plus_until = now() + interval '3 days' where id = b;
  assert (select pro_until = plus_until from public.businesses where id = b), 'Pro within';
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth) values (b, '00000000-0000-4000-c200-000000000001', 'https://push.test/200', repeat('k', 87), repeat('a', 22));
  assert exists (select 1 from public.plus_reminders() r where r.business_id = b and r.kind = 'three_days' and r.plan = 'pro'), 'reminder names Pro';
end $$;

-- Someone else's business, or staff, can't buy, gift or read it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c200-000000000002","role":"authenticated"}', true);
do $$
declare b uuid := (select v from t where k = 'biz');
begin
  begin perform public.buy_plus(b, 'pro'); assert false, 'not theirs'; exception when insufficient_privilege then null; end;
  begin perform public.plus_state(b); assert false, 'not theirs'; exception when insufficient_privilege then null; end;
  begin perform public.admin_gift_plus(b, 5, null, 'pro'); assert false, 'not admin'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_plan_prices(1, 1, 1); assert false, 'not admin'; exception when insufficient_privilege then null; end;
end $$;
rollback;
