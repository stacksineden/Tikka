-- A good card early (docs/PLAN_DEC_2026.md, Step 10, decided 5 Dec 2026; the lawyer confirms first):
-- build_deck() keeps the spread shuffle, then, if the first 3 positions hold no Rare or Legendary
-- and the drop has one, swaps the first one found into a random place among the first 3. Every
-- other card stays where the shuffle put it, so Rares and Legendaries stay spread through the drop.
-- Nothing on the page says which cards are gone. Rule 1 holds: the deck never leaves the database.
-- "Add more Tikkas" (append) is unchanged.

create or replace function private.build_deck(p_drop uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  good public.cards%rowtype;
  v_target int;
  other uuid;
begin
  select coalesce(sum(quantity), 0) into n from public.rewards where drop_id = p_drop;
  if n <> (select total_cards from public.drops where id = p_drop) then
    raise exception 'Rewards add up to %, not the drop''s total', n using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.cards where drop_id = p_drop) then
    raise exception 'This drop already has a deck' using errcode = 'unique_violation';
  end if;
  insert into public.cards (drop_id, reward_id, position, serial)
  select p_drop, reward_id,
         row_number() over (order by target) - 1,
         row_number() over (order by private.crypto_random())
  from (
    select r.id as reward_id, (k + private.crypto_random()) * n::double precision / r.quantity as target
    from public.rewards r, generate_series(0, r.quantity - 1) k
    where r.drop_id = p_drop and r.quantity > 0
  ) s;

  -- A good card early.
  if n > 1 and not exists (
    select 1 from public.cards c join public.rewards r on r.id = c.reward_id
    where c.drop_id = p_drop and c.position < 3 and r.tier in ('rare', 'legendary')
  ) then
    select c.* into good from public.cards c join public.rewards r on r.id = c.reward_id
    where c.drop_id = p_drop and r.tier in ('rare', 'legendary')
    order by c.position limit 1;
    if good.id is not null then
      v_target := floor(private.crypto_random() * least(3, n))::int;
      select id into other from public.cards where drop_id = p_drop and position = v_target;
      -- (drop_id, position) is unique, so park one card at -1 while the two swap.
      update public.cards set position = -1 where id = good.id;
      update public.cards set position = good.position where id = other;
      update public.cards set position = v_target where id = good.id;
    end if;
  end if;
  return n;
end;
$$;
revoke all on function private.build_deck(uuid) from public, anon, authenticated;
