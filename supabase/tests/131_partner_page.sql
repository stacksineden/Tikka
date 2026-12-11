-- Partners, part 2 (20261231330000_partner_page.sql): the partner's own page (server only, no phone
-- numbers), whose code it is for setup's "Did someone tell you about Tikka?", Tikka admin linking a
-- missed business by hand, and an owner's Invite page listing who joined.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c131-000000000001', 'admin131@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c131-000000000002', 'inviter131@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c131-000000000003', 'new131@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c131-000000000004', 'missed131@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c131-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000002","role":"authenticated"}', true);
insert into t select 'inviter', public.create_business('Inviter Glam', 'inviter131', 'IN', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000003","role":"authenticated"}', true);
insert into t select 'new', public.create_business('New Nails', 'new131', 'NN', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000004","role":"authenticated"}', true);
insert into t select 'missed', public.create_business('Missed Lashes', 'missed131', 'ML', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000001","role":"authenticated"}', true);
insert into t select 'ada', (public.admin_save_partner(null, 'Ada Okoro', '+2348031310001', 'ada131', null) ->> 'id')::uuid;
reset role;
update public.businesses set referral_code = 'inv131' where id = (select v from t where k = 'inviter');
update public.businesses set created_at = now() - interval '20 days' where id = (select v from t where k = 'missed');

-- Whose code: server only.
set local role anon;
do $$
begin
  begin
    perform public.referral_who('ada131');
    assert false, 'anon can''t ask whose code it is';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.partner_page('x');
    assert false, 'anon can''t read a partner page directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role service_role;
do $$
begin
  assert public.referral_who(' ADA131 ') = '{"kind": "partner", "name": "Ada Okoro"}'::jsonb, 'a partner''s code';
  assert public.referral_who('inv131') = '{"kind": "business", "name": "Inviter Glam"}'::jsonb, 'a business''s code';
  assert public.referral_who('nope') is null, 'nobody''s';
end $$;
reset role;

-- New Nails joins through the business invite; then Ada's link is too late for it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000003","role":"authenticated"}', true);
do $$ begin assert public.record_referral((select v from t where k = 'new'), 'inv131'), 'invited'; end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000002","role":"authenticated"}', true);
do $$
declare
  r jsonb := public.my_referral((select v from t where k = 'inviter'));
begin
  assert (r ->> 'joined')::int = 1 and r -> 'businesses' -> 0 ->> 'name' = 'New Nails', 'the inviter sees who joined: ' || r::text;
  assert (r -> 'businesses' -> 0 ->> 'active')::boolean = false, 'not active yet';
  begin
    perform public.admin_link_partner_business((select v from t where k = 'ada'), 'missed131');
    assert false, 'an owner can''t link businesses';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Missed Lashes is 20 days old: the link can't, Tikka admin can.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000004","role":"authenticated"}', true);
do $$ begin assert not public.record_referral((select v from t where k = 'missed'), 'ada131'), 'too old for the link'; end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c131-000000000001","role":"authenticated"}', true);
do $$
declare
  ada uuid := (select v from t where k = 'ada');
begin
  assert (public.admin_link_partner_business(ada, 'missed131') ->> 'ok')::boolean, 'linked by hand';
  assert public.admin_link_partner_business(ada, 'missed131') ->> 'error' = 'already_linked', 'once';
  assert public.admin_link_partner_business(ada, 'new131') ->> 'error' = 'already_linked', 'not one a business invited';
  assert public.admin_link_partner_business(ada, 'nobody131') ->> 'error' = 'no_business', 'a business that''s there';
end $$;
reset role;

-- Ada's page.
insert into public.payments (business_id, kind, amount_kobo, paystack_reference, status, paid_at, plus_days)
values ((select v from t where k = 'missed'), 'plus', 2500000, 'plus131a', 'paid', now(), 90);
insert into public.partner_payouts (partner_id, amount_kobo) values ((select v from t where k = 'ada'), 200000);
set local role service_role;
do $$
declare
  tok text := (select page_token from public.partners where code = 'ada131');
  p jsonb;
begin
  assert char_length(tok) = 24, 'a long private token';
  p := public.partner_page(tok);
  assert p ->> 'name' = 'Ada Okoro' and p ->> 'code' = 'ada131', 'who: ' || p::text;
  assert p::text not like '%+234%', 'never a phone number';
  assert jsonb_array_length(p -> 'businesses') = 1 and p -> 'businesses' -> 0 ->> 'name' = 'Missed Lashes', 'her business';
  assert (p ->> 'share_kobo')::int = 750000, '30% of ₦25,000';
  assert (p ->> 'bonus_kobo')::int = 0, 'no online deposit yet';
  assert (p ->> 'paid_out_kobo')::int = 200000 and jsonb_array_length(p -> 'payouts') = 1, 'what Tikka paid';
  assert public.partner_page('nope') is null, 'a wrong token is nothing';
end $$;
reset role;

rollback;
