-- "Working with a budget?" (20261231991000_price_offers.sql): the last price is the owner's only; at or above
-- it she's told yes, below it the owner is asked; one try per service; the booking, its deposit and extras
-- follow the agreed price; used once; gone when it runs out.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c196-000000000001', 'own196@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c196-000000000003', 'oth196@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c196-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Kemi Glam', 'kemi196', 'KG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  perform public.save_services(biz, '[
    {"name": "Soft glam", "price_kobo": 2500000, "price_kind": "fixed", "minutes": 60, "extras": [{"name": "Lashes", "price_kobo": 300000}]},
    {"name": "Braids", "price_kobo": 2000000, "price_kind": "fixed", "minutes": 60, "options": [{"label": "Short", "price_kobo": 2000000, "minutes": 60}, {"label": "Long", "price_kobo": 3000000, "minutes": 90}]},
    {"name": "Bridal", "price_kind": "ask", "quote": true}]');
  assert public.set_last_prices(biz, 'Soft glam', '[{"kobo": 2600000}]') = 'too_high', 'never above the price';
  assert public.set_last_prices(biz, 'Bridal', '[{"kobo": 2600000}]') = 'bad_price', 'not for quotes';
  assert public.set_last_prices(biz, 'Nope', '[]') = 'not_found', 'their own service';
  assert public.set_last_prices(biz, 'Soft glam', '[{"kobo": 2000000}]') = 'saved', 'saved';
  assert public.set_last_prices(biz, 'Braids', '[{"option": "Long", "kobo": 2500000}]') = 'saved', 'per option';
  r := public.my_price_offers(biz);
  assert jsonb_array_length(r -> 'last') = 2, 'last prices kept';
  perform public.set_budgets(biz, true);
  begin perform public.offer_price(biz, 'Soft glam', '', 2200000, 'v1'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.price_offer('x'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.service_last_prices; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c196-000000000003","role":"authenticated"}', true);
do $$ begin
  begin perform public.my_price_offers((select v from t where k = 'biz')); assert false, 'owner only'; exception when insufficient_privilege then null; end;
  begin perform public.set_last_prices((select v from t where k = 'biz'), 'Soft glam', '[]'); assert false, 'owner only'; exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.booking_settings (business_id, enabled, deposit_mode, deposit_percent) values ((select v from t where k = 'biz'), true, 'percent', 30)
  on conflict (business_id) do update set enabled = true;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  glam uuid := (select id from public.business_services where business_id = biz and name = 'Soft glam');
  braids uuid := (select id from public.business_services where business_id = biz and name = 'Braids');
  s timestamptz := (((now() at time zone 'Africa/Lagos')::date + 3) + time '12:00') at time zone 'Africa/Lagos';
  yes jsonb; ask jsonb; r jsonb; bk public.bookings%rowtype;
begin
  assert public.offer_price(biz, 'Soft glam', '', 2500000, 'v1') ->> 'kind' = 'enough', 'the price is the price';
  assert public.offer_price(biz, 'Soft glam', '', 100, 'v1') ->> 'kind' = 'low', 'a real amount';
  assert public.offer_price(biz, 'Bridal', '', 2000000, 'v1') ->> 'kind' = 'not_found', 'not for quotes';
  yes := public.offer_price(biz, 'Soft glam', '', 2200000, 'v1');
  assert yes ->> 'kind' = 'yes' and (yes ->> 'kobo')::int = 2200000, 'above the last price: her price, not the last price';
  assert public.offer_price(biz, 'Soft glam', '', 2000000, 'v1') = yes, 'trying lower changes nothing';
  ask := public.offer_price(biz, 'Soft glam', '', 1800000, 'v2');
  assert ask ->> 'kind' = 'ask' and not ask ? 'kobo', 'below it: the owner is asked, and she isn''t told why';
  assert public.offer_price(biz, 'Soft glam', '', 2100000, 'v2') = ask, 'no second try to find the last price';
  assert public.offer_price(biz, 'Braids', 'Short', 1900000, 'v2') ->> 'kind' = 'ask', 'no last price: the owner is asked';
  assert public.offer_price(biz, 'Braids', 'Long', 2500000, 'v3') ->> 'kind' = 'yes', 'exactly the last price is fine';

  -- The price follows it: extras on top.
  r := public.price_booking(biz, glam, jsonb_build_object('offer', yes ->> 'token', 'extras', '[0]'::jsonb), 'test', null);
  assert (r ->> 'total_kobo')::int = 2500000 and r ->> 'detail' = 'lashes, agreed price', 'agreed price plus the extra: ' || r::text;
  r := public.price_booking(biz, glam, '{}', 'test', null);
  assert (r ->> 'total_kobo')::int = 2500000 and r ->> 'detail' is null, 'everyone else pays the price';
  begin perform public.price_booking(biz, braids, jsonb_build_object('offer', yes ->> 'token'), 'test', null); assert false, 'only its service'; exception when raise_exception then null; end;
  begin perform public.price_booking(biz, glam, jsonb_build_object('offer', ask ->> 'token'), 'test', null); assert false, 'not agreed yet'; exception when raise_exception then null; end;

  r := public.book_time_v2(biz, glam, s, 'Bisi', '+2348031960001', jsonb_build_object('offer', yes ->> 'token'), null, null, null, false, 'v1', 'test', null);
  assert r ->> 'kind' = 'booked', 'booked: ' || r::text;
  select * into bk from public.bookings where view_token = r ->> 'token';
  assert bk.price_kobo = 2200000 and bk.price_offer_id is not null and not bk.choice ? 'offer', 'at her price, without the token';
  begin perform public.book_time_v2(biz, glam, s + interval '3 hours', 'Bisi', '+2348031960001', jsonb_build_object('offer', yes ->> 'token'), null, null, null, false, 'v1', 'test', null); assert false, 'once'; exception when raise_exception then null; end;
  assert public.price_offer(yes ->> 'token') ->> 'booking' = bk.view_token and not (public.price_offer(yes ->> 'token') ->> 'open')::boolean, 'its link opens the booking';
  update public.bookings set status = 'cancelled' where id = bk.id;
  assert (public.price_offer(yes ->> 'token') ->> 'open')::boolean, 'free again after a cancel';

  assert public.send_price_offer(ask ->> 'token', 'someone else', 'Ada', '+2348031960002', null) ->> 'problem' = 'not_found', 'only her';
  assert public.send_price_offer(ask ->> 'token', 'v2', 'Ada', '0803', null) ->> 'problem' = 'bad_phone', 'a real number';
  assert public.send_price_offer(ask ->> 'token', 'v2', 'Ada', '+2348031960002', (s at time zone 'Africa/Lagos')::date) ? 'ok', 'sent';
  assert public.send_price_offer(ask ->> 'token', 'v2', 'Ada', '+2348031960002', null) ->> 'problem' = 'told', 'once';
  assert public.offer_price(biz, 'Soft glam', '', 2400000, 'v2') ->> 'kind' = 'told', 'and no more tries';
  insert into t select 'ask', id from public.price_offers where token = ask ->> 'token';
  assert not public.price_offer_alert((select v from t where k = 'ask'))::text like '%8031960002%', 'the alert has no number';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c196-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'biz'); ask uuid := (select v from t where k = 'ask'); r jsonb;
begin
  r := public.my_price_offers(biz) -> 'offers';
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'name' = 'Ada' and r -> 0 ->> 'phone' = '+2348031960002', 'only the ones she can answer: ' || r::text;
  assert public.answer_price_offer(ask, 2600000) = 'bad_price', 'never above the price';
  assert public.answer_price_offer(ask, null) = 'declined' and public.answer_price_offer(ask, 2000000) = 'agreed', 'and she can change her mind';
end $$;
reset role;
do $$
declare biz uuid := (select v from t where k = 'biz'); tok text := (select token from public.price_offers where id = (select v from t where k = 'ask')); r jsonb;
  glam uuid := (select id from public.business_services where business_id = biz and name = 'Soft glam');
begin
  r := public.price_offer(tok);
  assert (r ->> 'open')::boolean and (r ->> 'kobo')::int = 2000000 and r ->> 'name' = 'Ada', 'her link opens at the owner''s price';
  update public.price_offers set until = (now() at time zone 'Africa/Lagos')::date - 1 where token = tok;
  assert not (public.price_offer(tok) ->> 'open')::boolean, 'it runs out';
  begin perform public.price_booking(biz, glam, jsonb_build_object('offer', tok), 'test', null); assert false, 'ended'; exception when raise_exception then null; end;
  assert public.offer_price(biz, 'Braids', 'Short', 1500000, 'v8') ->> 'kind' = 'ask', 'without a last price the owner answers';
  update public.businesses set suspended = true where id = biz;
  assert public.offer_price(biz, 'Soft glam', '', 2200000, 'v9') ->> 'kind' = 'not_found', 'not for a switched-off business';
end $$;
rollback;
