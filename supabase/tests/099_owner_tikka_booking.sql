-- "Book them in" for a Tikka (20261226200000_owner_tikka_booking.sql): the owner's booking keeps the
-- Tikka, is source 'owner' (the pass shows the balance, changes go through the business), takes the
-- agreed price, a deposit already paid and "paid in full" like any owner booking; a booking the
-- customer makes from their card stays 'tikka'; another business's Tikka is refused.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c099-000000000001', 'owner99@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c099-000000000002', 'other99@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c099-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Book Tikka', 'booktikka99', 'BT', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Makeup","price_kobo":5000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 60, '{}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c099-000000000002","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other Tikka', 'othertikka99', 'OT', 'Beauty', 'Lagos', 'Lagos', 'Ikeja', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'other'), '[{"name":"Nails","price_kobo":1000000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'other'), true, 2, 0, 60, '{}');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into t select 'osvc', id from public.business_services where business_id = (select v from t where k = 'other');

with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values ((select v from t where k = 'biz'), 'book-tikka', 'Book tikka drop', 10, 'once_per_drop', 0, now() - interval '1 day', now() + interval '10 days', 14, 'published', false)
  returning id
)
insert into t select 'drop', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'drop'), 'common', 'percent_off', 10, '10% off makeup', 10);
select private.build_deck((select v from t where k = 'drop'));
do $$
begin
  if public.claim_on_page(public.create_claim_intent((select v from t where k = 'drop'), 'Adeola', false, 'v99', 'direct') ->> 'token', '+2348099000001') ->> 'kind' <> 'claimed' then
    raise exception 'claim failed';
  end if;
end $$;
insert into t select 'claim', id from public.claims where phone = '+2348099000001' and drop_id = (select v from t where k = 'drop');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c099-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
  bk uuid;
begin
  r := public.add_booking(biz, (select v from t where k = 'svc'), date_trunc('hour', now()) + interval '2 days', '', '', true, (select v from t where k = 'claim'));
  assert r ->> 'kind' = 'booked', 'booked for the Tikka: ' || r::text;
  bk := (r ->> 'id')::uuid;
  insert into t values ('bk', bk);
  -- The agreed price after the Tikka, the deposit she already sent, the rest at the visit.
  assert public.set_booking_price(biz, bk, 4500000) is not null, 'agreed price';
  assert public.record_booking_deposit(biz, bk, 2000000, 'transfer', now() - interval '3 days') = 'saved', 'deposit saved';
end $$;
reset role;

do $$
declare
  bk uuid := (select v from t where k = 'bk');
begin
  assert (select source = 'owner' and claim_id = (select v from t where k = 'claim') and phone = '+2348099000001' and first_name = 'Adeola' from public.bookings where id = bk), 'owner-added, the Tikka''s name and number';
  assert (select price_kobo from public.bookings where id = bk) = 4500000, 'price kept';
  assert (select deposit_paid_kobo from public.bookings where id = bk) = 2000000, 'deposit on the booking';
end $$;

do $$
declare
  tok text := (select view_token from public.bookings where claim_id = (select v from t where k = 'claim'));
  p jsonb := public.booking_pass((select view_token from public.bookings where claim_id = (select v from t where k = 'claim')));
begin
  assert p ->> 'source' = 'owner', 'the pass shows the balance like any owner booking';
  assert public.change_from_pass(tok, 'cancel', null) ->> 'kind' = 'ask_business', 'changed by messaging the business';
  assert (select count(*) from public.bookings where claim_id = (select v from t where k = 'claim') and status = 'booked') = 1, 'still booked';
end $$;

-- The other owner can't book a Tikka that isn't theirs.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c099-000000000002","role":"authenticated"}', true);
do $$
begin
  assert public.add_booking((select v from t where k = 'other'), (select v from t where k = 'osvc'), date_trunc('hour', now()) + interval '2 days', '', '', true, (select v from t where k = 'claim')) ->> 'kind' = 'not_found', 'another business''s Tikka';
end $$;
reset role;

rollback;
