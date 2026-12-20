-- One deposit per booking, once (20261231640000_one_deposit_link.sql): asking for a deposit link again
-- gives back the open one (a new amount replaces it); once a deposit is in, the booking's other open
-- links are cancelled; Check payments never confirms a second deposit for a booking.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c161-000000000001', 'owner161@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c161-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('One Deposit', 'onedeposit161', 'OD', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam makeup","price_kobo":2000000,"price_kind":"fixed","minutes":45}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
reset role;
update public.businesses set verified = true where id = (select v from t where k = 'biz');
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Mary Aremu', '00000000-0000-4000-c161-000000000001/kyc/id.webp', 'no', 'approved', now());
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 5000000);
select public.save_payout((select v from t where k = 'biz'), '00000000-0000-4000-c161-000000000001', '044', 'Access Bank', '6335', 'MARY AREMU', 'ACCT_od161', 'live');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c161-000000000001","role":"authenticated"}', true);
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '2 days', 'Lois', '+2348161000543', true) ->> 'id')::uuid;
insert into t select 'bk2', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '3 days', 'Rachael', '+2348161008093', true) ->> 'id')::uuid;

-- 1. Asked twice for the same amount: the same link.
insert into res select 'a', public.create_deposit_link((select v from t where k = 'biz'), (select v from t where k = 'bk'), 1000000, 'live');
insert into res select 'b', public.create_deposit_link((select v from t where k = 'biz'), (select v from t where k = 'bk'), 1000000, 'live');
-- A different amount replaces it.
insert into res select 'c', public.create_deposit_link((select v from t where k = 'biz'), (select v from t where k = 'bk'), 800000, 'live');
reset role;
do $$
begin
  assert (select v ->> 'kind' from res where k = 'a') = 'created', 'made: ' || (select v from res where k = 'a')::text;
  assert (select v ->> 'token' from res where k = 'b') = (select v ->> 'token' from res where k = 'a'), 'the same link again';
  assert (select (v ->> 'existing')::boolean from res where k = 'b'), 'marked as the one already made';
  assert (select v ->> 'note' from res where k = 'b') like 'Deposit for Soft glam makeup%', 'with its note';
  assert (select v ->> 'token' from res where k = 'c') <> (select v ->> 'token' from res where k = 'a'), 'a new amount: a new link';
  assert (select status from public.pay_links where token = (select v ->> 'token' from res where k = 'a')) = 'cancelled', 'the old amount stops working';
  assert (select count(*) from public.pay_links where booking_id = (select v from t where k = 'bk') and status = 'open') = 1, 'one open link';
end $$;

-- 2 and 3. Two open transfer links for one booking (as on 18 Dec, before this): the owner confirms
-- one, the other is cancelled and can't be confirmed.
insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, status, pay_by, booking_id)
values ((select v from t where k = 'biz'), 'odlink1611', 1000000, 'Deposit', 'Rachael', '+2348161008093', 'open', 'transfer', (select v from t where k = 'bk2')),
       ((select v from t where k = 'biz'), 'odlink1612', 1000000, 'Deposit', 'Rachael', '+2348161008093', 'open', 'transfer', (select v from t where k = 'bk2'));
insert into t select 'l1', id from public.pay_links where token = 'odlink1611';
insert into t select 'l2', id from public.pay_links where token = 'odlink1612';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c161-000000000001","role":"authenticated"}', true);
insert into res select 'got1', public.answer_link_transfer((select v from t where k = 'l1'), true);
insert into res select 'got2', public.answer_link_transfer((select v from t where k = 'l2'), true);
reset role;
do $$
declare
  bk uuid := (select v from t where k = 'bk2');
begin
  assert (select v ->> 'kind' from res where k = 'got1') = 'received', 'the first: ' || (select v from res where k = 'got1')::text;
  assert (select deposit_paid_kobo = 1000000 and deposit_pay_link = (select id from public.pay_links where token = 'odlink1611') from public.bookings where id = bk), 'the booking''s deposit';
  assert (select status from public.pay_links where token = 'odlink1612') = 'cancelled', 'the other link closed';
  assert (select v ->> 'kind' from res where k = 'got2') = 'cancelled', 'not confirmed: ' || (select v from res where k = 'got2')::text;
  assert (select count(*) from public.sale_payments sp join public.pay_links p on p.sale_id = sp.sale_id where p.booking_id = bk) = 1, 'one payment';
end $$;

-- A deposit typed in by hand closes the open link too.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c161-000000000001","role":"authenticated"}', true);
select public.record_booking_deposit((select v from t where k = 'biz'), (select v from t where k = 'bk'), 800000, 'transfer');
reset role;
do $$
begin
  assert (select count(*) from public.pay_links where booking_id = (select v from t where k = 'bk') and status = 'open') = 0, 'no open link after a deposit by hand';
end $$;

-- 3. If an open link is left for a booking whose deposit is in, Check payments refuses it.
alter table public.bookings disable trigger booking_deposit_closes_links;
insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, status, pay_by, booking_id)
values ((select v from t where k = 'biz'), 'odlink1613', 800000, 'Deposit', 'Lois', '+2348161000543', 'open', 'transfer', (select v from t where k = 'bk'));
alter table public.bookings enable trigger booking_deposit_closes_links;
insert into t select 'l3', id from public.pay_links where token = 'odlink1613';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c161-000000000001","role":"authenticated"}', true);
insert into res select 'got3', public.answer_link_transfer((select v from t where k = 'l3'), true);
reset role;
do $$
begin
  assert (select v ->> 'kind' from res where k = 'got3') = 'booking_paid', 'refused: ' || (select v from res where k = 'got3')::text;
  assert (select status = 'cancelled' and paid_kobo is null from public.pay_links where token = 'odlink1613'), 'closed, nothing recorded';
end $$;

rollback;
