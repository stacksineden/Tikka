-- Quotes paid in parts (20261231770000_quote_parts.sql): parts must add up and come before the day;
-- accepting puts the plan on the booking; the bride pays the next part through a link; short, by-hand
-- and early payments all move the same plan along; every payment is counted once, on its own day;
-- only the owner adds or removes payments; settling the visit closes an open part.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c173-000000000001', 'owner173@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c173-000000000002', 'other173@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c173-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Parts Glam', 'partsglam173', 'PG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 1, 0, 30, '{}');

-- ₦500,000: ₦200,000 now, ₦150,000 in 30 days, ₦150,000 in 60 days; the wedding in 67.
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d date := (now() at time zone 'Africa/Lagos')::date;
  base jsonb := jsonb_build_object('first_name', 'Tola', 'phone', '+2348031730001', 'title', 'Wedding makeup',
    'starts_at', ((d + 67)::timestamp + interval '8 hours') at time zone 'Africa/Lagos', 'whole_day', true,
    'lines', '[{"label":"Bride","kobo":50000000}]'::jsonb, 'deposit_kobo', 20000000);
  function_ok jsonb;
begin
  assert public.save_quote(biz, null, base || jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('kobo', 10000000, 'due', d + 30)))) ->> 'kind' = 'bad_parts', 'must add up';
  assert public.save_quote(biz, null, base || jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('kobo', 30000000, 'due', d + 68)))) ->> 'kind' = 'bad_parts', 'not after the day';
  assert public.save_quote(biz, null, base || jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('kobo', 30000000, 'due', d)))) ->> 'kind' = 'bad_parts', 'not today';
  assert public.save_quote(biz, null, base || jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('kobo', 15000000, 'due', d + 40), jsonb_build_object('kobo', 15000000, 'due', d + 30)))) ->> 'kind' = 'bad_parts', 'in date order';
  assert public.save_quote(biz, null, base || jsonb_build_object('deposit_kobo', 0, 'parts', jsonb_build_array(jsonb_build_object('kobo', 50000000, 'due', d + 30)))) ->> 'kind' = 'bad_parts', 'needs a deposit';
  assert public.save_quote(biz, null, base || jsonb_build_object('parts', jsonb_build_array(jsonb_build_object('kobo', 30000000, 'due', 'soon')))) ->> 'kind' = 'bad_parts', 'a real date';
  -- Without parts, as before.
  assert public.save_quote(biz, null, base || '{"first_name":"Plain"}') ->> 'kind' = 'saved', 'no parts';
  function_ok := public.save_quote(biz, null, base || jsonb_build_object('parts', jsonb_build_array(
    jsonb_build_object('kobo', 15000000, 'due', d + 30), jsonb_build_object('kobo', 15000000, 'due', d + 60))));
  assert function_ok ->> 'kind' = 'saved', function_ok::text;
  insert into t values ('q', (function_ok ->> 'id')::uuid);
  -- Booked with the deposit in cash.
  function_ok := public.book_quote((select v from t where k = 'q'), 20000000, 'cash', now() - interval '2 days');
  assert function_ok ->> 'kind' = 'booked', function_ok::text;
  insert into t values ('bk', (function_ok ->> 'id')::uuid);
end $$;
reset role;

-- Transfers straight to the business.
update public.businesses set verified = true where id = (select v from t where k = 'biz');
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Parts Owner', '00000000-0000-4000-c173-000000000001/kyc/id.webp', 'no', 'approved', now());
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 5000000);
update public.app_switches set direct_transfers = true;
select public.save_payout_account((select v from t where k = 'biz'), '00000000-0000-4000-c173-000000000001', '50515', 'Moniepoint', '8123456789', 'PARTS OWNER', null, 'live');
update public.business_payouts set account_checked_at = now() + interval '1 second' where business_id = (select v from t where k = 'biz');

do $$
declare
  bk uuid := (select v from t where k = 'bk');
  biz uuid := (select v from t where k = 'biz');
  tok text := (select view_token from public.bookings where id = (select v from t where k = 'bk'));
  d date := (now() at time zone 'Africa/Lagos')::date;
  b public.bookings%rowtype;
  r jsonb;
  r2 jsonb;
begin
  select * into b from public.bookings where id = bk;
  assert (b.plan ->> 'hold')::int = 20000000 and jsonb_array_length(b.plan -> 'parts') = 2, 'the plan is on the booking: ' || coalesce(b.plan::text, 'none');
  assert private.plan_due(b.plan, b.price_kobo, b.deposit_paid_kobo, d) = 0, 'nothing due yet';
  assert private.plan_due(b.plan, b.price_kobo, b.deposit_paid_kobo, d + 30) = 15000000, 'the second part is due';
  assert private.plan_due(b.plan, b.price_kobo, b.deposit_paid_kobo, d + 90) = 30000000, 'both';

  -- The bride: ₦150,000 next, above Tikka's card maximum but fine by transfer. Asked twice, one link.
  r := public.pay_booking_part(tok, false, 'live');
  r2 := public.pay_booking_part(tok, false, 'live');
  assert r ->> 'kind' = 'link' and r = r2, r::text || r2::text;
  assert (select amount_kobo = 15000000 and part and booking_id = bk and pay_by = 'transfer' from public.pay_links where token = r ->> 'token'), 'the next part, by transfer';
  assert public.pay_link_page(r ->> 'token') ->> 'booking_token' = tok, 'back to the pass';
  -- Everything left instead: a new link, the other closes.
  r2 := public.pay_booking_part(tok, true, 'live');
  assert (select amount_kobo from public.pay_links where token = r2 ->> 'token') = 30000000, 'everything left';
  assert (select status from public.pay_links where token = r ->> 'token') = 'cancelled', 'one open link';
  -- She said she sent it: it stays, whatever she taps next.
  r := public.pay_booking_part(tok, false, 'live');
  perform public.mark_link_sent(r ->> 'token', null::int);
  assert public.pay_booking_part(tok, true, 'live') ->> 'token' = r ->> 'token', 'kept until the owner answers';
  insert into t select 'l1', id from public.pay_links where token = r ->> 'token';
end $$;

-- The owner: only ₦100,000 of it came in.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c173-000000000001","role":"authenticated"}', true);
insert into res select 'short', public.answer_link_transfer((select v from t where k = 'l1'), true, 10000000);
insert into res select 'ledger', public.get_ledger((select v from t where k = 'biz'));
insert into res select 'list', public.get_bookings((select v from t where k = 'biz'), now(), now() + interval '90 days');
insert into res select 'deposits', public.get_deposits((select v from t where k = 'biz'));
insert into res select 'dep_change', to_jsonb(public.record_booking_deposit((select v from t where k = 'biz'), (select v from t where k = 'bk'), 100000, 'cash', now()));
reset role;
do $$
declare
  b public.bookings%rowtype;
  d date := (now() at time zone 'Africa/Lagos')::date;
begin
  select * into b from public.bookings where id = (select v from t where k = 'bk');
  assert (select v ->> 'kind' from res where k = 'short') = 'received', (select v from res where k = 'short')::text;
  assert b.deposit_paid_kobo = 30000000, '₦300,000 paid so far: ' || b.deposit_paid_kobo;
  assert b.deposit_method = 'cash', 'the first payment stays as it was';
  assert private.plan_next(b.plan, b.price_kobo, b.deposit_paid_kobo) = 5000000, 'the ₦50,000 short is next';
  assert private.plan_due(b.plan, b.price_kobo, b.deposit_paid_kobo, d + 30) = 5000000, 'and due on the same date';
  -- Counted once: on the booking, not as a sale; its receipt says it's paid.
  assert jsonb_array_length((select v from res where k = 'ledger') -> 'sales') = 0, 'not a sale: ' || (select v from res where k = 'ledger')::text;
  assert (select s.total_kobo = 10000000 and s.receipt_token is not null from public.sales s join public.pay_links l on l.sale_id = s.id where l.id = (select v from t where k = 'l1')), 'its own receipt, nothing owed on it';
  assert (select v -> 0 -> 'later_payments' -> 0 ->> 'kobo' from res where k = 'list') = '10000000', (select v from res where k = 'list')::text;
  assert (select v -> 0 ->> 'paid_kobo' from res where k = 'deposits') = '20000000', 'the deposit alone: ' || (select v from res where k = 'deposits')::text;
  assert (select v #>> '{}' from res where k = 'dep_change') = 'has_parts', 'the deposit can''t change under later payments';
end $$;

-- By hand: a wrong amount, a right one, taken back, added again.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c173-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  bk uuid := (select v from t where k = 'bk');
  pid uuid;
  link_pid uuid;
begin
  assert public.add_booking_payment(biz, bk, 20000001, 'cash', null) = 'bad_amount', 'never more than what''s left';
  assert public.add_booking_payment(biz, bk, 5000000, 'pay_link', null) = 'bad_method', 'by hand only';
  assert public.add_booking_payment(biz, bk, 5000000, 'cash', now() + interval '2 days') = 'bad_date', 'not in the future';
  assert public.add_booking_payment(biz, bk, 5000000, 'cash', now() - interval '1 day') = 'saved', 'saved';
  select (x ->> 'id')::uuid into pid from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '90 days') -> 0 -> 'later_payments') x where x ->> 'method' = 'cash';
  select (x ->> 'id')::uuid into link_pid from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '90 days') -> 0 -> 'later_payments') x where x ->> 'method' = 'pay_link';
  assert public.remove_booking_payment(biz, link_pid) = 'paid_online', 'a link''s payment stays';
  assert public.remove_booking_payment(biz, pid) = 'removed', 'taken back';
  assert (public.get_bookings(biz, now(), now() + interval '90 days') -> 0 ->> 'deposit_paid_kobo')::int = 30000000, 'back to ₦300,000';
  assert public.add_booking_payment(biz, bk, 5000000, 'cash', null) = 'saved', 'again';
  assert public.mark_job(biz, 'part', bk::text || ':2027-01-01', false), 'a reminder can be marked';
end $$;
-- Someone else can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c173-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.add_booking_payment((select v from t where k = 'biz'), (select v from t where k = 'bk'), 100000, 'cash', null);
    assert false, 'not the owner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.pay_booking_part('x', false, 'live');
    assert false, 'server only';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.booking_payments;
    assert false, 'no direct access';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- An open part closes when the visit is settled on Today, and the plan is done once it's all paid.
do $$
declare
  bk uuid := (select v from t where k = 'bk');
  biz uuid := (select v from t where k = 'biz');
  tok text := (select view_token from public.bookings where id = (select v from t where k = 'bk'));
  r jsonb := public.pay_booking_part(tok, false, 'live');
  b public.bookings%rowtype;
begin
  assert (select amount_kobo from public.pay_links where token = r ->> 'token') = 15000000, 'the last part';
  -- Late parts are counted for Tikka Plus only.
  update public.bookings set plan = jsonb_set(jsonb_set(plan, '{parts,0,due}', to_jsonb(((now() at time zone 'Africa/Lagos')::date - 9)::text)),
    '{parts,1,due}', to_jsonb(((now() at time zone 'Africa/Lagos')::date - 1)::text)) where id = bk;
  assert not exists (select 1 from public.parts_due_today() x where x.business_id = biz), 'not without Plus';
  update public.businesses set plus_until = now() + interval '5 days' where id = biz;
  assert (select n = 1 and kobo = 15000000 from public.parts_due_today() x where x.business_id = biz), 'one late, with Plus';
  insert into public.sales (business_id, name, item, total_kobo, booking_id) values (biz, 'Tola', 'Wedding makeup', 15000000, bk);
  assert (select status from public.pay_links where token = r ->> 'token') = 'cancelled', 'closed by the visit''s bill';
  assert public.pay_booking_part(tok, false, 'live') ->> 'kind' = 'settled', 'settled';
  delete from public.sales where booking_id = bk;
  insert into public.booking_payments (booking_id, business_id, kobo, method) values (bk, biz, 15000000, 'transfer');
  select * into b from public.bookings where id = bk;
  assert b.deposit_paid_kobo = 50000000 and private.plan_next(b.plan, b.price_kobo, b.deposit_paid_kobo) is null, 'all paid';
  assert public.pay_booking_part(tok, false, 'live') ->> 'kind' = 'paid', 'nothing left';
  -- Extras added later aren't in the plan: paid on the day, or now if she likes.
  update public.bookings set price_kobo = 52000000 where id = bk;
  assert private.plan_due(b.plan, 52000000, 50000000, current_date + 400) = 0, 'extras aren''t late';
  r := public.pay_booking_part(tok, false, 'live');
  assert (select amount_kobo from public.pay_links where token = r ->> 'token') = 2000000, 'the extra can be paid';
end $$;

rollback;
