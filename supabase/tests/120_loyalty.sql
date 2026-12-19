-- The loyalty card (20261231210000_loyalty.sql): needs Plus to turn on, rewards are checked and
-- priced on the server, each reward is used once, friends count only when new to the business,
-- the card page never shows a number, other owners and staff can't read or write any of it.
begin;

create temp table t (k text primary key, v text);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c120-000000000001', 'owner120@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c120-000000000002', 'other120@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c120-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Glow Loyal', 'glowloyal120', 'GL', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#8A2F5B', '#FFFFFF');
select public.save_services((select v::uuid from t where k = 'biz'), '[{"name":"Pedicure","price_kobo":800000,"price_kind":"fixed","minutes":60},{"name":"Consult","price_kind":"ask","minutes":30}]');
insert into t select 'svc', id::text from public.business_services where business_id = (select v::uuid from t where k = 'biz') and name = 'Pedicure';
insert into t select 'ask', id::text from public.business_services where business_id = (select v::uuid from t where k = 'biz') and name = 'Consult';

do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
  svc uuid := (select v::uuid from t where k = 'svc');
  r jsonb;
begin
  -- No Plus: it doesn't turn on.
  r := public.save_loyalty_program(biz, 6, null, jsonb_build_object('kind', 'service', 'service_id', svc), null, 0, true);
  assert r ->> 'kind' = 'plus', 'needs plus: ' || r::text;
end $$;

reset role;
update public.businesses set plus_until = now() + interval '30 days' where id = (select v::uuid from t where k = 'biz');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c120-000000000001","role":"authenticated"}', true);

do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
  svc uuid := (select v::uuid from t where k = 'svc');
  r jsonb;
  g jsonb;
begin
  -- Bad ones refused: size, a service that isn't priced, money off too small, percent too big, no full reward.
  assert public.save_loyalty_program(biz, 3, null, jsonb_build_object('kind', 'service', 'service_id', svc), null, 0, true) ->> 'kind' = 'bad_size', 'size';
  assert public.save_loyalty_program(biz, 6, null, jsonb_build_object('kind', 'service', 'service_id', (select v from t where k = 'ask')), null, 0, true) ->> 'kind' = 'bad_reward', 'ask service';
  assert public.save_loyalty_program(biz, 6, null, '{"kind":"amount","kobo":500}', null, 0, true) ->> 'kind' = 'bad_reward', 'tiny amount';
  assert public.save_loyalty_program(biz, 6, null, '{"kind":"percent","percent":150}', null, 0, true) ->> 'kind' = 'bad_reward', 'percent';
  assert public.save_loyalty_program(biz, 6, null, null, null, 0, true) ->> 'kind' = 'bad_reward', 'no full';

  -- Saved: the service's name and price come from the business's list, whatever was sent.
  r := public.save_loyalty_program(biz, 6, '{"kind":"percent","percent":20}',
         jsonb_build_object('kind', 'service', 'service_id', svc, 'name', 'Anything', 'price_kobo', 1),
         '{"kind":"amount","kobo":200000}', 500000, true);
  assert r ->> 'kind' = 'saved', 'saved: ' || r::text;
  g := public.get_loyalty(biz);
  assert g -> 'program' -> 'full' ->> 'name' = 'Pedicure', 'name from list';
  assert (g -> 'program' -> 'full' ->> 'price_kobo')::int = 800000, 'price from list';
  assert (g -> 'program' ->> 'count_from')::timestamptz < (g -> 'program' ->> 'started_at')::timestamptz - interval '11 months', 'counts 12 months back';

  -- Not counting past visits: count_from is the start; the start doesn't move on a second save.
  perform public.save_loyalty_program(biz, 5, null, jsonb_build_object('kind', 'service', 'service_id', svc), null, 0, false);
  assert (public.get_loyalty(biz) -> 'program' ->> 'count_from') = (public.get_loyalty(biz) -> 'program' ->> 'started_at'), 'counts from start';
  assert (public.get_loyalty(biz) -> 'program' ->> 'started_at')::timestamptz = (g -> 'program' ->> 'started_at')::timestamptz, 'start kept';

  -- Cards: saved, each gets a token; bad numbers and states skipped.
  r := public.save_loyalty_cards(biz, '[{"phone":"+2348012000001","state":{"first_name":"Ada","on_card":4}},{"phone":"0801","state":{}},{"phone":"+2348012000002","state":"x"}]');
  assert r ? '+2348012000001' and not r ? '+2348012000002', 'one card: ' || r::text;
  insert into t values ('token', r ->> '+2348012000001');

  -- Rewards: once per card and slot.
  assert public.use_loyalty_reward(biz, '+2348012000001', 'full', 1, null, 'Free pedicure', 800000) ->> 'kind' = 'saved', 'used';
  assert public.use_loyalty_reward(biz, '+2348012000001', 'full', 1, null, 'Free pedicure', 800000) ->> 'kind' = 'used', 'once';
  assert public.use_loyalty_reward(biz, '+2348012000001', 'full', 2, null, 'Free pedicure', 800000) ->> 'kind' = 'saved', 'next card';
  assert public.use_loyalty_reward(biz, '+2348012000001', 'friend', null, gen_random_uuid(), '₦2,000 off', 200000) ->> 'kind' = 'bad', 'no such friend';
  assert public.use_loyalty_reward(biz, 'nope', 'half', 1, null, 'x', 1) ->> 'kind' = 'bad', 'bad input';

  -- Pause and back on.
  assert public.set_loyalty_on(biz, false), 'paused';
  assert not (public.get_loyalty(biz) -> 'program' ->> 'on')::boolean, 'is off';
  assert public.set_loyalty_on(biz, true), 'back on';
end $$;

-- A friend books (the server records the link after /api/book-v2). Bookings made by the owner here.
do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
  svc uuid := (select v::uuid from t where k = 'svc');
begin
  perform public.save_booking_settings(biz, true, 5, 0, 60, '{}');
  insert into t values ('friend_bk', public.add_booking(biz, svc, date_trunc('hour', now()) + interval '1 day', 'Funke', '+2348012000009', true) ->> 'id');
  insert into t values ('self_bk', public.add_booking(biz, svc, date_trunc('hour', now()) + interval '2 days', 'Ada', '+2348012000001', true) ->> 'id');
  insert into t values ('again_bk', public.add_booking(biz, svc, date_trunc('hour', now()) + interval '3 days', 'Ada', '+2348012000001', true) ->> 'id');
  assert (select count(*) from t where k like '%_bk' and v is not null) = 3, 'bookings made';
end $$;

-- Only a customer who came in can send a friend (Bring a friend, 20261231370000): Ada paid for a visit last month.
reset role;
insert into public.sales (business_id, at, name, item, total_kobo, phone)
values ((select v::uuid from t where k = 'biz'), now() - interval '30 days', 'Ada', 'Pedicure', 800000, '+2348012000001'),
       ((select v::uuid from t where k = 'biz'), now() - interval '40 days', 'Bola', 'Pedicure', 800000, '+2348012000005');

set local role service_role;
do $$
declare
  tok text := (select v from t where k = 'token');
  r jsonb;
begin
  assert public.record_loyalty_referral(tok, (select v::uuid from t where k = 'self_bk')) ->> 'kind' = 'self', 'not themself';
  r := public.record_loyalty_referral(tok, (select v::uuid from t where k = 'friend_bk'));
  assert r ->> 'kind' = 'saved', 'friend saved: ' || r::text;
  assert public.record_loyalty_referral(tok, (select v::uuid from t where k = 'friend_bk')) ->> 'kind' = 'already', 'once';
  assert public.record_loyalty_referral('nope-nope', (select v::uuid from t where k = 'friend_bk')) ->> 'kind' = 'no_card', 'bad token';

  -- The card page: the business and the state, never a number.
  r := public.loyalty_card_page(tok);
  assert r -> 'business' ->> 'name' = 'Glow Loyal', 'page: ' || coalesce(r::text, 'null');
  assert r -> 'state' ->> 'first_name' = 'Ada', 'state';
  assert position('+234' in r::text) = 0, 'no number on the page';
  assert public.loyalty_card_page('nope-nope') is null, 'no page';
end $$;

-- A known customer isn't new: Ada (booked before) books again through someone else's link.
reset role;
insert into public.loyalty_cards (business_id, phone, state) values ((select v::uuid from t where k = 'biz'), '+2348012000005', '{}');
insert into t select 'tok5', token from public.loyalty_cards where phone = '+2348012000005';
set local role service_role;
do $$
begin
  assert public.record_loyalty_referral((select v from t where k = 'tok5'), (select v::uuid from t where k = 'again_bk')) ->> 'kind' = 'not_new', 'known customer';
end $$;

-- The friend's thank-you can be used once, by the one who brought them.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c120-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
  ref uuid := (select (r ->> 'id')::uuid from jsonb_array_elements(public.get_loyalty(biz) -> 'referrals') r limit 1);
begin
  assert public.use_loyalty_reward(biz, '+2348012000005', 'friend', null, ref, '₦2,000 off', 200000) ->> 'kind' = 'bad', 'not theirs';
  assert public.use_loyalty_reward(biz, '+2348012000001', 'friend', null, ref, '₦2,000 off', 200000) ->> 'kind' = 'saved', 'thank-you used';
  assert public.use_loyalty_reward(biz, '+2348012000001', 'friend', null, ref, '₦2,000 off', 200000) ->> 'kind' = 'used', 'once';
end $$;

-- Another owner can't read or write it; anon can't call anything; the tables are closed.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c120-000000000002","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v::uuid from t where k = 'biz');
begin
  begin
    perform public.get_loyalty(biz);
    assert false, 'other owner read it';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_loyalty_cards(biz, '[]');
    assert false, 'other owner wrote it';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.loyalty_cards;
    assert false, 'table open';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.loyalty_card_page('x');
    assert false, 'card page open to people';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
