-- A drop's online money counts payment links paid by direct transfer as well as live Paystack ones,
-- never test-mode ones; still owners only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c151-000000000001', 'owner151@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c151-000000000002', 'staff151@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c151-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Transfer Drop', 'transferdrop151', 'TD', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c151-000000000002', 'staff');
update public.businesses set verified = true where id = (select v from t where k = 'biz');

with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values ((select v from t where k = 'biz'), 'transfer-drop', 'Transfer drop', 10, 'once_per_drop', 0, now() - interval '1 day', now() + interval '10 days', 14, 'published', false)
  returning id
)
insert into t select 'drop', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'drop'), 'common', 'percent_off', 20, '20% off', 10);
select private.build_deck((select v from t where k = 'drop'));
select public.claim_on_page(public.create_claim_intent((select v from t where k = 'drop'), 'Rachael', false, 'v1', 'direct') ->> 'token', '+2348151000001');
insert into t select 'claim', id from public.claims where phone = '+2348151000001';

-- A ₦10,000 transfer link the owner confirmed, a live Paystack ₦6,000, a test-mode ₦5,000 and an
-- unpaid transfer link, all for her Tikka.
insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, claim_id, lead_id, subaccount_code, paystack_mode, pay_by, status, paid_kobo, paid_at, transfer_answer)
select (select v from t where k = 'biz'), x.token, x.amount, 'Soft glam', 'Rachael', c.id, c.lead_id, x.sub, x.mode, x.pay_by, x.status, x.paid, x.paid_at, x.answer
from public.claims c,
  (values ('transfer151a', 1000000, null, null, 'transfer', 'paid', 1000000, now(), 'received'),
          ('paystack151l', 600000, 'ACCT_151', 'live', 'paystack', 'paid', 600000, now(), null),
          ('paystack151t', 500000, 'ACCT_151', 'test', 'paystack', 'paid', 500000, now(), null),
          ('transfer151b', 1000000, null, null, 'transfer', 'open', null, null, null))
    as x(token, amount, sub, mode, pay_by, status, paid, paid_at, answer)
where c.id = (select v from t where k = 'claim');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c151-000000000001","role":"authenticated"}', true);
do $$
begin
  assert public.drop_paid_online((select v from t where k = 'drop')) = 1600000,
    'the transfer ₦10,000 and the live ₦6,000: ' || public.drop_paid_online((select v from t where k = 'drop'));
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c151-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.drop_paid_online((select v from t where k = 'drop'));
    assert false, 'staff never see results';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
