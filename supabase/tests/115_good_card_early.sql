-- A good card early (20261231150000): whenever a drop has a Rare or Legendary, one of the first 3
-- positions holds one; totals stay exact; a drop without any is unchanged.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c115-000000000001', 'owner115@test.tikka', 'authenticated', 'authenticated');

do $$
declare
  biz uuid;
  d uuid;
  i int;
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c115-000000000001","role":"authenticated"}', true);
  biz := public.create_business('Early Studio', 'earlystudio115', 'ES', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
  -- 30 decks of 200 cards with 1 Legendary and 2 Rares: the first 3 always hold one.
  for i in 1..30 loop
    insert into public.drops (business_id, slug, title, status, starts_at, ends_at, total_cards)
    values (biz, 'early-' || i, 'Early ' || i, 'draft', now(), now() + interval '7 days', 200) returning id into d;
    insert into public.rewards (drop_id, tier, kind, value, title, quantity) values
      (d, 'legendary', 'free_item', null, 'Free session', 1), (d, 'rare', 'percent_off', 50, 'Half off', 2), (d, 'common', 'percent_off', 10, '10% off', 197);
    perform private.build_deck(d);
    assert (select count(*) from public.cards c join public.rewards r on r.id = c.reward_id
            where c.drop_id = d and c.position < 3 and r.tier in ('rare', 'legendary')) >= 1, 'a good card in the first 3 (deck ' || i || ')';
    assert (select count(*) from public.cards where drop_id = d) = 200, 'all 200 cards';
    assert (select count(distinct position) from public.cards where drop_id = d and position between 0 and 199) = 200, 'positions 0..199, once each';
    assert (select count(*) from public.cards c join public.rewards r on r.id = c.reward_id where c.drop_id = d and r.tier = 'legendary') = 1, 'still one Legendary';
  end loop;

  -- Only thank-you cards: nothing to move.
  insert into public.drops (business_id, slug, title, status, starts_at, ends_at, total_cards)
  values (biz, 'plain', 'Plain', 'draft', now(), now() + interval '7 days', 10) returning id into d;
  insert into public.rewards (drop_id, tier, kind, value, title, quantity) values (d, 'common', 'percent_off', 10, '10% off', 10);
  assert private.build_deck(d) = 10, 'plain deck built';
end $$;

rollback;
