-- A plain payment link paid by bank transfer (Got it) can be used as a booking's deposit, counted
-- once (20261231460000_transfer_link_deposit.sql); test-mode card links still can't.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c143-000000000001', 'owner143@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c143-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Transfer Deposit', 'transferdep143', 'TD', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam makeup","price_kobo":1800000,"price_kind":"fixed","minutes":45}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '3 days', 'Tofunmi', '+2348029143347', true) ->> 'id')::uuid;
reset role;

-- Paid links as answer_link_transfer() and complete_pay_link() leave them: each its own sale.
create function pg_temp.paid_link(p_token text, p_kobo int, p_mode text, p_by text) returns uuid language plpgsql as $$
declare
  v_sale uuid;
  v_link uuid;
begin
  insert into public.sales (business_id, name, item, total_kobo, phone)
  values ((select v from t where k = 'biz'), 'Tofunmi', 'makeup', p_kobo, '+2348029143347') returning id into v_sale;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (v_sale, (select v from t where k = 'biz'), p_kobo, 'pay_link');
  insert into public.pay_links (business_id, token, amount_kobo, note, paystack_mode, pay_by, status, paid_kobo, paid_at, sale_id, phone, reference)
  values ((select v from t where k = 'biz'), p_token, p_kobo, 'makeup', p_mode, p_by, 'paid', p_kobo, now() - interval '1 hour', v_sale, '+2348029143347', 'tr_' || p_token)
  returning id into v_link;
  return v_link;
end $$;
insert into t select 'transfer', pg_temp.paid_link('tttttttttt', 1800000, null, 'transfer');
insert into t select 'cardtest', pg_temp.paid_link('cccccccccc', 500000, 'test', 'paystack');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  opts jsonb := public.deposit_link_options((select v from t where k = 'biz'), (select v from t where k = 'bk'));
begin
  assert jsonb_array_length(opts) = 1, 'the transfer payment is offered, the test card one is not';
  assert (opts -> 0 ->> 'id')::uuid = (select v from t where k = 'transfer'), 'the ₦18,000 transfer';
  assert public.use_link_as_deposit(biz, (select v from t where k = 'bk'), (select v from t where k = 'cardtest')) = 'not_allowed', 'never a test payment';
  assert public.use_link_as_deposit(biz, (select v from t where k = 'bk'), (select v from t where k = 'transfer')) = 'saved', 'linked';
  assert (select deposit_paid_kobo from public.bookings where id = (select v from t where k = 'bk')) = 1800000, 'deposit ₦18,000';
  assert (select deposit_method from public.bookings where id = (select v from t where k = 'bk')) = 'pay_link', 'by payment link';
  assert not exists (
    select 1 from jsonb_array_elements(private.ledger_json(biz) -> 'sales') s
    where (s ->> 'id')::uuid = (select sale_id from public.pay_links where id = (select v from t where k = 'transfer'))), 'counted once';
end $$;

rollback;
