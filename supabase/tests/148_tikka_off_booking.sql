-- A Tikka's money off comes off its booking (20261231510000_tikka_off_booking.sql): ₦ off and % off come
-- off the price once (kept in tikka_off_kobo), a minimum spend still applies, free items take nothing
-- off, and Change total afterwards is the owner's final price (the Tikka never comes off twice).
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c148-000000000001', 'owner148@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c148-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Tikka Off', 'tikkaoff148', 'TO', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2600000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 3, 0, 60, '{}');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

-- Three drops, one reward each: ₦5,000 off, 20% off from ₦50,000, a free item.
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d uuid;
  spec record;
  n int := 0;
begin
  for spec in select * from (values ('amount_off', 500000::numeric, null::int, '₦5,000 off any makeup', 'amt'),
                                    ('percent_off', 20, 5000000, '20% off over ₦50,000', 'pct'),
                                    ('free_item', null, null, 'Free lashes', 'free')) v(kind, value, min_spend, title, k) loop
    n := n + 1;
    insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
    values (biz, 'off-' || spec.k, 'Drop ' || spec.k, 10, 'once_per_drop', 0, now() - interval '1 day', now() + interval '10 days', 14, 'published', false)
    returning id into d;
    insert into public.rewards (drop_id, tier, kind, value, title, quantity, min_spend_kobo) values (d, 'common', spec.kind, spec.value, spec.title, 10, spec.min_spend);
    perform private.build_deck(d);
    if public.claim_on_page(public.create_claim_intent(d, 'Rachael', false, 'v148' || n, 'direct') ->> 'token', '+234809914800' || n) ->> 'kind' <> 'claimed' then
      raise exception 'claim failed for %', spec.k;
    end if;
    insert into t select 'c_' || spec.k, id from public.claims where drop_id = d;
  end loop;
end $$;

-- The owner, signed in. The checks below read the tables, which only the test's own role can (the
-- functions still see the owner through the claims).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c148-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  svc uuid := (select v from t where k = 'svc');
  bk uuid;
begin
  -- ₦5,000 off: ₦26,000 → ₦21,000; the deposit and the rest follow.
  bk := (public.add_booking(biz, svc, date_trunc('hour', now()) + interval '2 days', '', '', true, (select v from t where k = 'c_amt')) ->> 'id')::uuid;
  assert (select price_kobo from public.bookings where id = bk) = 2100000, 'amount off taken';
  assert (select tikka_off_kobo from public.bookings where id = bk) = 500000, 'amount off kept';
  assert public.record_booking_deposit(biz, bk, 1000000, 'transfer', now()) = 'saved', 'deposit';
  assert (select price_kobo from public.bookings where id = bk) = 2100000, 'deposit leaves the price';
  -- Change total is final: the Tikka doesn't come off again.
  perform public.set_booking_price(biz, bk, 2000000);
  assert (select price_kobo from public.bookings where id = bk) = 2000000, 'owner''s total kept';
  assert (select tikka_off_kobo from public.bookings where id = bk) = 500000, 'still ₦5,000 off';
  -- get_bookings says so.
  assert (select (x ->> 'tikka_off_kobo')::int from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '30 days')) x where x ->> 'id' = bk::text) = 500000, 'listed';

  -- 20% off from ₦50,000: a ₦26,000 booking is under it, nothing off.
  bk := (public.add_booking(biz, svc, date_trunc('hour', now()) + interval '3 days', '', '', true, (select v from t where k = 'c_pct')) ->> 'id')::uuid;
  assert (select price_kobo from public.bookings where id = bk) = 2600000, 'under the minimum: full price';
  assert (select tikka_off_kobo from public.bookings where id = bk) = 0, 'nothing off';

  -- A free item takes nothing off.
  bk := (public.add_booking(biz, svc, date_trunc('hour', now()) + interval '4 days', '', '', true, (select v from t where k = 'c_free')) ->> 'id')::uuid;
  assert (select price_kobo from public.bookings where id = bk) = 2600000, 'free item: full price';
end $$;
reset role;

-- % off over the minimum: 20% of ₦60,000 is ₦12,000.
do $$ begin
  assert private.tikka_off_kobo((select v from t where k = 'c_pct'), 6000000) = 1200000, '20% off';
  assert private.tikka_off_kobo((select v from t where k = 'c_amt'), 300000) = 300000, 'never more than the price';
end $$;

rollback;
