-- "Close this visit" (20261231520000_close_visit.sql): an old visit they came to, closed without counting
-- old money as today's: a payment link already paid becomes its deposit, money on top is recorded on the
-- day it was paid, what's still owed stays owed; the price is paid + more + owed; owners only; once.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c149-000000000001', 'owner149@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c149-000000000002', 'stranger149@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c149-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Close Glam', 'close149', 'CG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Makeup","price_kind":"ask","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 5, 0, 60, '{}');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

-- Four old visits, all came in, no price: Eniola (no deposit), Moyin (paid a link 2 days before), Mrs, Ade.
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  n int := 0;
  who text;
begin
  foreach who in array array['Eniola', 'Moyin', 'Mrs', 'Ade'] loop
    n := n + 1;
    insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
    values (biz, (select v from t where k = 'svc'), 'Makeup', 60, now() - interval '20 days' + n * interval '1 hour', now() - interval '20 days' + n * interval '1 hour' + interval '1 hour',
            who, '+23480914900' || n, 'owner', 'arrived', 'BK-CCDDE' || (array['3','4','6','7'])[n], 'clos149tok' || n);
    insert into t select lower(who), id from public.bookings where code = 'BK-CCDDE' || (array['3','4','6','7'])[n];
  end loop;
  insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, status, pay_by, paid_kobo, paid_at, paystack_mode)
  values (biz, 'close149lk', 2000000, 'makeup and shoot', 'Moyin', '+234809149002', 'paid', 'paystack', 2000000, now() - interval '22 days', 'live');
  insert into t select 'link', id from public.pay_links where token = 'close149lk';
end $$;

-- A stranger can't.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c149-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.close_visit((select v from t where k = 'biz'), (select v from t where k = 'eniola'), null, 1500000, 'cash', now() - interval '20 days', 0);
  raise exception 'stranger closed a visit';
exception when insufficient_privilege then null;
end $$;

-- The owner, signed in. The checks below read the tables, which only the test's own role can (the
-- functions still see the owner through the claims).
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c149-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  s public.sales%rowtype;
begin
  -- Moyin: the link she paid 2 days before is the visit's money; that was everything. Nothing today.
  assert public.close_visit(biz, (select v from t where k = 'moyin'), (select v from t where k = 'link'), 0, null, null, 0) = 'closed', 'moyin';
  assert (select price_kobo from public.bookings where id = (select v from t where k = 'moyin')) = 2000000, 'moyin price';
  assert (select deposit_pay_link from public.bookings where id = (select v from t where k = 'moyin')) = (select v from t where k = 'link'), 'link is the deposit';
  select * into s from public.sales where booking_id = (select v from t where k = 'moyin');
  assert s.total_kobo = 0 and not exists (select 1 from public.sale_payments where sale_id = s.id), 'nothing more on the bill';

  -- Mrs: paid ₦20,000 by transfer on the visit's day: recorded then, not today.
  assert public.close_visit(biz, (select v from t where k = 'mrs'), null, 2000000, 'transfer', now() - interval '20 days', 0) = 'closed', 'mrs';
  select * into s from public.sales where booking_id = (select v from t where k = 'mrs');
  assert s.total_kobo = 2000000, 'mrs bill';
  assert (select at from public.sale_payments where sale_id = s.id) < now() - interval '19 days', 'paid on the day, not today';
  assert s.at < now() - interval '19 days', 'bill dated the visit';

  -- Eniola: paid ₦15,000 cash and still owes ₦5,000.
  assert public.close_visit(biz, (select v from t where k = 'eniola'), null, 1500000, 'cash', now() - interval '20 days', 500000) = 'closed', 'eniola';
  assert (select price_kobo from public.bookings where id = (select v from t where k = 'eniola')) = 2000000, 'eniola price';
  assert (select paid_in_full from public.bookings where id = (select v from t where k = 'eniola')) = false, 'still owes';
  select * into s from public.sales where booking_id = (select v from t where k = 'eniola');
  assert s.total_kobo = 2000000 and (select sum(kobo) from public.sale_payments where sale_id = s.id) = 1500000, '₦5,000 owed';

  -- Once only; nothing at all is refused; a future day is refused.
  assert public.close_visit(biz, (select v from t where k = 'mrs'), null, 100, 'cash', now(), 0) = 'settled', 'once';
  assert public.close_visit(biz, (select v from t where k = 'ade'), null, 0, null, null, 0) = 'bad_amount', 'nothing';
  assert public.close_visit(biz, (select v from t where k = 'ade'), null, 100000, 'cash', now() + interval '2 days', 0) = 'bad_date', 'future';
  assert public.close_visit(biz, (select v from t where k = 'ade'), null, 100000, 'bitcoin', now(), 0) = 'bad_method', 'method';
end $$;
reset role;

rollback;
