-- Travel in zones: the customer's zone sets the travel fee (in the city, elsewhere in the state),
-- far trips are agreed ("travel to agree", nothing added), a zone the business doesn't go to is
-- refused, and businesses set up before keep what their reach allowed.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c155-000000000001', 'owner155@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c155-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Zone Glam', 'zoneglam155', 'ZG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
-- The owner sets the zones (a column they may update); a bad shape is refused.
update public.businesses set work_place = 'both', travel_fee_kobo = 500000, travel_reach = 'city' where id = (select v from t where k = 'biz');
do $$
begin
  begin
    update public.businesses set travel_zones = '{"state_kobo":"lots"}' where id = (select v from t where k = 'biz');
    assert false, 'state_kobo must be a number';
  exception when check_violation then null;
  end;
end $$;
reset role;

insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position)
values ((select v from t where k = 'biz'), 'Bridal glam', 10000000, 'fixed', 120, 1);
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  svc uuid := (select v from t where k = 'svc');
  p jsonb;
begin
  -- Before zones: reach 'city' goes in the city only.
  p := public.price_booking(biz, svc, '{"home":true}', 'test', null);
  assert (p ->> 'total_kobo')::int = 10500000, 'city fee: ' || p::text;
  begin
    perform public.price_booking(biz, svc, '{"home":true,"zone":"state"}', 'test', null);
    assert false, 'reach city never goes elsewhere in the state';
  exception when raise_exception then
    assert sqlerrm = 'travel_zone', sqlerrm;
  end;
  -- Reach 'nigeria' before zones: elsewhere in the state for the same fee, another state agreed.
  update public.businesses set travel_reach = 'nigeria' where id = biz;
  p := public.price_booking(biz, svc, '{"home":true,"zone":"state"}', 'test', null);
  assert (p ->> 'total_kobo')::int = 10500000, 'old nigeria reach, state: ' || p::text;
  p := public.price_booking(biz, svc, '{"home":true,"zone":"far"}', 'test', null);
  assert (p ->> 'total_kobo')::int = 10000000 and p ->> 'detail' = 'travel to agree', 'old nigeria reach, far: ' || p::text;

  -- Zones: ₦15,000 elsewhere in Lagos State, other states agreed, not outside Nigeria.
  update public.businesses set travel_zones = '{"state_kobo":1500000,"far":true,"abroad":false}' where id = biz;
  p := public.price_booking(biz, svc, '{"home":true,"zone":"state"}', 'test', null);
  assert (p ->> 'total_kobo')::int = 11500000, 'state fee: ' || p::text;
  p := public.price_booking(biz, svc, '{"home":true,"zone":"city"}', 'test', null);
  assert (p ->> 'total_kobo')::int = 10500000, 'city fee stays: ' || p::text;
  p := public.price_booking(biz, svc, '{"home":true,"zone":"far"}', 'test', null);
  assert (p ->> 'total_kobo')::int = 10000000 and p ->> 'detail' = 'travel to agree', 'far is agreed: ' || p::text;
  begin
    perform public.price_booking(biz, svc, '{"home":true,"zone":"abroad"}', 'test', null);
    assert false, 'abroad is off';
  exception when raise_exception then null;
  end;
  update public.businesses set travel_zones = '{"state_kobo":null,"far":false,"abroad":true}' where id = biz;
  p := public.price_booking(biz, svc, '{"home":true,"zone":"abroad"}', 'test', null);
  assert p ->> 'detail' = 'travel to agree (outside Nigeria)', 'abroad agreed: ' || p::text;
  begin
    perform public.price_booking(biz, svc, '{"home":true,"zone":"state"}', 'test', null);
    assert false, 'state is off';
  exception when raise_exception then null;
  end;
  -- At the salon the zone means nothing.
  p := public.price_booking(biz, svc, '{"home":false,"zone":"state"}', 'test', null);
  assert (p ->> 'total_kobo')::int = 10000000 and not (p ->> 'home')::boolean, 'at the salon: ' || p::text;
  -- The zone is kept in the price's choice, for the booking.
  assert private.price_choice((select s from public.business_services s where id = svc), '{"home":true,"zone":"abroad"}', 500000, true) ->> 'zone' = 'abroad'
    and (private.price_choice((select s from public.business_services s where id = svc), '{"home":true,"zone":"abroad"}', 500000, true) ->> 'travel_agree')::boolean,
    'the choice keeps the zone and travel_agree';
end $$;

-- The owner adds the agreed travel to a far trip's booking; staff and strangers can't.
insert into public.bookings (business_id, service_id, service_name, minutes, first_name, phone, starts_at, ends_at, status, source, price_kobo, price_kind, detail, home_area, code, view_token)
values ((select v from t where k = 'biz'), (select v from t where k = 'svc'), 'Bridal glam', 120, 'Amaka', '+2348155000001', now() + interval '20 days', now() + interval '20 days 2 hours',
        'booked', 'page', 10000000, 'fixed', 'travel to agree', 'Wuse, Abuja', 'BK-MDKA34', 'zone155viewtoken01');
insert into t select 'bk', id from public.bookings where code = 'BK-MDKA34';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c155-000000000001","role":"authenticated"}', true);
do $$
begin
  assert public.add_booking_travel((select v from t where k = 'biz'), (select v from t where k = 'bk'), 0) = 'bad_amount', 'needs an amount';
  assert public.add_booking_travel((select v from t where k = 'biz'), (select v from t where k = 'bk'), 4000000) = 'saved', 'owner adds ₦40,000';
  assert public.add_booking_travel((select v from t where k = 'biz'), (select v from t where k = 'bk'), 4000000) = 'not_found', 'only once: it is no longer to agree';
end $$;
reset role;
do $$
declare b record;
begin
  select price_kobo, detail into b from public.bookings where id = (select v from t where k = 'bk');
  assert b.price_kobo = 14000000 and b.detail = 'travel ₦40,000', 'price and detail: ' || row_to_json(b)::text;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c155-000000000099","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.add_booking_travel((select v from t where k = 'biz'), (select v from t where k = 'bk'), 100000);
    assert false, 'not the owner';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
