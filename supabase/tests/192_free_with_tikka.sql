-- A visit covered by a free reward (20261231960000_free_with_tikka.sql): the owner marks it, it costs ₦0
-- and is paid in full, going back restores the price, extras are owed, and nobody else can mark it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c192-000000000001', 'owner192@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c192-000000000002', 'other192@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c192-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Free Glam', 'freeglam192', 'FG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2600000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 3, 0, 60, '{}');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d uuid;
begin
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values (biz, 'free-192', 'Free glam', 10, 'once_per_drop', 0, now() - interval '1 day', now() + interval '10 days', 14, 'published', false)
  returning id into d;
  insert into public.rewards (drop_id, tier, kind, title, quantity) values (d, 'common', 'free_item', 'Free Christmas glam', 10);
  perform private.build_deck(d);
  perform public.claim_on_page(public.create_claim_intent(d, 'Joy', false, 'v192', 'direct') ->> 'token', '+2348091920001');
  insert into t select 'claim', id from public.claims where drop_id = d;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c192-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  svc uuid := (select v from t where k = 'svc');
  bk uuid;
  plain uuid;
  b public.bookings%rowtype;
begin
  bk := (public.add_booking(biz, svc, date_trunc('hour', now()) + interval '2 days', '', '', true, (select v from t where k = 'claim')) ->> 'id')::uuid;
  assert (select price_kobo from public.bookings where id = bk) = 2600000, 'full price until the owner says it''s free';

  assert public.set_booking_free(biz, bk, true) = 'saved', 'marked free';
  assert public.set_booking_free(biz, bk, true) = 'saved', 'twice is fine';
  select * into b from public.bookings where id = bk;
  assert b.price_kobo = 0 and b.paid_in_full and b.price_before_full = 2600000 and b.tikka_off_kobo = 2600000, 'nothing to pay';
  assert (select (x ->> 'paid_in_full')::boolean and (x ->> 'price_kobo')::int = 0 from jsonb_array_elements(public.get_bookings(biz, now(), now() + interval '30 days')) x where x ->> 'id' = bk::text), 'listed as free';
  assert (select (p ->> 'paid_in_full')::boolean and (p ->> 'price_kobo')::int = 0 from (select public.booking_pass(b.view_token) p) q), 'the pass knows';

  -- Not free after all.
  assert public.set_booking_free(biz, bk, false) = 'saved', 'back';
  select * into b from public.bookings where id = bk;
  assert b.price_kobo = 2600000 and not b.paid_in_full and b.price_before_full is null and b.tikka_off_kobo = 0, 'the price is back';

  -- An extra on a free visit is owed; what the reward took off is kept.
  perform public.set_booking_free(biz, bk, true);
  assert public.add_to_booking(biz, bk, 'Lashes', 500000) = 'saved', 'extra';
  select * into b from public.bookings where id = bk;
  assert b.price_kobo = 500000 and not b.paid_in_full and b.tikka_off_kobo = 2600000, '₦5,000 owed';

  -- Change total on a free visit: owed, never "paid in full".
  perform public.set_booking_price(biz, bk, 2600000);
  perform public.set_booking_free(biz, bk, true);
  perform public.set_booking_price(biz, bk, 1000000);
  assert (select price_kobo = 1000000 and not paid_in_full from public.bookings where id = bk), 'a new total is owed';

  -- A deposit already paid: it isn't free.
  perform public.record_booking_deposit(biz, bk, 500000, 'cash');
  assert public.set_booking_free(biz, bk, true) = 'has_deposit', 'money was paid';
  perform public.record_booking_deposit(biz, bk, 0, 'cash');

  -- A deposit put on a free visit becomes its price, counted.
  assert public.set_booking_free(biz, bk, true) = 'saved', 'free again';
  perform public.record_booking_deposit(biz, bk, 300000, 'cash');
  assert (select price_kobo = 300000 and deposit_paid_kobo = 300000 and not paid_in_full from public.bookings where id = bk), 'the deposit is what they paid';
  perform public.record_booking_deposit(biz, bk, 0, 'cash');

  -- Finished at ₦0: a bill with nothing on it, and it can't change after.
  perform public.set_booking_free(biz, bk, true);
  perform public.record_sale(biz, 'Joy', 'Soft glam', 0, 0, 'cash', bk, '+2348091920001');
  assert (select total_kobo from public.sales where booking_id = bk) = 0, 'nothing in Money';
  assert public.set_booking_free(biz, bk, false) = 'settled', 'finished';

  -- Only with a Tikka.
  plain := (public.add_booking(biz, svc, date_trunc('hour', now()) + interval '3 days', 'Ada', '+2348091920002', true) ->> 'id')::uuid;
  assert public.set_booking_free(biz, plain, true) = 'no_tikka', 'no reward on it';
  insert into t values ('bk', bk);
end $$;

-- Another business's owner can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c192-000000000002","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.set_booking_free((select v from t where k = 'biz'), (select v from t where k = 'bk'), true);
    raise exception 'should have been refused';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  assert not has_function_privilege('anon', 'public.set_booking_free(uuid, uuid, boolean)', 'execute'), 'never signed out';
end $$;

rollback;
