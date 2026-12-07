-- The homepage's totals add up (20261231220000): every payment counts once, drop money plus other
-- money is the total, a payment link used as a deposit counts once, test-mode links never count, and
-- Tikka's own businesses (internal) are left out.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
create temp table before (s jsonb);
insert into before select public.platform_stats();

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c121-000000000001', 'owner121@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c121-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Adds Up Studio', 'addsupstudio121', 'AU', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  s0 jsonb := (select s from before);
  s jsonb;
  bk uuid;
  sale uuid;
  link uuid;
begin
  -- A booking with a ₦5,000 deposit paid by a payment link (which made its own sale): counts once.
  insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, status, source, code, view_token)
  values (biz, 'Braids', 120, now() + interval '1 day', now() + interval '1 day 2 hours', 'Ada', '+2348031210001', 'booked', 'owner', 'BK-ACDEG3', 'tok121a')
  returning id into bk;
  insert into public.sales (business_id, name, item, total_kobo) values (biz, 'Ada', 'Deposit', 500000) returning id into sale;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (sale, biz, 500000, 'pay_link');
  insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode, status, paid_kobo, paid_at, sale_id)
  values (biz, 'addsup121a', 500000, 'Deposit', 'ACCT_test', 'live', 'paid', 500000, now(), sale) returning id into link;
  update public.bookings set deposit_paid_kobo = 500000, deposit_paid_at = now(), deposit_method = 'pay_link', deposit_pay_link = link where id = bk;

  -- A ₦3,000 cash sale counts; a ₦9,000 test-mode payment link's sale doesn't.
  insert into public.sales (business_id, name, item, total_kobo) values (biz, 'Bisi', 'Wash', 300000) returning id into sale;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (sale, biz, 300000, 'cash');
  insert into public.sales (business_id, name, item, total_kobo) values (biz, 'Chi', 'Test', 900000) returning id into sale;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (sale, biz, 900000, 'pay_link');
  insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode, status, paid_kobo, paid_at, sale_id)
  values (biz, 'addsup121b', 900000, 'Test', 'ACCT_test', 'test', 'paid', 900000, now(), sale);

  s := public.platform_stats();
  assert (s ->> 'other_kobo')::bigint - (s0 ->> 'other_kobo')::bigint = 800000, 'the deposit once and the cash sale, not the test link: ' || s::text;
  assert (s ->> 'drop_kobo')::bigint = (s0 ->> 'drop_kobo')::bigint, 'none of it is drop money';
  assert (s ->> 'total_kobo')::bigint = (s ->> 'drop_kobo')::bigint + (s ->> 'other_kobo')::bigint, 'drop money plus other money is the total';
  assert (s ->> 'bookings')::int - (s0 ->> 'bookings')::int = 1, 'the booking counts';

  update public.businesses set internal = true where id = biz;
  s := public.platform_stats();
  assert (s ->> 'total_kobo')::bigint = (s0 ->> 'total_kobo')::bigint, 'Tikka''s own businesses never count';
  assert (s ->> 'bookings')::int = (s0 ->> 'bookings')::int, 'nor their bookings';
end $$;

rollback;
