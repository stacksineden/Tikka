-- One payment, counted once (20261231890000_counted_once.sql): what's typed at the counter is the visit
-- in all, so money already on the booking, a sale or a payment link isn't added again, in either order;
-- money on top still counts, taking a payment off brings the typed amount back, and other people, other
-- days and other businesses never mix.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c185-000000000001', 'once185@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c185-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Once Glam', 'once185', 'OG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values ((select v from t where k = 'biz'), 'once', 'Once drop', 10, 'once_per_drop', 0, now() - interval '5 days', now() + interval '10 days', 14, 'published', false) returning id
) insert into t select 'drop', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'drop'), 'common', 'amount_off', 500000, '₦5,000 off', 10);
select private.build_deck((select v from t where k = 'drop'));
create function pg_temp.claim(p_visitor text, p_phone text) returns uuid language plpgsql as $$
begin
  perform public.claim_on_page(public.create_claim_intent((select v from t where k = 'drop'), 'Ada', false, p_visitor, 'direct') ->> 'token', p_phone);
  return (select id from public.claims where phone = p_phone and drop_id = (select v from t where k = 'drop') and kind = 'drop');
end $$;
insert into t select 'c' || n, pg_temp.claim('v185' || n, '+23480318500' || lpad(n::text, 2, '0')) from generate_series(1, 6) n;
create function pg_temp.book(p_n int, p_claim boolean, p_kobo int, p_at timestamptz) returns uuid language sql as $$
  insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token, price_kobo, price_kind, claim_id, deposit_paid_kobo, deposit_paid_at, deposit_method, deposit_counts)
  values ((select v from t where k = 'biz'), 'Soft glam', 60, p_at, p_at + interval '1 hour', 'Ada', '+23480318500' || lpad(p_n::text, 2, '0'), 'owner', 'arrived',
          private.booking_code(), encode(extensions.gen_random_bytes(12), 'hex'), 2000000, 'fixed',
          case when p_claim then (select v from t where k = 'c' || p_n) end, p_kobo, case when p_kobo is not null then now() end, case when p_kobo is not null then 'transfer' end, true)
  returning id;
$$;
create function pg_temp.bill(p_n int) returns int language sql as $$ select coalesce(bill_amount_kobo, 0) from public.claims where id = (select v from t where k = 'c' || p_n) $$;
create function pg_temp.redeem(p_n int, p_kobo int) returns text language plpgsql as $$
begin
  return public.confirm_redemption((select v from t where k = 'biz'), (select code from public.claims where id = (select v from t where k = 'c' || p_n)), p_kobo) ->> 'kind';
end $$;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d uuid := (select v from t where k = 'drop');
  base bigint := (public.platform_stats() ->> 'total_kobo')::bigint;
  b uuid; s uuid; r jsonb;
  total bigint;
begin
  -- 1. Paid on the Tikka's booking, then typed at the counter.
  b := pg_temp.book(1, true, 1500000, now());
  total := (public.platform_stats() ->> 'total_kobo')::bigint - base;
  assert pg_temp.redeem(1, 1500000) = 'redeemed', 'redeemed';
  assert pg_temp.bill(1) = 0, 'booking first: once';
  assert (public.platform_stats() ->> 'total_kobo')::bigint - base = total, 'the homepage doesn''t move';
  assert (select spent_typed_kobo from public.claims where id = (select v from t where k = 'c1')) = 1500000, 'what was typed is kept';

  -- 2. Typed first; the booking (same number, same day, not connected) marked paid weeks later.
  b := pg_temp.book(2, false, null, now());
  assert pg_temp.redeem(2, 2000000) = 'redeemed' and pg_temp.bill(2) = 2000000, 'nothing recorded yet: the counter''s amount counts';
  update public.bookings set deposit_paid_kobo = 2000000, deposit_paid_at = now(), deposit_method = 'transfer' where id = b;
  assert pg_temp.bill(2) = 0, 'typed first: once';
  assert (select claim_id is null and price_kobo = 2000000 from public.bookings where id = b), 'the booking isn''t touched';
  update public.bookings set deposit_paid_kobo = null, deposit_paid_at = null, deposit_method = null where id = b;
  assert pg_temp.bill(2) = 2000000, 'taken off the booking: the typed amount is back';
  update public.bookings set deposit_paid_kobo = 2000000, deposit_paid_at = now(), deposit_method = 'transfer' where id = b;

  -- 3. A deposit on the booking and more at the counter; then the rest taken on Today.
  b := pg_temp.book(3, true, 500000, now());
  assert pg_temp.redeem(3, 2000000) = 'redeemed' and pg_temp.bill(3) = 1500000, 'only what isn''t on the booking';
  insert into public.sales (business_id, name, item, total_kobo, booking_id, phone) values (biz, 'Ada', 'Soft glam', 1500000, b, '+2348031850003') returning id into s;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (s, biz, 1500000, 'cash');
  assert pg_temp.bill(3) = 0, 'the rest is on Today now';

  -- 4. A sale the same day. 5. Another day's booking is another visit. 6. No booking at all.
  assert pg_temp.redeem(4, 700000) = 'redeemed' and pg_temp.bill(4) = 700000, 'typed';
  insert into public.sales (business_id, name, item, total_kobo, phone) values (biz, 'Ada', 'Lashes', 700000, '+2348031850004') returning id into s;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (s, biz, 700000, 'cash');
  assert pg_temp.bill(4) = 0, 'the sale is that visit';
  delete from public.sale_payments where sale_id = s;
  assert pg_temp.bill(4) = 700000, 'removed: back';
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (s, biz, 700000, 'cash');
  perform pg_temp.book(5, false, 900000, now() - interval '3 days');
  assert pg_temp.redeem(5, 900000) = 'redeemed' and pg_temp.bill(5) = 900000, 'another day is another visit';
  assert pg_temp.redeem(6, 1000000) = 'redeemed' and pg_temp.bill(6) = 1000000, 'counter only: counts';

  -- 15,000 + 20,000 + 20,000 + 7,000 + (9,000 + 9,000) + 10,000: every naira once.
  assert (public.platform_stats() ->> 'total_kobo')::bigint - base = 9000000, 'homepage ' || ((public.platform_stats() ->> 'total_kobo')::bigint - base);
end $$;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); d uuid := (select v from t where k = 'drop'); r jsonb; c text;
begin
  -- The drop's results: the visits with its Tikkas, once each (not the other day's ₦9,000).
  r := public.get_drop_report_data(d);
  assert (r ->> 'booking_kobo')::bigint + (select coalesce(sum((x ->> 'bill_kobo')::bigint), 0) from jsonb_array_elements(r -> 'claims') x) = 8100000, 'results ' || r::text;
  -- The owner still sees what each visit cost.
  assert (select bill_amount_kobo from public.get_leads(biz) where claim_id = (select v from t where k = 'c1')) = 1500000, 'leads';
  select code into c from public.claims where id = (select v from t where k = 'c2');
  -- Typed again: more is the visit's new total, less is on the booking.
  r := public.set_redemption_amount(biz, 1000000, (select v from t where k = 'c1'));
  assert r ->> 'kind' = 'on_booking' and (r ->> 'amount_kobo')::int = 1500000, r::text;
  r := public.set_redemption_amount(biz, 1500000, (select v from t where k = 'c1'));
  assert r ->> 'kind' = 'saved', r::text;
  r := public.set_redemption_amount(biz, 1800000, (select v from t where k = 'c1'));
  assert r ->> 'kind' = 'saved', r::text;
end $$;
reset role;
do $$ begin
  assert pg_temp.bill(1) = 300000, 'the extra ₦3,000 counts';
  assert not has_function_privilege('authenticated', 'private.visit_money(uuid, uuid, text, timestamptz, boolean)', 'execute'), 'private';
end $$;
rollback;
