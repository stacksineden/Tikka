-- "Add to bill" on a booking: paid in full becomes something left to pay.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c097-000000000001', 'owner97@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c097-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Add To Bill', 'addtobill97', 'AB', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Makeup and photoshoot","price_kobo":4500000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '1 hour', 'Bisi', '+2348097000001', true) ->> 'id')::uuid;

reset role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  bk uuid := (select v from t where k = 'bk');
begin
  perform public.set_booking_price(biz, bk, 5000000);
  perform public.record_booking_deposit(biz, bk, 5000000, 'transfer');
  perform public.set_booking_paid_in_full(biz, bk, true);
  assert public.add_to_booking(biz, bk, 'Lashes', 500000) = 'saved', 'added';
  assert (select price_kobo from public.bookings where id = bk) = 5500000, '₦55,000 now';
  assert (select paid_in_full from public.bookings where id = bk) = false, 'not paid in full any more';
  assert (select detail from public.bookings where id = bk) = 'Lashes', 'says what was added';
  assert public.add_to_booking(biz, bk, '', 500000) = 'bad_item', 'needs a name';
  perform public.record_sale(biz, 'Bisi', 'Makeup and photoshoot', 500000, 500000, 'cash', bk, '+2348097000001');
  assert public.add_to_booking(biz, bk, 'Gele', 300000) = 'settled', 'once paid, it goes on the sale';
end $$;
set local role authenticated;
reset role;

rollback;
