-- How many people (20261231670000_booking_people.sql): one booking for a group at an agreed price each.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v text);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c164-000000000001', 'owner164@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c164-000000000002', 'stranger164@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c164-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Group Glam', 'groupglam164', 'GG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam makeup","price_kobo":2500000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c164-000000000001","role":"authenticated"}', true);
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '2 days', 'Bisi', '+2348164000111', true) ->> 'id')::uuid;
insert into res select 'four', public.set_booking_people((select v from t where k = 'biz'), (select v from t where k = 'bk'), 4, 2000000);
reset role;
do $$
declare
  b public.bookings%rowtype;
begin
  select * into b from public.bookings where id = (select v from t where k = 'bk');
  assert (select v from res where k = 'four') = 'saved', 'saved: ' || (select v from res where k = 'four');
  assert b.price_kobo = 8000000, '4 × ₦20,000 = ₦80,000: ' || b.price_kobo;
  assert b.detail = '4 people × ₦20,000', 'the words: ' || coalesce(b.detail, 'null');
end $$;

-- Changed to 5 at ₦18,000: the words are replaced, not added; something added after stays.
update public.bookings set detail = detail || ' + Lashes' where id = (select v from t where k = 'bk');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c164-000000000001","role":"authenticated"}', true);
insert into res select 'five', public.set_booking_people((select v from t where k = 'biz'), (select v from t where k = 'bk'), 5, 1800000);
insert into res select 'bad', public.set_booking_people((select v from t where k = 'biz'), (select v from t where k = 'bk'), 0, 1800000);
reset role;
do $$
begin
  assert (select v from res where k = 'bad') = 'bad_amount', 'nobody is not a group';
  assert (select price_kobo from public.bookings where id = (select v from t where k = 'bk')) = 9000000, '5 × ₦18,000';
  assert (select detail from public.bookings where id = (select v from t where k = 'bk')) = '5 people × ₦18,000 + Lashes', 'replaced: ' || (select detail from public.bookings where id = (select v from t where k = 'bk'));
end $$;

-- Back to 1: the words go.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c164-000000000001","role":"authenticated"}', true);
select public.set_booking_people((select v from t where k = 'biz'), (select v from t where k = 'bk'), 1, 2000000);
reset role;
do $$
begin
  assert (select price_kobo from public.bookings where id = (select v from t where k = 'bk')) = 2000000, 'one person';
  assert (select detail from public.bookings where id = (select v from t where k = 'bk')) = 'Lashes', 'only what was added: ' || coalesce((select detail from public.bookings where id = (select v from t where k = 'bk')), 'null');
end $$;

-- Once it's marked paid it can't change, and nobody else can.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c164-000000000001","role":"authenticated"}', true);
select public.record_sale((select v from t where k = 'biz'), 'Bisi', 'Soft glam makeup', 2000000, 2000000, 'cash', (select v from t where k = 'bk'), '+2348164000111');
insert into res select 'paid', public.set_booking_people((select v from t where k = 'biz'), (select v from t where k = 'bk'), 4, 2000000);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c164-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.set_booking_people((select v from t where k = 'biz'), (select v from t where k = 'bk'), 4, 2000000);
  assert false, 'a stranger was let in';
exception when insufficient_privilege then
  null;
end $$;
reset role;
do $$
begin
  assert (select v from res where k = 'paid') = 'settled', 'marked paid: ' || (select v from res where k = 'paid');
end $$;

rollback;
