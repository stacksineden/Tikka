-- Bring a friend (20261231370000_bring_a_friend.sql): Tikka Plus; off until the owner turns it on;
-- links only for customers who came in; a new friend booking through a link is recorded with both
-- rewards (the friend's welcome, used once); the reason-to-come-back block carries the link; owners
-- only; forgetting a person deletes their link.
begin;

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c135-000000000001', 'owner135@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c135-000000000002', 'staff135@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c135-000000000003', 'admin135@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c135-000000000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c135-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Friend Test', 'friend135', 'FT', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF')::text;
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v::uuid from t where k = 'biz'), '00000000-0000-4000-c135-000000000002', 'staff');

-- Ada came in (her booking marked Arrived); Zed only booked.
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, status, source, code, view_token)
values ((select v::uuid from t where k = 'biz'), 'Soft glam', 90, now() - interval '3 days', now() - interval '3 days' + interval '90 minutes', 'Ada', '+2348135000001', 'arrived', 'owner', 'BK-ACDEF3', 'tok135ada'),
       ((select v::uuid from t where k = 'biz'), 'Soft glam', 90, now() + interval '3 days', now() + interval '3 days' + interval '90 minutes', 'Zed', '+2348135000009', 'booked', 'owner', 'BK-ACDEF4', 'tok135zed');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c135-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
begin
  assert public.save_friend_program(biz, '{"kind":"amount","kobo":200000}', '{"kind":"own","text":"Free lash fill"}', true) ->> 'kind' = 'plus', 'needs Tikka Plus';
end $$;
reset role;
update public.businesses set plus_until = now() + interval '30 days' where id = (select v::uuid from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c135-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
begin
  assert public.save_friend_program(biz, null, '{"kind":"own","text":"Free lash fill"}', false) ->> 'kind' = 'bad_reward', 'the friend gets something';
  assert public.save_friend_program(biz, '{"kind":"amount","kobo":200000}', '{"kind":"own","text":"Free lash fill"}', false) ->> 'kind' = 'saved', 'saved';
  assert not (public.get_friend_program(biz) ->> 'on')::boolean, 'off until they turn it on';
end $$;
reset role;

set local role service_role;
do $$
begin
  assert public.friend_invite('notatoken1234') is null, 'no such link';
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c135-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
  tok text;
begin
  assert public.set_friend_on(biz, true), 'turned on';
  -- Phase 1 fix: a customer without a next-visit reward still gets the counter's prompt.
  assert public.next_visit_prompt(biz, 'BK-ACDEF3') ->> 'kind' = 'prompt', 'prompt: ' || (public.next_visit_prompt(biz, 'BK-ACDEF3'))::text;
  tok := public.friend_link(biz, '+2348135000001');
  assert tok ~ '^[A-Za-z0-9]{12}$', 'Ada has a link';
  assert public.friend_link(biz, '+2348135000001') = tok, 'the same link each time';
  assert public.friend_link(biz, '+2348135000009') is null, 'Zed hasn''t come in yet';
  assert (public.friend_links_of(biz) ->> '+2348135000001') = tok, 'listed';
  insert into t values ('tok', tok);
end $$;
reset role;

-- The friend's side: who sent them, then Bola books through the link.
set local role service_role;
do $$
declare
  inv jsonb := public.friend_invite((select v from t where k = 'tok'));
begin
  assert inv ->> 'from' = 'Ada' and inv -> 'welcome' ->> 'kobo' = '200000' and inv ->> 'slug' = 'friend135', 'invite: ' || coalesce(inv::text, 'null');
  assert inv::text not like '%8135%', 'never a number';
end $$;
reset role;
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, status, source, code, view_token)
values ((select v::uuid from t where k = 'biz'), 'Soft glam', 90, now() + interval '5 days', now() + interval '5 days' + interval '90 minutes', 'Bola', '+2348135000002', 'booked', 'page', 'BK-ACDEF6', 'tok135bola');
insert into t select 'bola', id::text from public.bookings where view_token = 'tok135bola';
set local role service_role;
do $$
declare
  tok text := (select v from t where k = 'tok');
begin
  assert public.record_loyalty_referral(tok, (select v::uuid from t where k = 'bola')) ->> 'kind' = 'saved', 'Bola is Ada''s friend';
  assert public.record_loyalty_referral(tok, (select v::uuid from t where k = 'bola')) ->> 'kind' in ('not_new', 'already'), 'once';
  assert public.record_loyalty_referral(tok, (select id from public.bookings where view_token = 'tok135ada')) ->> 'kind' in ('self', 'bad'), 'not herself';
  -- The pass after Ada's visit carries her link.
  assert public.come_back('booking', 'tok135ada') -> 'friend' ->> 'token' = tok, 'come back: ' || (public.come_back('booking', 'tok135ada'))::text;
  assert public.come_back('booking', 'tok135zed') -> 'friend' is null or public.come_back('booking', 'tok135zed') -> 'friend' = 'null'::jsonb, 'not for Zed';
end $$;
reset role;

-- Bola's welcome is used once, and only by Bola.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c135-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
  ref uuid;
begin
  select (r ->> 'id')::uuid into ref from jsonb_array_elements(public.get_loyalty(biz) -> 'referrals') r where r ->> 'friend' = '+2348135000002';
  assert ref is not null, 'the owner sees the friend';
  assert public.use_loyalty_reward(biz, '+2348135000001', 'welcome', null, ref, '₦2,000 off any service', 200000) ->> 'kind' = 'bad', 'Ada can''t use Bola''s';
  assert public.use_loyalty_reward(biz, '+2348135000002', 'welcome', null, ref, '₦2,000 off any service', 200000) ->> 'kind' = 'saved', 'Bola''s welcome';
  assert public.use_loyalty_reward(biz, '+2348135000002', 'welcome', null, ref, '₦2,000 off any service', 200000) ->> 'kind' = 'used', 'once';
  assert public.use_loyalty_reward(biz, '+2348135000001', 'friend', null, ref, 'Free lash fill', 0) ->> 'kind' = 'saved', 'Ada''s thank-you, without a loyalty card';
  assert public.set_friend_on(biz, false), 'paused';
end $$;

-- Staff can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c135-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.friend_link((select v::uuid from t where k = 'biz'), '+2348135000001');
    assert false, 'staff never get links (they hold numbers)';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Paused: no invite.
set local role service_role;
do $$
begin
  assert public.friend_invite((select v from t where k = 'tok')) is null, 'paused';
end $$;
reset role;

-- Forgetting Ada deletes her link.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c135-000000000003","role":"authenticated"}', true);
select public.admin_forget_person('+2348135000001');
reset role;
do $$
begin
  assert not exists (select 1 from public.friend_links where phone = '+2348135000001'), 'forgotten';
end $$;

rollback;
