-- The reward card's own name (docs/REWARD_CARD.md, "The Print", built 20 Dec 2026). Drops are one
-- reward for everyone now (Mixed rewards are frozen, lib/features.ts), so the card says its name where
-- the tier used to be: the owner's ("Bridal VIP", "Founding client"), else "Welcome". Old drops with
-- Legendary, Rare and Thank-you keep their tier word (card_name null). A next-visit Tikka has none.
-- card_json() (claim page, card page, WhatsApp card message), code_check() (the counter) and
-- card_image() (the share picture) return it; save_drop_draft() saves it from the builder.
-- Everything else in those functions is as before (20261201100000, 20261118160000, 20261024170100,
-- 20261111120000).

alter table public.drops add column card_name text
  check (card_name is null or (char_length(card_name) between 2 and 20
    and lower(card_name) !~ '(legendary|rare|\mwin|winner|luck|jackpot|odds|\mbet\M|stake|lottery|raffle|prize)'));

-- What the builder sends, tidied: spaces squeezed, empty means the default.
create function private.clean_card_name(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'), 20), '');
$$;

-- The name a drop's card shows: only for one-reward drops (every reward a thank-you), else null.
create function private.card_name(p_drop uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.rewards r where r.drop_id = d.id)
               and not exists (select 1 from public.rewards r where r.drop_id = d.id and r.tier <> 'common')
         then coalesce(d.card_name, 'Welcome') end
  from public.drops d where d.id = p_drop;
$$;
revoke all on function private.clean_card_name(text), private.card_name(uuid) from public, anon, authenticated;

create or replace function public.save_drop_draft(p_business uuid, p_drop uuid, p_draft jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.drops := jsonb_populate_record(null::public.drops, p_draft);
  d public.drops%rowtype;
  id_out uuid;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can change drops' using errcode = 'insufficient_privilege';
  end if;
  if p_drop is null then
    insert into public.drops (business_id, slug, title, goal, template_id, total_cards, finish, eligibility, period_days,
      new_reserved_pct, show_in_marketplace, marketplace_cap, starts_at, ends_at, validity_days, valid_weekdays, bounce_back,
      audience_band, counter_check, ignored_warnings, copied_from, builder, card_name)
    values (p_business, r.slug, trim(r.title), coalesce(r.goal, 'new_customers'), r.template_id, r.total_cards,
      coalesce(r.finish, 'foil'), coalesce(r.eligibility, 'once_per_drop'), r.period_days, coalesce(r.new_reserved_pct, 70),
      coalesce(r.show_in_marketplace, true), r.marketplace_cap, r.starts_at, r.ends_at, coalesce(r.validity_days, 14),
      r.valid_weekdays, r.bounce_back, r.audience_band, coalesce(r.counter_check, true), coalesce(r.ignored_warnings, '{}'), r.copied_from, p_draft -> 'builder', private.clean_card_name(r.card_name))
    returning id into id_out;
  else
    select * into d from public.drops where id = p_drop and business_id = p_business for update;
    if not found then
      raise exception 'No such drop' using errcode = 'no_data_found';
    end if;
    if d.status <> 'draft' then
      raise exception 'Only drafts can be changed' using errcode = 'check_violation';
    end if;
    update public.drops set slug = r.slug, title = trim(r.title), goal = coalesce(r.goal, 'new_customers'), template_id = r.template_id,
      total_cards = r.total_cards, finish = coalesce(r.finish, 'foil'), eligibility = coalesce(r.eligibility, 'once_per_drop'),
      period_days = r.period_days, new_reserved_pct = coalesce(r.new_reserved_pct, 70),
      show_in_marketplace = coalesce(r.show_in_marketplace, true), marketplace_cap = r.marketplace_cap,
      starts_at = r.starts_at, ends_at = r.ends_at, validity_days = coalesce(r.validity_days, 14), valid_weekdays = r.valid_weekdays,
      bounce_back = r.bounce_back, audience_band = r.audience_band, counter_check = coalesce(r.counter_check, true),
      ignored_warnings = coalesce(r.ignored_warnings, '{}'),
      builder = p_draft -> 'builder', card_name = private.clean_card_name(r.card_name)
    where id = p_drop;
    delete from public.rewards where drop_id = p_drop;
    id_out := p_drop;
  end if;

  insert into public.rewards (drop_id, tier, kind, value, title, action_text, terms, quantity, min_spend_kobo, requires_purchase, cost_kobo)
  select id_out, x.tier, x.kind, x.value, trim(x.title), x.action_text, x.terms, x.quantity, x.min_spend_kobo,
         coalesce(x.requires_purchase, false), x.cost_kobo
  from jsonb_populate_recordset(null::public.rewards, coalesce(p_draft -> 'rewards', '[]')) x;
  return id_out;
end;
$$;

create or replace function private.card_json(p_claim uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'view_token', c.view_token,
    'kind', c.kind,
    'drop_id', c.drop_id,
    'tier', coalesce(r.tier, 'common'),
    'card_name', case when c.kind = 'drop' then private.card_name(d.id) end,
    'reward', coalesce(r.title, d.bounce_back ->> 'title'),
    'action', r.action_text,
    'terms', r.terms,
    'code', c.code,
    'serial', k.serial,
    'total', d.total_cards,
    'first_name', c.first_name,
    'expires_at', c.expires_at,
    'redeemed_at', c.redeemed_at,
    'planned_visit_date', c.planned_visit_date,
    'planned_visit_part', c.planned_visit_part,
    'valid_weekdays', to_jsonb(d.valid_weekdays),
    'revealed_at', c.revealed_at,
    'drop_slug', d.slug,
    'business_name', b.name,
    'business_slug', b.slug,
    'phone_confirmed', c.phone_confirmed,
    'counter_check', (c.counter_check and c.counter_checked_at is null),
    'next_visit', (
      select jsonb_build_object(
        'view_token', n.view_token,
        'reward', coalesce(d.bounce_back ->> 'title', 'Your next visit'),
        'expires_at', n.expires_at,
        'redeemed_at', n.redeemed_at)
      from public.claims n
      where n.parent_claim_id = c.id and n.kind = 'bounce_back'))
  from public.claims c
  join public.drops d on d.id = c.drop_id
  join public.businesses b on b.id = d.business_id
  left join public.cards k on k.id = c.card_id
  left join public.rewards r on r.id = k.reward_id
  where c.id = p_claim;
$$;
revoke all on function private.card_json(uuid) from public, anon, authenticated;

create or replace function private.code_check(p_business uuid, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := private.clean_code(p_code);
  cl public.claims%rowtype;
  d public.drops%rowtype;
  l public.leads%rowtype;
  rw public.rewards%rowtype;
  came_before boolean;
begin
  select * into cl from public.claims where claims.code = v_code;
  if not found then
    return jsonb_build_object('kind', 'unknown', 'code', v_code);
  end if;
  select * into d from public.drops where id = cl.drop_id;
  if d.business_id <> p_business then
    return jsonb_build_object('kind', 'wrong_business', 'code', v_code);
  end if;
  select * into l from public.leads where id = cl.lead_id;
  if cl.redeemed_at is not null then
    return jsonb_build_object('kind', 'already_used', 'code', v_code, 'at', cl.redeemed_at,
                              'name', private.shown_name(cl.first_name, l.wa_profile_name),
                              'spent_kobo', cl.bill_amount_kobo,
                              'can_set_spent', cl.redeemed_at >= now() - interval '30 days');
  end if;
  if cl.kind = 'drop' then
    select r.* into rw from public.cards k join public.rewards r on r.id = k.reward_id where k.id = cl.card_id;
  end if;
  if cl.expires_at <= now() then
    return jsonb_build_object(
      'kind', 'expired', 'code', v_code, 'at', cl.expires_at,
      'name', private.shown_name(cl.first_name, l.wa_profile_name),
      'reward', case when cl.kind = 'drop' then rw.title else d.bounce_back ->> 'title' end,
      'more_time', private.more_time_until(cl));
  end if;
  -- Quiet-day drops: only on their days (1 = Monday … 7 = Sunday, in WAT). Bounce-backs work any day.
  if cl.kind = 'drop' and coalesce(array_length(d.valid_weekdays, 1), 0) > 0
     and not (extract(isodow from now() at time zone 'Africa/Lagos')::int = any (d.valid_weekdays)) then
    return jsonb_build_object('kind', 'wrong_day', 'code', v_code, 'days', to_jsonb(d.valid_weekdays));
  end if;

  select exists (
    select 1 from public.claims o join public.drops od on od.id = o.drop_id
    where o.lead_id = cl.lead_id and o.id <> cl.id and o.redeemed_at is not null and od.business_id = p_business
  ) into came_before;

  return jsonb_build_object(
    'kind', 'valid',
    'code', v_code,
    'claim_kind', cl.kind,
    'name', private.shown_name(cl.first_name, l.wa_profile_name),
    'reward', case when cl.kind = 'drop' then rw.title else d.bounce_back ->> 'title' end,
    'tier', case when cl.kind = 'drop' then rw.tier else 'common' end,
    'card_name', case when cl.kind = 'drop' then private.card_name(d.id) end,
    'expires_at', cl.expires_at,
    'action', case when cl.kind = 'drop' and rw.kind = 'action' then rw.action_text end,
    'terms', case when cl.kind = 'drop' then rw.terms end,
    'suggested_status', case when came_before or cl.kind = 'bounce_back' then 'returning' else 'new' end,
    'planned_visit_date', cl.planned_visit_date,
    'planned_visit_part', cl.planned_visit_part
  ) || case when cl.counter_check and cl.counter_checked_at is null then
    jsonb_build_object('whatsapp_check', jsonb_build_object(
      'tries_left', greatest(private.counter_tries_per_day() - private.counter_fails_today(cl.id), 0)))
  else '{}'::jsonb end;
end;
$$;

create or replace function public.card_image(p_claim uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'kind', c.kind,
    'tier', coalesce(r.tier, 'common'),
    'card_name', case when c.kind = 'drop' then private.card_name(d.id) end,
    'reward', coalesce(r.title, d.bounce_back ->> 'title'),
    'action', r.action_text,
    'serial', k.serial,
    'total', d.total_cards,
    'first_name', c.first_name,
    'expires_at', c.expires_at,
    'business_name', b.name,
    'code_prefix', b.code_prefix,
    'business_slug', b.slug,
    'area', b.area,
    'city', b.city,
    'brand_color', b.brand_color,
    'on_brand_color', b.on_brand_color,
    'logo_path', b.logo_path,
    'drop_slug', d.slug,
    'drop_open', d.status = 'published' and now() between d.starts_at and d.ends_at
      and exists (select 1 from public.cards x where x.drop_id = d.id and x.status = 'available'))
  from public.claims c
  join public.drops d on d.id = c.drop_id
  join public.businesses b on b.id = d.business_id
  left join public.cards k on k.id = c.card_id
  left join public.rewards r on r.id = k.reward_id
  where c.id = p_claim and not b.suspended;
$$;
