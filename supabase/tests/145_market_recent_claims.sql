-- 145: market_recent_claims() (20261231480000_market_recent_claims.sql): the ticker's real claims,
-- newest first, with the tier, business and place only; never the claimer; only drops the
-- marketplace shows; never demo or suspended businesses; the limit holds.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c145-000000000001', 'owner145@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c145-000000000001","role":"authenticated"}', true);
select public.create_business('Ticker Test', 'tickertest145', 'TQ', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

insert into public.drops (id, business_id, slug, title, total_cards, new_reserved_pct, starts_at, ends_at, status, show_in_marketplace)
select x.id::uuid, b.id, x.slug, x.title, 10, 0, now() - interval '1 hour', now() + interval '5 days', 'published', x.shown
from public.businesses b, (values
  ('00000000-0000-4000-c145-0000000000d1', 't-live', 'Live one', true),
  ('00000000-0000-4000-c145-0000000000d2', 't-hide', 'Hidden one', false)
) x(id, slug, title, shown) where b.slug = 'tickertest145';
insert into public.rewards (drop_id, tier, kind, value, title, quantity)
select d, 'common', 'percent_off', 10, '10% off', 10
from unnest(array['00000000-0000-4000-c145-0000000000d1', '00000000-0000-4000-c145-0000000000d2']::uuid[]) d;
select private.build_deck(id) from public.drops where slug in ('t-live', 't-hide');

do $$
declare
  tok text;
  m jsonb;
  first jsonb;
begin
  tok := public.create_claim_intent('00000000-0000-4000-c145-0000000000d1', 'Ada', false, 'v1', 'market') ->> 'token';
  perform public.claim_card(tok, '+2348190145001');
  tok := public.create_claim_intent('00000000-0000-4000-c145-0000000000d1', 'Bisi', false, 'v2', 'market') ->> 'token';
  perform public.claim_card(tok, '+2348190145002');
  tok := public.create_claim_intent('00000000-0000-4000-c145-0000000000d2', 'Chidi', false, 'v3', 'market') ->> 'token';
  perform public.claim_card(tok, '+2348190145003');
  -- Ada claimed an hour ago, so Bisi's comes first.
  update public.claims set claimed_at = now() - interval '1 hour' where phone = '+2348190145001';

  set local role anon;
  perform set_config('request.jwt.claims', '', true);
  m := (select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(public.market_recent_claims()) x where x ->> 'business_slug' = 'tickertest145');
  reset role;

  assert jsonb_array_length(m) = 2, 'only the drop shown on the marketplace: ' || m::text;
  first := m -> 0;
  assert first ->> 'tier' = 'thank_you' and first ->> 'drop_slug' = 't-live' and first ->> 'city' = 'Ibadan' and first ->> 'area' = 'Bodija', 'fields: ' || first::text;
  assert (first ->> 'claimed_at')::timestamptz > (m -> 1 ->> 'claimed_at')::timestamptz, 'newest first';
  assert m::text not like '%+234%' and m::text not like '%Ada%' and m::text not like '%Bisi%', 'no claimers';
  assert not exists (select 1 from public.claims c where c.id::text = first ->> 'id'), 'the claim id never comes back';
  assert jsonb_array_length(public.market_recent_claims(1)) = 1, 'the limit holds';
end $$;

-- Older than a day, a demo or a suspended business: gone.
update public.claims set claimed_at = now() - interval '25 hours' where phone = '+2348190145002';
do $$ begin
  assert (select count(*) from jsonb_array_elements(public.market_recent_claims()) x where x ->> 'business_slug' = 'tickertest145') = 1, 'the last 24 hours only';
end $$;
update public.businesses set is_demo = true where slug = 'tickertest145';
do $$ begin assert not exists (select 1 from jsonb_array_elements(public.market_recent_claims()) x where x ->> 'business_slug' = 'tickertest145'), 'no demo'; end $$;
update public.businesses set is_demo = false, suspended = true where slug = 'tickertest145';
do $$ begin assert not exists (select 1 from jsonb_array_elements(public.market_recent_claims()) x where x ->> 'business_slug' = 'tickertest145'), 'no suspended'; end $$;

rollback;
