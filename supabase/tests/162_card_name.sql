-- The reward card's name (20261231650000_card_name.sql): a one-reward drop's card says the owner's
-- name, else "Welcome"; a drop with Legendary or Rare keeps its tier word (no name); the builder saves
-- it tidied; tier words and gambling words are refused; the card, the counter and the share image say it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c162-000000000001', 'owner162@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c162-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Card Name', 'cardname162', 'CN', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
-- The builder saves a one-reward drop with its card's name.
insert into t select 'one', public.save_drop_draft((select v from t where k = 'biz'), null, jsonb_build_object(
  'slug', 'one162', 'title', 'Bridal week', 'total_cards', 10, 'eligibility', 'once_per_drop', 'new_reserved_pct', 0,
  'starts_at', now() - interval '1 hour', 'ends_at', now() + interval '7 days', 'validity_days', 14, 'counter_check', false,
  'card_name', '  Bridal    VIP ',
  'rewards', jsonb_build_array(jsonb_build_object('tier', 'common', 'kind', 'free_item', 'title', 'Free lashes', 'quantity', 10))));
reset role;

do $$
begin
  assert (select card_name from public.drops where id = (select v from t where k = 'one')) = 'Bridal VIP', 'tidied';
  assert private.card_name((select v from t where k = 'one')) = 'Bridal VIP', 'the owner''s name';
  update public.drops set card_name = null where id = (select v from t where k = 'one');
  assert private.card_name((select v from t where k = 'one')) = 'Welcome', 'else Welcome';
  update public.drops set card_name = 'Bridal VIP' where id = (select v from t where k = 'one');
end $$;

-- Tier and gambling words are refused.
do $$
declare
  w text;
begin
  foreach w in array array['Legendary', 'RARE club', 'Lucky you', 'Winner', 'x'] loop
    begin
      update public.drops set card_name = w where id = (select v from t where k = 'one');
      raise exception 'allowed %', w;
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- A drop with Rare and Thank-you keeps its tier word: no name.
insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check, card_name)
values ((select v from t where k = 'biz'), 'mixed162', 'Mixed', 10, 'once_per_drop', 0, now() - interval '1 day', now() + interval '5 days', 14, 'draft', false, 'Ignored');
insert into t select 'mixed', id from public.drops where slug = 'mixed162';
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values
  ((select v from t where k = 'mixed'), 'rare', 'amount_off', 500000, '₦5,000 off', 2),
  ((select v from t where k = 'mixed'), 'common', 'free_item', null, 'Free lashes', 8);
do $$
begin
  assert private.card_name((select v from t where k = 'mixed')) is null, 'a mixed drop has no name';
end $$;

-- Claimed: the card, the counter and the share picture say the name.
update public.drops set status = 'published' where id = (select v from t where k = 'one');
select private.build_deck((select v from t where k = 'one'));
do $$
declare
  c public.claims%rowtype;
  biz uuid := (select v from t where k = 'biz');
begin
  if public.claim_on_page(public.create_claim_intent((select v from t where k = 'one'), 'Ada', false, 'v162ada', 'direct') ->> 'token', '+2348162000001') ->> 'kind' <> 'claimed' then
    raise exception 'claim failed';
  end if;
  select * into c from public.claims where phone = '+2348162000001';
  assert private.card_json(c.id) ->> 'card_name' = 'Bridal VIP', 'the card: ' || private.card_json(c.id)::text;
  assert private.code_check(biz, c.code) ->> 'card_name' = 'Bridal VIP', 'the counter';
  assert public.card_image(c.id) ->> 'card_name' = 'Bridal VIP', 'the share picture';
end $$;

rollback;
