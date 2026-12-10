-- A loyalty reward in the owner's own words (10 Dec 2026): besides a free service from their list,
-- money off or % off, the owner can write the reward ("Free photoshoot", "Free meal", 3 to 40
-- characters). It's given at the visit; nothing comes off the bill, so it's recorded at ₦0.

create or replace function private.clean_loyalty_reward(p_business uuid, p_reward jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k text := p_reward ->> 'kind';
  svc record;
  n numeric;
  t text;
begin
  if p_reward is null or jsonb_typeof(p_reward) = 'null' then
    return null;
  end if;
  if k = 'service' then
    select id, name, price_kobo into svc from public.business_services
    where id = (p_reward ->> 'service_id')::uuid and business_id = p_business and price_kobo is not null and price_kind <> 'ask';
    if svc.id is null then
      raise exception 'Pick one of your priced services' using errcode = 'check_violation';
    end if;
    return jsonb_build_object('kind', 'service', 'service_id', svc.id, 'name', svc.name, 'price_kobo', svc.price_kobo);
  elsif k = 'amount' then
    n := (p_reward ->> 'kobo')::numeric;
    if n is null or n < 10000 or n > 100000000 or n <> trunc(n) then
      raise exception 'Money off is ₦100 to ₦1,000,000' using errcode = 'check_violation';
    end if;
    return jsonb_build_object('kind', 'amount', 'kobo', n::int);
  elsif k = 'percent' then
    n := (p_reward ->> 'percent')::numeric;
    if n is null or n < 5 or n > 100 or n <> trunc(n) then
      raise exception 'Percent off is 5 to 100' using errcode = 'check_violation';
    end if;
    return jsonb_build_object('kind', 'percent', 'percent', n::int);
  elsif k = 'own' then
    -- In the owner's own words: "Free photoshoot", "Free meal". Nothing comes off the bill.
    t := left(regexp_replace(trim(coalesce(p_reward ->> 'text', '')), '\s+', ' ', 'g'), 40);
    if char_length(t) < 3 then
      raise exception 'Say what the reward is, like Free photoshoot' using errcode = 'check_violation';
    end if;
    return jsonb_build_object('kind', 'own', 'text', t);
  end if;
  raise exception 'Unknown reward' using errcode = 'check_violation';
end;
$$;
