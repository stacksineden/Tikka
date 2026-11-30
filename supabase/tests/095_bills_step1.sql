-- Simpler money, step 1: change a sale's total, remove an unpaid sale, add to what they owe, the
-- agreed price of an owner's booking, and a deposit bigger than the price raising it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c095-000000000001', 'owner95@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c095-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Bills', 'bills95', 'BI', 'Photography', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Mobile photography","price_kobo":400000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
-- A walk-in owing ₦16,000, and one that paid ₦12,000 of ₦16,000.
insert into t select 'owed', public.record_sale((select v from t where k = 'biz'), 'Dammy', 'Photos', 1600000, 0, 'cash', null, '+2348095000001');
insert into t select 'part', public.record_sale((select v from t where k = 'biz'), 'Bisi', 'Photos', 1600000, 1200000, 'transfer', null, '+2348095000002');
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '2 days', 'Lolade', '+2348095000003', true) ->> 'id')::uuid;

reset role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert public.set_sale_total(biz, (select v from t where k = 'part'), 1000000) = 'below_paid', 'never below what''s paid';
  assert public.set_sale_total(biz, (select v from t where k = 'part'), 2000000) = 'saved', 'two more photos';
  assert (select total_kobo from public.sales where id = (select v from t where k = 'part')) = 2000000, 'total changed';
  assert public.remove_sale(biz, (select v from t where k = 'part')) = 'has_payments', 'a paid sale stays';
  assert public.add_to_sale(biz, (select v from t where k = 'owed'), 'Lashes', 200000) = 'saved', 'added';
  assert (select total_kobo from public.sales where id = (select v from t where k = 'owed')) = 1800000, 'owes ₦18,000 now';
  assert (select item from public.sales where id = (select v from t where k = 'owed')) = 'Photos + Lashes', 'item says so';
  assert public.remove_sale(biz, (select v from t where k = 'owed')) = 'removed', 'nothing paid: removed';
  assert not exists (select 1 from public.sales where id = (select v from t where k = 'owed')), 'gone';

  assert public.set_booking_price(biz, (select v from t where k = 'bk'), 1600000) = 'saved', 'agreed price';
  assert (select price_kobo from public.bookings where id = (select v from t where k = 'bk')) = 1600000, '₦16,000';
  assert public.record_booking_deposit(biz, (select v from t where k = 'bk'), 2000000, 'transfer') = 'saved', 'a bigger deposit';
  assert (select price_kobo from public.bookings where id = (select v from t where k = 'bk')) = 2000000, 'the price rose to it';
end $$;
set local role authenticated;
reset role;

-- Not the owner: refused.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c095-000000000002', 'stranger95@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c095-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.remove_sale((select v from t where k = 'biz'), (select v from t where k = 'part'));
    raise exception 'a stranger removed a sale';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
