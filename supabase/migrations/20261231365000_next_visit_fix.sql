-- Fix (14 Dec 2026): a customer without a next-visit reward made next_visit_prompt() (the counter's
-- "Book their next visit"), book_next_visit() and come_back() (the card, pass and receipt) fail with
-- "record rw is not assigned yet": assigning a function's empty result to a record leaves it
-- unassigned. SELECT INTO sets it to nulls. Nothing else changes from 20261231350000_next_visit.sql;
-- grants carry over.

create or replace function public.next_visit_prompt(p_business uuid, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  who record;
  rw record;
  nxt public.bookings%rowtype;
begin
  if not private.is_member(p_business) then
    raise exception 'Only the business''s team books next visits' using errcode = 'insufficient_privilege';
  end if;
  who := private.next_visit_who(p_business, p_code);
  if who.phone is null then
    return jsonb_build_object('kind', 'none');
  end if;
  select * into rw from private.next_visit_reward(p_business, who.phone);
  -- A visit already booked (later than an hour from now: today's own booking isn't the next one).
  select * into nxt from public.bookings
  where business_id = p_business and phone = who.phone and status = 'booked' and starts_at > now() + interval '1 hour'
  order by starts_at limit 1;
  return jsonb_build_object(
    'kind', 'prompt',
    'name', who.first_name,
    'bookings_on', coalesce((select enabled from public.booking_settings where business_id = p_business), false),
    'reward', case when rw.claim_id is null then null else jsonb_build_object('title', rw.title, 'expires_at', rw.expires_at) end,
    'next', case when nxt.id is null then null else jsonb_build_object('starts_at', nxt.starts_at, 'service', nxt.service_name) end);
end;
$$;

create or replace function public.book_next_visit(
  p_business uuid, p_code text, p_service uuid, p_start timestamptz, p_choice jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who record;
  rw record;
  svc public.business_services%rowtype;
  problem text;
  bk public.bookings%rowtype;
  price jsonb;
  v_choice boolean := false;
  v_claim uuid;
  v_lead uuid;
begin
  if not private.is_member(p_business) then
    raise exception 'Only the business''s team books next visits' using errcode = 'insufficient_privilege';
  end if;
  who := private.next_visit_who(p_business, p_code);
  if who.phone is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if p_start <= now() + interval '1 hour' then
    return jsonb_build_object('kind', 'too_soon');
  end if;
  perform 1 from public.booking_settings where business_id = p_business for update;
  svc := private.booking_service(p_business, p_service);
  if svc.id is null then
    return jsonb_build_object('kind', 'bad_service');
  end if;
  if svc.price_kind = 'ask' then
    return jsonb_build_object('kind', 'needs_price');
  end if;
  v_choice := svc.options is not null or svc.unit is not null;
  if v_choice then
    price := private.price_choice(svc, case when jsonb_typeof(p_choice) = 'object' then p_choice - 'extras' - 'home' else '{}'::jsonb end, 0, false);
    svc.minutes := (price ->> 'minutes')::int;
    svc.price_kobo := (price ->> 'total_kobo')::int;
  end if;
  problem := private.booking_problem(p_business, p_start, svc.minutes, null, false);
  if problem is not null then
    return jsonb_build_object('kind', problem);
  end if;
  -- Their next-visit Tikka goes on this booking, unless another booking already carries it.
  select * into rw from private.next_visit_reward(p_business, who.phone);
  if rw.claim_id is not null and not rw.booked then
    v_claim := rw.claim_id;
  end if;
  v_lead := private.booking_lead(p_business, who.phone, who.first_name);
  bk := private.insert_booking(p_business, svc, p_start, who.first_name, who.phone, v_lead, v_claim, 'owner', false, null);
  if v_choice then
    update public.bookings
    set detail = nullif(left(price ->> 'detail', 200), ''), choice = jsonb_strip_nulls(price - 'total_kobo' - 'minutes' - 'detail'), price_kind = 'fixed'
    where id = bk.id;
  end if;
  return jsonb_build_object('kind', 'booked', 'starts_at', bk.starts_at, 'service', bk.service_name, 'name', bk.first_name,
    'reward', case when v_claim is null then null else rw.title end);
end;
$$;

create or replace function public.come_back(p_kind text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_business uuid;
  v_phone text;
  v_skip uuid;
  biz public.businesses%rowtype;
  rw record;
  rw_token text;
  nxt public.bookings%rowtype;
  card public.loyalty_cards%rowtype;
  prog public.loyalty_programs%rowtype;
begin
  if p_token is null or char_length(p_token) not between 8 and 60 then
    return null;
  end if;
  if p_kind = 'claim' then
    select d.business_id, c.phone into v_business, v_phone
    from public.claims c join public.drops d on d.id = c.drop_id where c.view_token = p_token;
  elsif p_kind = 'booking' then
    select b.business_id, b.phone, b.id into v_business, v_phone, v_skip
    from public.bookings b where b.view_token = p_token and b.status <> 'held';
  elsif p_kind = 'receipt' then
    select s.business_id, s.phone, s.booking_id into v_business, v_phone, v_skip
    from public.sales s where s.receipt_token = p_token;
  end if;
  if v_business is null or v_phone is null then
    return null;
  end if;
  select * into biz from public.businesses where id = v_business and not suspended;
  if biz.id is null then
    return null;
  end if;

  select * into rw from private.next_visit_reward(v_business, v_phone);
  if rw.claim_id is not null then
    select view_token into rw_token from public.claims where id = rw.claim_id;
  end if;
  select * into nxt from public.bookings
  where business_id = v_business and phone = v_phone and status = 'booked' and starts_at > now()
    and id is distinct from v_skip
  order by starts_at limit 1;
  select * into prog from public.loyalty_programs where business_id = v_business;
  if prog.business_id is not null and prog.is_on and coalesce(biz.plus_until > now(), false) then
    select * into card from public.loyalty_cards where business_id = v_business and phone = v_phone;
  else
    prog := null;
  end if;

  return jsonb_build_object(
    'business', jsonb_build_object('name', biz.name, 'slug', biz.slug),
    'bookings_on', coalesce((select enabled from public.booking_settings where business_id = v_business), false),
    'next', case when nxt.id is null then null else jsonb_build_object('starts_at', nxt.starts_at, 'service', nxt.service_name, 'token', nxt.view_token) end,
    'reward', case when rw.claim_id is null then null else jsonb_build_object('title', rw.title, 'expires_at', rw.expires_at, 'token', rw_token, 'booked', rw.booked) end,
    'loyalty', case when prog.business_id is null then null else jsonb_build_object(
      'size', prog.size, 'half', prog.half, 'full', prog.full_reward,
      'token', card.token, 'on_card', card.state -> 'on_card', 'half_used', card.state -> 'half_used', 'ready', card.state -> 'ready') end);
end;
$$;
