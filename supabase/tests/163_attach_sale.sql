-- A payment saved apart from its booking (20261231660000_attach_sale.sql): Yes on "Is this for Lois's
-- booking?" puts the walk-in sale on the booking; never another person's, another day's, or a booking
-- that already has its bill.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v text);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c163-000000000001', 'owner163@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c163-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Attach Sale', 'attachsale163', 'AS', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam makeup","price_kobo":2000000,"price_kind":"fixed","minutes":45}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c163-000000000001","role":"authenticated"}', true);
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '2 days', 'Lois', '+2348163000543', true) ->> 'id')::uuid;
select public.record_booking_deposit((select v from t where k = 'biz'), (select v from t where k = 'bk'), 1000000, 'transfer');
-- The balance taken as a separate sale (a payment link for "something else"), and someone else's sale.
insert into t select 'sale', public.record_sale((select v from t where k = 'biz'), 'Lois', 'Balac', 1000000, 1000000, 'transfer', null, '+2348163000543');
insert into t select 'other', public.record_sale((select v from t where k = 'biz'), 'Ada', 'Lashes', 500000, 500000, 'cash', null, '+2348163000999');
reset role;
-- Both made on the booking's day.
update public.sales set at = (select starts_at from public.bookings where id = (select v from t where k = 'bk'))
where id in ((select v from t where k = 'sale'), (select v from t where k = 'other'));
insert into t select 'late', id from public.sales where id = (select v from t where k = 'other');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c163-000000000001","role":"authenticated"}', true);
insert into res select 'other', public.attach_sale_to_booking((select v from t where k = 'biz'), (select v from t where k = 'other'), (select v from t where k = 'bk'));
insert into res select 'ok', public.attach_sale_to_booking((select v from t where k = 'biz'), (select v from t where k = 'sale'), (select v from t where k = 'bk'));
insert into res select 'again', public.attach_sale_to_booking((select v from t where k = 'biz'), (select v from t where k = 'sale'), (select v from t where k = 'bk'));
reset role;

do $$
declare
  s public.sales%rowtype;
begin
  select * into s from public.sales where id = (select v from t where k = 'sale');
  assert (select v from res where k = 'other') = 'other_person', 'never another person''s sale: ' || (select v from res where k = 'other');
  assert (select v from res where k = 'ok') = 'saved', 'saved: ' || (select v from res where k = 'ok');
  assert s.booking_id = (select v from t where k = 'bk'), 'on the booking';
  assert s.total_kobo = 1000000, 'the rest of the price, ₦10,000: ' || s.total_kobo;
  assert s.item = 'Soft glam makeup', 'named after the service: ' || s.item;
  assert (select v from res where k = 'again') = 'not_found', 'once';
  assert (select count(*) from public.sale_payments where sale_id = s.id) = 1, 'the payment counted once';
end $$;

-- A part payment leaves the rest owed; another day's sale is refused.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c163-000000000001","role":"authenticated"}', true);
insert into t select 'bk2', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '4 days', 'Tola', '+2348163000777', true) ->> 'id')::uuid;
insert into t select 'part', public.record_sale((select v from t where k = 'biz'), 'Tola', 'Part', 500000, 500000, 'transfer', null, '+2348163000777');
insert into t select 'old', public.record_sale((select v from t where k = 'biz'), 'Tola', 'Old', 300000, 300000, 'cash', null, '+2348163000777');
reset role;
update public.sales set at = (select starts_at from public.bookings where id = (select v from t where k = 'bk2')) where id = (select v from t where k = 'part');
update public.sales set at = now() - interval '20 days' where id = (select v from t where k = 'old');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c163-000000000001","role":"authenticated"}', true);
insert into res select 'old', public.attach_sale_to_booking((select v from t where k = 'biz'), (select v from t where k = 'old'), (select v from t where k = 'bk2'));
insert into res select 'part', public.attach_sale_to_booking((select v from t where k = 'biz'), (select v from t where k = 'part'), (select v from t where k = 'bk2'));
reset role;
do $$
begin
  assert (select v from res where k = 'old') = 'other_day', 'another day''s sale: ' || (select v from res where k = 'old');
  assert (select v from res where k = 'part') = 'saved', 'part saved';
  assert (select total_kobo from public.sales where id = (select v from t where k = 'part')) = 2000000, 'the whole price left, so ₦15,000 still owed';
end $$;

-- Nobody but the owner.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c163-000000000002', 'stranger163@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c163-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.attach_sale_to_booking((select v from t where k = 'biz'), (select v from t where k = 'old'), (select v from t where k = 'bk2'));
  assert false, 'a stranger was let in';
exception when insufficient_privilege then
  null;
end $$;
reset role;

rollback;
