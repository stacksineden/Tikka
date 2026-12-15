-- Cancel a booking fully (20261231500000_cancel_booking_fully.sql): open payment links made for it
-- stop working, an unpaid bill goes, a paid bill stays; works after "came in"; owners only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
create temp table res (k text primary key, j jsonb);
grant all on res to authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c147-000000000001', 'owner147@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c147-000000000002', 'stranger147@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c147-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Cancel Glam', 'cancel147', 'CG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2600000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 3, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into t select 'a', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '2 days', 'Samuel', '+2348029147001', true) ->> 'id')::uuid;
insert into t select 'b', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '3 days', 'Bola', '+2348029147002', true) ->> 'id')::uuid;
reset role;

-- Samuel: marked came in, a ₦26,000 bill and a ₦10,000 payment link sent for it (nothing paid).
-- Bola: booked, a deposit link (booking_id) still open, and a bill with ₦5,000 paid.
update public.bookings set status = 'arrived' where id = (select v from t where k = 'a');
insert into public.sales (business_id, name, item, total_kobo, phone, booking_id)
values ((select v from t where k = 'biz'), 'Samuel', 'Soft glam', 2600000, '+2348029147001', (select v from t where k = 'a')),
       ((select v from t where k = 'biz'), 'Bola', 'Soft glam', 2600000, '+2348029147002', (select v from t where k = 'b'));
insert into t select 'sa', id from public.sales where booking_id = (select v from t where k = 'a');
insert into t select 'sb', id from public.sales where booking_id = (select v from t where k = 'b');
insert into public.sale_payments (sale_id, business_id, kobo, method) values ((select v from t where k = 'sb'), (select v from t where k = 'biz'), 500000, 'cash');
insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, status, pay_by, sale_id)
values ((select v from t where k = 'biz'), 'cancel1471', 1000000, 'Soft glam', 'Samuel', '+2348029147001', 'open', 'transfer', (select v from t where k = 'sa'));
insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, status, pay_by, booking_id)
values ((select v from t where k = 'biz'), 'cancel1472', 1000000, 'Deposit for Soft glam', 'Bola', '+2348029147002', 'open', 'transfer', (select v from t where k = 'b'));

-- A stranger can't.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c147-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.cancel_booking((select v from t where k = 'biz'), (select v from t where k = 'a'));
    raise exception 'a stranger cancelled';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c147-000000000001","role":"authenticated"}', true);
do $$
begin
  insert into res values ('a', public.cancel_booking((select v from t where k = 'biz'), (select v from t where k = 'a')));
  insert into res values ('b', public.cancel_booking((select v from t where k = 'biz'), (select v from t where k = 'b')));
  insert into res values ('again', public.cancel_booking((select v from t where k = 'biz'), (select v from t where k = 'a')));
end $$;
reset role;

do $$
begin
  -- Samuel: cancelled after came in, the link stops working, the unpaid bill is gone.
  assert (select j ->> 'kind' from res where k = 'a') = 'cancelled', 'came-in booking cancelled';
  assert ((select j from res where k = 'a') ->> 'links_cancelled')::int = 1, 'one link';
  assert (select status from public.bookings where id = (select v from t where k = 'a')) = 'cancelled', 'cancelled';
  assert (select status from public.pay_links where token = 'cancel1471') = 'cancelled', 'bill link cancelled';
  assert not exists (select 1 from public.sales where id = (select v from t where k = 'sa')), 'unpaid bill removed';
  -- Bola: the deposit link is cancelled; the bill with ₦5,000 paid stays.
  assert (select j ->> 'kind' from res where k = 'b') = 'cancelled', 'booked cancelled';
  assert ((select j from res where k = 'b') ->> 'kept_paid_bill')::boolean, 'says the paid bill stays';
  assert (select status from public.pay_links where token = 'cancel1472') = 'cancelled', 'deposit link cancelled';
  assert exists (select 1 from public.sales where id = (select v from t where k = 'sb')), 'paid bill kept';
  -- Twice: nothing to cancel.
  assert (select j ->> 'kind' from res where k = 'again') = 'not_booked', 'once';
end $$;

rollback;
