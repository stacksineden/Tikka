-- Prepaid packages (20261231780000_packages.sql): making and selling needs Plus and an approved ID;
-- the money is one sale, once, on the day it's paid, by link or by hand; a used visit closes its
-- booking with only the extras to pay, and undoing it gives the visit back; a price rise never reaches
-- someone who paid; visits stop after the last day until the owner gives more time; sold ones keep
-- working without Plus; strangers and staff reach nothing; forgetting the person deletes it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c174-000000000001', 'owner174@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c174-000000000002', 'other174@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c174-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Pack Nails', 'packnails174', 'PN', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 5, 0, 30, '{}');
reset role;
insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position, options, event_day, quote) values
  ((select v from t where k = 'biz'), 'Gel nails', 1500000, 'fixed', 60, 0, null, false, false),
  ((select v from t where k = 'biz'), 'Braids', 2000000, 'fixed', 120, 1, '[{"label":"Short","price_kobo":2000000,"minutes":120},{"label":"Long","price_kobo":3000000,"minutes":180}]', false, false),
  ((select v from t where k = 'biz'), 'Bridal', 30000000, 'fixed', 600, 2, null, true, false);
insert into t select 'gel', id from public.business_services where business_id = (select v from t where k = 'biz') and name = 'Gel nails';

-- Making one.
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  assert public.save_package(biz, null, 'Gel nails', null, 5, 6500000, 6) ->> 'kind' = 'needs_plus', 'Plus first';
end $$;
reset role;
update public.businesses set plus_until = now() + interval '20 days', verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 10000000);
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  assert public.save_package(biz, null, 'Bridal', null, 2, 50000000, 6) ->> 'kind' = 'no_service', 'not whole days';
  assert public.save_package(biz, null, 'Braids', null, 3, 5000000, 6) ->> 'kind' = 'no_service', 'which option';
  assert public.save_package(biz, null, 'Gel nails', null, 11, 6500000, 6) ->> 'kind' = 'bad_visits', '2 to 10';
  assert public.save_package(biz, null, 'Gel nails', null, 5, 6500000, 5) ->> 'kind' = 'bad_months', '1, 3, 6, 12';
  assert public.save_package(biz, null, 'Gel nails', null, 5, 7600000, 6) ->> 'kind' = 'not_cheaper', 'never dearer than paying each time';
  assert public.save_package(biz, null, 'Braids', 'Long', 5, 14000000, 6) ->> 'kind' = 'too_big', 'the most per payment';
  r := public.save_package(biz, null, 'Gel nails', null, 5, 6500000, 6);
  assert r ->> 'kind' = 'saved', r::text;
  insert into t values ('offer', (r ->> 'id')::uuid);
  assert public.sell_package((r ->> 'id')::uuid, 'Ada', '+2348031740001', 'cash', 'live') ->> 'kind' = 'needs_id', 'an approved ID first';
end $$;
reset role;
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Pack Owner', '00000000-0000-4000-c174-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.app_switches set direct_transfers = true;
select public.save_payout_account((select v from t where k = 'biz'), '00000000-0000-4000-c174-000000000001', '50515', 'Moniepoint', '8123456789', 'PACK OWNER', null, 'live');
update public.business_payouts set account_checked_at = now() + interval '1 second' where business_id = (select v from t where k = 'biz');

-- Selling by link: nothing starts until it's paid; asked twice, one link.
set local role authenticated;
do $$
declare
  biz uuid := (select v from t where k = 'biz'); offer uuid := (select v from t where k = 'offer');
  r jsonb; r2 jsonb;
begin
  assert public.sell_package(offer, 'Ada', '0803', 'link', 'live') ->> 'kind' = 'bad_phone', 'a real number';
  r := public.sell_package(offer, 'Ada', '+2348031740001', 'link', 'live');
  r2 := public.sell_package(offer, 'Ada', '+2348031740001', 'link', 'live');
  assert r ->> 'kind' = 'sold' and not (r ->> 'paid')::boolean and r ->> 'id' = r2 ->> 'id', r::text || r2::text;
  insert into t values ('ada', (r ->> 'id')::uuid);
  assert public.use_package_visit((r ->> 'id')::uuid) ->> 'kind' = 'not_paid', 'not before it''s paid';
end $$;
reset role;
do $$
declare p jsonb; l public.pay_links%rowtype; c public.customer_packages%rowtype;
begin
  select * into c from public.customer_packages where id = (select v from t where k = 'ada');
  select * into l from public.pay_links where id = c.pay_link_id;
  assert l.amount_kobo = 6500000 and l.note = '5 visits: Gel nails' and l.pay_by = 'transfer', l.note;
  p := public.package_page(c.token);
  assert p ->> 'status' = 'waiting' and p ->> 'pay_token' = l.token and p ->> 'last_day' is not null, p::text;
  assert p::text not like '%803174%', 'never the number';
  assert public.pay_link_page(l.token) ->> 'package_token' = c.token, 'back to the package';
  insert into t values ('link', l.id);
  -- She says she sent it: the owner answers, it isn't sold again by hand.
  perform public.mark_link_sent(l.token, null::int);
end $$;
set local role authenticated;
do $$
declare offer uuid := (select v from t where k = 'offer'); ada uuid := (select v from t where k = 'ada'); r jsonb; led jsonb; d date := (now() at time zone 'Africa/Lagos')::date;
begin
  assert public.sell_package(offer, 'Ada', '+2348031740001', 'cash', 'live') ->> 'kind' = 'check_payment', 'never twice';
  assert public.cancel_sold_package(ada) ->> 'kind' = 'check_payment', 'answer it first';
  r := public.answer_link_transfer((select v from t where k = 'link'), true, null);
  assert r ->> 'kind' = 'received', r::text;
  r := (select x from jsonb_array_elements(public.my_packages((select v from t where k = 'biz')) -> 'sold') x);
  assert (r ->> 'last_day')::date = (d + interval '6 months')::date and not (r ->> 'cancelled')::boolean, r::text;
  -- The money once, today, marked as a package.
  led := public.get_ledger((select v from t where k = 'biz'));
  assert jsonb_array_length(led -> 'sales') = 1 and led -> 'sales' -> 0 ->> 'package_id' = ada::text
     and (led -> 'sales' -> 0 ->> 'total_kobo')::int = 6500000 and jsonb_array_length(led -> 'pay_links') = 0, led::text;
  assert public.cancel_sold_package(ada) ->> 'kind' = 'paid_online', 'paid ones stay';
end $$;

-- Using visits: a booking with an extra, a price rise, a wrong person, undo, a missed one.
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  r := public.add_booking(biz, (select v from t where k = 'gel'), now(), 'Ada', '+2348031740001', true);
  assert r ->> 'kind' = 'booked', r::text;
  insert into t values ('b1', (r ->> 'id')::uuid);
  r := public.add_booking(biz, (select v from t where k = 'gel'), now(), 'Bisi', '+2348031740002', true);
  insert into t values ('b2', (r ->> 'id')::uuid);
  assert public.deposit_link_options(biz, (select v from t where k = 'b1')) = '[]'::jsonb, 'a package is never a deposit';
  perform public.add_to_booking(biz, (select v from t where k = 'b1'), 'Nail art', 500000);
end $$;
reset role;
-- ₦18,000 now: Ada already paid for hers.
update public.business_services set price_kobo = 1800000 where id = (select v from t where k = 'gel');
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); ada uuid := (select v from t where k = 'ada'); b1 uuid := (select v from t where k = 'b1'); r jsonb; s jsonb;
begin
  assert public.use_package_visit(ada, (select v from t where k = 'b2')) ->> 'kind' = 'other_person', 'no sharing';
  perform public.set_booking_price(biz, b1, 2300000);
  r := public.use_package_visit(ada, b1);
  assert r ->> 'kind' = 'used' and (r ->> 'left')::int = 4 and (r ->> 'due_kobo')::int = 500000, 'only the nail art: ' || r::text;
  assert public.use_package_visit(ada, b1) ->> 'kind' = 'settled', 'one visit per booking';
  assert public.use_package_visit(ada) ->> 'kind' = 'used_today', 'a second tap changes nothing';
  s := (select x from jsonb_array_elements(public.get_ledger(biz) -> 'sales') x where x ->> 'booking_id' = b1::text);
  assert s ->> 'package_use' = ada::text and (s ->> 'total_kobo')::int = 500000, s::text;
  assert (select x ->> 'status' from jsonb_array_elements(public.get_bookings(biz, now() - interval '1 day', now() + interval '1 day')) x where x ->> 'id' = b1::text) = 'arrived', 'she''s here';
  -- Undo: the visit and its bill go back.
  assert public.undo_package_visit((public.my_packages(biz) #>> '{sold,0,uses,0,id}')::uuid), 'undone';
  assert jsonb_array_length(public.my_packages(biz) #> '{sold,0,uses}') = 0, 'given back';
  assert not exists (select 1 from jsonb_array_elements(public.get_ledger(biz) -> 'sales') x where x ->> 'booking_id' = b1::text), 'no bill left';
  -- Without a booking picked, it finds the one today; cancelling that booking gives the visit back.
  assert public.use_package_visit(ada) ->> 'kind' = 'used', 'finds today''s booking';
  perform public.cancel_booking(biz, b1);
  assert jsonb_array_length(public.my_packages(biz) #> '{sold,0,uses}') = 0, 'cancelled: given back';
  -- No booking at all: a visit on its own, nothing to collect.
  r := public.use_package_visit(ada);
  assert r ->> 'kind' = 'used' and (r ->> 'due_kobo')::int = 0, r::text;
  assert public.undo_package_visit((public.my_packages(biz) #>> '{sold,0,uses,0,id}')::uuid), 'undone';
end $$;
reset role;
-- A no-show yesterday: the owner counts it, then she turns out to have come.
update public.bookings set starts_at = now() - interval '1 day', ends_at = now() - interval '23 hours', busy_from = null, busy_to = null, phone = '+2348031740001', status = 'no_show' where id = (select v from t where k = 'b2');
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); ada uuid := (select v from t where k = 'ada'); b2 uuid := (select v from t where k = 'b2'); r jsonb;
begin
  assert public.use_package_visit(ada, b2) ->> 'kind' = 'not_found', 'she didn''t come';
  r := public.use_package_visit(ada, b2, true);
  assert r ->> 'kind' = 'used' and (r ->> 'left')::int = 4 and r ->> 'sale_id' is null, r::text;
  assert public.use_package_visit(ada, b2, true) ->> 'kind' = 'already', 'once';
  perform public.mark_booking(biz, b2, 'arrived');
  r := public.use_package_visit(ada, b2);
  assert r ->> 'kind' = 'used' and (r ->> 'left')::int = 4, 'the same visit, not two: ' || r::text;
end $$;

-- By hand, a mistake taken back; the money goes with it.
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb; n int;
begin
  n := jsonb_array_length(public.get_ledger(biz) -> 'sales');
  r := public.sell_package((select v from t where k = 'offer'), 'Bisi', '+2348031740002', 'cash', 'live');
  assert r ->> 'kind' = 'sold' and (r ->> 'paid')::boolean, r::text;
  assert jsonb_array_length(public.get_ledger(biz) -> 'sales') = n + 1, 'one sale';
  assert public.cancel_sold_package((r ->> 'id')::uuid) ->> 'kind' = 'cancelled', 'a wrong tap';
  assert jsonb_array_length(public.get_ledger(biz) -> 'sales') = n, 'and its money';
end $$;

-- The last day, more time, and Tikka Plus ending.
reset role;
update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'biz');
update public.customer_packages set last_day = (now() at time zone 'Africa/Lagos')::date - 1 where id = (select v from t where k = 'ada');
set local role authenticated;
do $$
declare ada uuid := (select v from t where k = 'ada'); d date := (now() at time zone 'Africa/Lagos')::date; r jsonb;
begin
  assert public.sell_package((select v from t where k = 'offer'), 'Chi', '+2348031740003', 'cash', 'live') ->> 'kind' = 'needs_plus', 'no selling without Plus';
  assert public.use_package_visit(ada) ->> 'kind' = 'ended', 'time ran out';
  assert public.extend_package(ada, d - 1) = 'bad_day' and public.extend_package(ada, d + 400) = 'bad_day', 'later, within a year';
  assert public.extend_package(ada, d) = 'saved', 'more time, Plus or not';
  r := public.use_package_visit(ada);
  assert r ->> 'kind' = 'used' and (r ->> 'left')::int = 3, 'today still counts: ' || r::text;
end $$;

-- Someone else's business, and visitors.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c174-000000000002","role":"authenticated"}', true);
do $$
declare ok boolean := false;
begin
  begin perform public.my_packages((select v from t where k = 'biz')); exception when insufficient_privilege then ok := true; end;
  assert ok, 'owners only';
  ok := false;
  begin perform public.use_package_visit((select v from t where k = 'ada')); exception when insufficient_privilege then ok := true; end;
  assert ok, 'owners only';
  ok := false;
  begin perform public.package_page('abcdefghjkmn'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'the server only';
end $$;
reset role;

-- Forgetting her: the package and its visits go, the money stays without her name.
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c174-000000000002';
set local role authenticated;
do $$
declare r jsonb;
begin
  assert jsonb_array_length(public.admin_person_lookup('+2348031740001') -> 'packages') = 1, 'the lookup shows it';
  r := public.admin_forget_person('+2348031740001');
  assert (r ->> 'packages')::int = 1, r::text;
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from public.customer_packages where phone = '+2348031740001') and not exists (select 1 from public.package_uses), 'gone';
  assert exists (select 1 from public.sales where item = '5 visits: Gel nails' and phone is null and total_kobo = 6500000), 'the owner''s money stays right';
end $$;

rollback;
