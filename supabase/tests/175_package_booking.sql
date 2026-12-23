-- Booking online with a prepaid package (20261231790000_package_booking.sql): no deposit while a paid
-- visit covers it, extras paid on the day; never more bookings than visits; another number, another
-- service, an unpaid package or a day after the last one still pay the deposit; the pass says it's
-- paid; the link's owner is read only by the server.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
create temp table s (k text primary key, at timestamptz);
-- Days it's open (never a Sunday).
insert into s select 'd' || row_number() over (order by n), ((now() at time zone 'Africa/Lagos')::date + n + time '11:00') at time zone 'Africa/Lagos'
from generate_series(1, 60) n where extract(dow from (now() at time zone 'Africa/Lagos')::date + n) <> 0;
grant all on s to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-c175-000000000001', 'owner175@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c175-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Book Nails', 'booknails175', 'BN', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 5, 0, 60, '{}');
reset role;
insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position) values
  ((select v from t where k = 'biz'), 'Gel nails', 1500000, 'fixed', 60, 0),
  ((select v from t where k = 'biz'), 'Pedicure', 1500000, 'fixed', 60, 1);
insert into t select case name when 'Gel nails' then 'gel' else 'ped' end, id from public.business_services where business_id = (select v from t where k = 'biz');
update public.businesses set plus_until = now() + interval '20 days', verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 10000000);
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Pack Owner', '00000000-0000-4000-c175-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.app_switches set direct_transfers = true;
select public.save_payout_account((select v from t where k = 'biz'), '00000000-0000-4000-c175-000000000001', '50515', 'Moniepoint', '8123456789', 'PACK OWNER', null, 'live');
update public.business_payouts set account_checked_at = now() + interval '1 second' where business_id = (select v from t where k = 'biz');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 30, no_show_full = true where business_id = (select v from t where k = 'biz');

set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.save_package((select v from t where k = 'biz'), null, 'Gel nails', null, 2, 2700000, 1);
  insert into t values ('offer', (r ->> 'id')::uuid);
  r := public.sell_package((r ->> 'id')::uuid, 'Ada', '+2348031750001', 'cash', 'live');
  assert r ->> 'kind' = 'sold', r::text;
  insert into t values ('ada', (r ->> 'id')::uuid);
  r := public.sell_package((select v from t where k = 'offer'), 'Bisi', '+2348031750002', 'link', 'live');
  assert r ->> 'kind' = 'sold', r::text;
end $$;
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz'); gel uuid := (select v from t where k = 'gel'); ped uuid := (select v from t where k = 'ped');
  c public.customer_packages%rowtype; p jsonb; r jsonb; b1 text; b2 text; ref text;
begin
  select * into c from public.customer_packages where id = (select v from t where k = 'ada');
  ref := c.token;
  p := public.package_booker(ref);
  assert (p ->> 'free')::int = 2 and p ->> 'phone' = '+2348031750001' and p -> 'booked' = '[]'::jsonb, p::text;

  -- The price, before booking.
  p := public.price_booking(biz, gel, '{}', 'live', '+2348031750001', (select at from s where k = 'd3'));
  assert (p ->> 'deposit_kobo')::int = 0 and (p ->> 'package_kobo')::int = 1500000 and not (p ->> 'full')::boolean, p::text;
  p := public.price_booking(biz, gel, '{}', 'live', '+2348031750003', (select at from s where k = 'd3'));
  assert (p ->> 'deposit_kobo')::int = 450000 and p ->> 'package_kobo' is null, 'a stranger pays: ' || p::text;
  p := public.price_booking(biz, gel, '{}', 'live', '+2348031750002', (select at from s where k = 'd3'));
  assert (p ->> 'deposit_kobo')::int = 450000, 'not until it''s paid: ' || p::text;
  p := public.price_booking(biz, ped, '{}', 'live', '+2348031750001', (select at from s where k = 'd3'));
  assert (p ->> 'deposit_kobo')::int = 450000, 'another service: ' || p::text;
  p := public.price_booking(biz, gel, '{}', 'live', '+2348031750001', (select at from s where k = 'd40'));
  assert (p ->> 'deposit_kobo')::int = 450000, 'after the last day: ' || p::text;
  p := public.price_booking(biz, gel, '{}', 'live', null);
  assert (p ->> 'deposit_kobo')::int = 450000 and p ->> 'package_kobo' is null, 'the old call still works: ' || p::text;

  -- Two visits, two bookings, then the deposit is back.
  r := public.book_time_v2(biz, gel, (select at from s where k = 'd3'), 'Ada', '+2348031750001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked', r::text; b1 := r ->> 'token';
  assert (public.package_booker(ref) ->> 'free')::int = 1 and jsonb_array_length(public.package_booker(ref) -> 'booked') = 1, 'one spoken for';
  r := public.book_time_v2(biz, ped, (select at from s where k = 'd4'), 'Ada', '+2348031750001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'pay', 'another service still pays: ' || r::text;
  r := public.book_time_v2(biz, gel, (select at from s where k = 'd2'), 'Ada', '+2348031750001', '{}', null, null, null, false, 'v', 'live', null);
  assert r ->> 'kind' = 'booked', r::text; b2 := r ->> 'token';
  assert (public.package_booker(ref) ->> 'free')::int = 0, 'both spoken for';
  r := public.price_booking(biz, gel, '{}', 'live', '+2348031750001', (select at from s where k = 'd5'));
  assert (r ->> 'deposit_kobo')::int = 450000, 'no third free one: ' || r::text;

  -- The pass; an extra is left to pay; nothing is used up yet.
  assert public.booking_package(b1) = '{"used": false, "left_kobo": 0}'::jsonb, public.booking_package(b1)::text;
  update public.bookings set price_kobo = price_kobo + 200000 where view_token = b2;
  assert (public.booking_package(b2) ->> 'left_kobo')::int = 200000, public.booking_package(b2)::text;
  assert (select count(*) from public.package_uses) = 0 or not exists (select 1 from public.package_uses where package_id = c.id), 'only when they come in';

  -- Cancelled: the visit can be booked again.
  update public.bookings set status = 'cancelled' where view_token = b2;
  assert (public.package_booker(ref) ->> 'free')::int = 1 and public.booking_package(b2) is null, 'given back';

  -- Missed bookings here before: the package is already paid, so nothing more to pay now.
  update public.bookings set status = 'no_show', starts_at = now() - interval '3 days', ends_at = now() - interval '71 hours', busy_from = null, busy_to = null where view_token = b2;
  update public.booking_settings set no_show_limit = 1 where business_id = biz;
  p := public.price_booking(biz, gel, '{}', 'live', '+2348031750001', (select at from s where k = 'd5'));
  assert (p ->> 'deposit_kobo')::int = 0 and not (p ->> 'full')::boolean, p::text;
  insert into t select 'b1', id from public.bookings where view_token = b1;
  update public.bookings set starts_at = now(), ends_at = now() + interval '1 hour', busy_from = null, busy_to = null where view_token = b1;
end $$;

-- They came: the pass says it's used.
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.use_package_visit((select v from t where k = 'ada'), (select v from t where k = 'b1'));
  assert r ->> 'kind' = 'used', r::text;
end $$;
reset role;
do $$
begin
  assert (public.booking_package((select view_token from public.bookings where id = (select v from t where k = 'b1'))) ->> 'used')::boolean, 'used';
end $$;

-- Only the server.
set local role authenticated;
do $$
begin
  begin perform public.package_booker('abcdefghijkl'); assert false, 'closed'; exception when insufficient_privilege then null; end;
  begin perform public.booking_package('x'); assert false, 'closed'; exception when insufficient_privilege then null; end;
  begin perform public.price_booking(null, null, '{}', 'live', '+2348031750001', now()); assert false, 'closed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
