-- The pass for a booking the owner added: paid in full, who made it, and no move or cancel from it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c094-000000000001', 'owner94@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c094-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Owner Pass', 'ownerpass94', 'OP', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Bridal makeup","price_kobo":10000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '3 days', 'Ada', '+2348094000001', true) ->> 'id')::uuid;

reset role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  bk uuid := (select v from t where k = 'bk');
begin
  assert public.set_booking_paid_in_full(biz, bk, true) = 'no_deposit', 'paid in full needs a deposit first';
  assert public.record_booking_deposit(biz, bk, 6000000, 'transfer') = 'saved', 'deposit saved';
  assert public.set_booking_paid_in_full(biz, bk, true) = 'saved', 'paid in full';
  assert (select price_kobo from public.bookings where id = bk) = 6000000, 'the price is what they paid, nothing to collect';
  assert (select price_before_full from public.bookings where id = bk) = 10000000, 'the old price is kept';
  assert public.set_booking_paid_in_full(biz, bk, false) = 'saved', 'not in full any more';
  assert (select price_kobo from public.bookings where id = bk) = 10000000, 'the price comes back';
  assert (select paid_in_full from public.bookings where id = bk) = false, 'flag off';
end $$;
set local role authenticated;
reset role;

do $$
declare
  tok text := (select view_token from public.bookings where id = (select v from t where k = 'bk'));
  p jsonb := public.booking_pass((select view_token from public.bookings where id = (select v from t where k = 'bk')));
begin
  assert p ->> 'source' = 'owner', 'the pass knows the owner added it';
  assert p ->> 'deposit_method' = 'transfer', 'and how the deposit was paid';
  assert (p ->> 'paid_in_full')::boolean = false, 'and whether it is paid in full';
  assert public.change_from_pass(tok, 'cancel', null) ->> 'kind' = 'ask_business', 'cancelled by messaging the business';
  assert (select status from public.bookings where id = (select v from t where k = 'bk')) = 'booked', 'still booked';
end $$;

rollback;
