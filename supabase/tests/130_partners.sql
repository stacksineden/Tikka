-- Partners (20261231320000_partners.sql): Tikka admin adds partners with their own code; a new
-- business that signs up through the partner's /join link is linked to them (never twice, never an
-- old business, never a paused partner, and a business invite still works); the partner earns ₦1,000
-- for a business's first live online deposit and 30% of its paid Plus in its first 12 months; payouts
-- are recorded. Admins only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c130-000000000001', 'admin130@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c130-000000000002', 'inviter130@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c130-000000000003', 'new130@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c130-000000000004', 'old130@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c130-000000000005', 'later130@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c130-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000002","role":"authenticated"}', true);
insert into t select 'inviter', public.create_business('Inviter', 'inviter130', 'IN', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
insert into t select 'invcode', null;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000003","role":"authenticated"}', true);
insert into t select 'new', public.create_business('New', 'new130', 'NW', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000004","role":"authenticated"}', true);
insert into t select 'old', public.create_business('Old', 'old130', 'OL', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000005","role":"authenticated"}', true);
insert into t select 'later', public.create_business('Later', 'later130', 'LA', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
update public.businesses set created_at = now() - interval '8 days' where id = (select v from t where k = 'old');
update public.businesses set referral_code = 'inv130' where id = (select v from t where k = 'inviter');

-- Only admins manage partners.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.admin_save_partner(null, 'Ada', '+2348031300001', 'ada', null);
    assert false, 'an owner can''t add a partner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_partners();
    assert false, 'an owner can''t list partners';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000001","role":"authenticated"}', true);
do $$
declare
  r jsonb;
begin
  r := public.admin_save_partner(null, 'Ada Okoro', '+2348031300001', ' ADA ', 'Knows many salons in Ibadan');
  assert (r ->> 'ok')::boolean, 'added: ' || r::text;
  insert into t values ('ada', (r ->> 'id')::uuid);
  assert public.admin_save_partner(null, 'Bisi', '+2348031300002', 'ada', null) ->> 'error' = 'code_taken', 'codes are unique';
  assert public.admin_save_partner(null, 'Bisi', '+2348031300002', 'inv130', null) ->> 'error' = 'code_taken', 'never a business''s invite code';
  assert public.admin_save_partner(null, 'Bisi', '0803', 'bisi', null) ->> 'error' = 'phone', 'phones are checked';
  assert public.admin_save_partner(null, 'Bisi', '+2348031300002', 'b!', null) ->> 'error' = 'code', 'codes are letters and numbers';
  assert public.admin_save_partner(null, 'B', '+2348031300002', 'bisi', null) ->> 'error' = 'name', 'names are checked';
  r := public.admin_save_partner(null, 'Bisi', '+2348031300002', 'bisi', null);
  insert into t values ('bisi', (r ->> 'id')::uuid);
  perform public.admin_pause_partner((r ->> 'id')::uuid, true);
  -- Changing a partner keeps their own code.
  assert (public.admin_save_partner((select v from t where k = 'ada'), 'Ada Okoro', '+2348031300001', 'ada', null) ->> 'ok')::boolean, 'saved again';
end $$;
reset role;

-- New businesses come through links.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000003","role":"authenticated"}', true);
do $$
declare
  b uuid := (select v from t where k = 'new');
begin
  assert public.record_referral(b, 'ADA'), 'joined through Ada';
  assert not public.record_referral(b, 'ada'), 'once';
  assert not public.record_referral(b, 'inv130'), 'not a business invite as well';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000004","role":"authenticated"}', true);
do $$
begin
  assert not public.record_referral((select v from t where k = 'old'), 'ada'), 'a business older than 7 days';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000005","role":"authenticated"}', true);
do $$
declare
  b uuid := (select v from t where k = 'later');
begin
  assert not public.record_referral(b, 'bisi'), 'a paused partner';
  assert not public.record_referral(b, 'nope'), 'an unknown code';
  assert public.record_referral(b, 'inv130'), 'a business invite still works';
  begin
    perform public.record_referral((select v from t where k = 'new'), 'ada');
    assert false, 'only the owner';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$
begin
  assert (select partner_id from public.partner_referrals where business_id = (select v from t where k = 'new')) = (select v from t where k = 'ada'), 'linked to Ada';
  assert not exists (select 1 from public.partner_referrals where business_id in (select v from t where k in ('old', 'later'))), 'nobody else';
  assert exists (select 1 from public.referrals where referred_id = (select v from t where k = 'later')), 'Later is the inviter''s';
end $$;

-- What Ada earned: a live online deposit (₦1,000), a test one doesn't count; Plus ₦10,000 now and
-- ₦10,000 more than 12 months after joining (only the first counts: ₦3,000).
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token, status, deposit_paid_at, deposit_mode, deposit_paid_kobo)
select (select v from t where k = 'new'), 'Soft glam', 90, now() + interval '2 days', now() + interval '2 days 90 minutes', 'Tolu', ph, 'page', code, md5('t130' || code), 'booked', now() - interval '1 day', mode, 600000
from (values ('+2348031300011', 'BK-PTAAAA', 'live'), ('+2348031300012', 'BK-PTAAAC', 'test')) x(ph, code, mode);
insert into public.payments (business_id, kind, amount_kobo, paystack_reference, status, paid_at, plus_days)
values ((select v from t where k = 'new'), 'plus', 1000000, 'plus130a', 'paid', now(), 30),
       ((select v from t where k = 'new'), 'plus', 1000000, 'plus130b', 'paid', now() + interval '13 months', 30),
       ((select v from t where k = 'new'), 'plus', 1000000, 'plus130c', 'pending', null, 30);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c130-000000000001","role":"authenticated"}', true);
do $$
declare
  p jsonb;
  b jsonb;
begin
  assert public.admin_record_partner_payout((select v from t where k = 'ada'), 150000, null, 'Transfer') ->> 'ok' = 'true', 'a payout';
  assert public.admin_record_partner_payout((select v from t where k = 'ada'), 0, null, null) ->> 'error' = 'amount', 'amounts are checked';
  assert public.admin_record_partner_payout((select v from t where k = 'ada'), 150000, (now() at time zone 'Africa/Lagos')::date + 2, null) ->> 'error' = 'date', 'not ahead';
  select x into p from jsonb_array_elements(public.admin_partners()) x where x ->> 'code' = 'ada';
  assert jsonb_array_length(p -> 'businesses') = 1, 'one business: ' || p::text;
  b := p -> 'businesses' -> 0;
  assert b ->> 'slug' = 'new130' and b ->> 'first_deposit_at' is not null, 'the live deposit: ' || b::text;
  assert (b ->> 'plus_kobo')::int = 1000000, 'Plus in the first 12 months: ' || b::text;
  assert (p ->> 'bonus_kobo')::int = 0, 'no bonus: partners earn only from Tikka Plus (140)';
  assert (p ->> 'share_kobo')::int = 300000, '30% of ₦10,000';
  assert (p ->> 'paid_out_kobo')::int = 150000, 'paid out';
  select x into p from jsonb_array_elements(public.admin_partners()) x where x ->> 'code' = 'bisi';
  assert p ->> 'paused_at' is not null and jsonb_array_length(p -> 'businesses') = 0, 'Bisi is paused with none';
end $$;
reset role;

-- A new business invite code never takes a partner's.
do $$
begin
  assert (select count(*) from public.partners where code in (select referral_code from public.businesses where referral_code is not null)) = 0, 'no clash';
end $$;

rollback;
