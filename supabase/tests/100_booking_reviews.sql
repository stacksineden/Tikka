-- Reviews from bookings (20261227100000_booking_reviews.sql): only after the booking is marked
-- Arrived, once per booking, within 30 days; a booking made with a Tikka is one visit, so one review
-- between the pass and the card; the review shows on the business page labelled with the service.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c100-000000000001', 'owner100@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c100-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Review Bookings', 'reviewbk100', 'RB', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2500000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 60, '{}');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

-- Two plain bookings and a Tikka with a booking.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c100-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  insert into t values ('b1', (public.add_booking(biz, (select v from t where k = 'svc'), date_trunc('hour', now()) + interval '1 day', 'Bisi', '+2348100000001', true) ->> 'id')::uuid);
  insert into t values ('b2', (public.add_booking(biz, (select v from t where k = 'svc'), date_trunc('hour', now()) + interval '2 days', 'Kemi', '+2348100000002', true) ->> 'id')::uuid);
end $$;
reset role;

do $$
declare
  tok text := (select view_token from public.bookings where id = (select v from t where k = 'b1'));
begin
  -- Not in yet: nothing to review.
  assert public.booking_review_page(tok) ->> 'state' = 'not_visited', 'not visited yet';
  assert public.submit_booking_review(tok, 5, 'Lovely') ->> 'kind' = 'not_visited', 'refused before arriving';

  -- Marked Arrived: open, then one review, then reviewed.
  update public.bookings set status = 'arrived', marked_at = now() where id = (select v from t where k = 'b1');
  assert public.booking_review_page(tok) ->> 'state' = 'open', 'open once arrived';
  assert public.submit_booking_review(tok, 0, null) ->> 'kind' = 'invalid', 'rating 1 to 5';
  assert public.submit_booking_review(tok, 5, repeat('x', 141)) ->> 'kind' = 'invalid', '140 characters';
  assert public.submit_booking_review(tok, 5, '  Lovely   glam  ') ->> 'kind' = 'ok', 'reviewed';
  assert public.submit_booking_review(tok, 4, 'Again') ->> 'kind' = 'reviewed', 'once per booking';
  assert public.booking_review_page(tok) ->> 'state' = 'reviewed', 'shows as reviewed';
  assert public.booking_review_page(tok) -> 'review' ->> 'body' = 'Lovely glam', 'the review on the pass';
  assert (select service_name from public.reviews where booking_id = (select v from t where k = 'b1')) = 'Soft glam', 'labelled with the service';
  assert (select count(*) from public.get_business_reviews((select v from t where k = 'biz'))) = 1, 'on the business page';
  assert (select drop_title from public.get_business_reviews((select v from t where k = 'biz'))) = 'Soft glam', 'service as the label';
  assert (select rating_count from public.businesses where id = (select v from t where k = 'biz')) = 1, 'counts towards the rating';

  -- More than 30 days after the visit: closed. No show: never.
  update public.bookings set status = 'arrived', marked_at = now() - interval '31 days' where id = (select v from t where k = 'b2');
  assert public.submit_booking_review((select view_token from public.bookings where id = (select v from t where k = 'b2')), 5, null) ->> 'kind' = 'closed', 'closed after 30 days';
  update public.bookings set status = 'no_show', marked_at = now() where id = (select v from t where k = 'b2');
  assert public.submit_booking_review((select view_token from public.bookings where id = (select v from t where k = 'b2')), 5, null) ->> 'kind' = 'not_visited', 'a no-show can''t review';
  assert public.submit_booking_review('nope', 5, null) ->> 'kind' = 'not_found', 'unknown pass';
end $$;

-- A Tikka with a booking: one review between the two.
with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values ((select v from t where k = 'biz'), 'review-bk', 'Review drop', 10, 'once_per_drop', 0, now() - interval '1 day', now() + interval '10 days', 14, 'published', false)
  returning id
)
insert into t select 'drop', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'drop'), 'common', 'percent_off', 10, '10% off', 10);
select private.build_deck((select v from t where k = 'drop'));
do $$
begin
  if public.claim_on_page(public.create_claim_intent((select v from t where k = 'drop'), 'Tolu', false, 'v100', 'direct') ->> 'token', '+2348100000003') ->> 'kind' <> 'claimed' then
    raise exception 'claim failed';
  end if;
end $$;
insert into t select 'claim', id from public.claims where phone = '+2348100000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c100-000000000001","role":"authenticated"}', true);
insert into t select 'b3', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'), date_trunc('hour', now()) + interval '3 days', '', '', true, (select v from t where k = 'claim')) ->> 'id')::uuid;
reset role;

do $$
declare
  tok text := (select view_token from public.bookings where id = (select v from t where k = 'b3'));
  card text := (select view_token from public.claims where id = (select v from t where k = 'claim'));
begin
  update public.bookings set status = 'arrived', marked_at = now() where id = (select v from t where k = 'b3');
  update public.claims set redeemed_at = now() where id = (select v from t where k = 'claim');
  assert public.submit_booking_review(tok, 4, 'Good') ->> 'kind' = 'ok', 'reviewed from the pass';
  assert public.review_page(card) ->> 'state' = 'reviewed', 'the card shows it as reviewed';
  assert public.submit_review(card, 5, 'Twice') ->> 'kind' = 'reviewed', 'no second review from the card';
  assert (select count(*) from public.reviews where business_id = (select v from t where k = 'biz')) = 2, 'one review per visit';
end $$;

-- Customers can't call these directly; only the server can.
set local role anon;
do $$
begin
  perform public.booking_review_page('x');
  raise exception 'anon reached booking_review_page';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
