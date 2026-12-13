-- The second visit, phase 1 (13 Dec 2026; reports/Filling chairs where Tikka fits.md). Getting a
-- first-timer back is the biggest lever a service business has, and booking the next visit before
-- they leave is the best-proven way to do it. Three things:
--
--   * next_visit_prompt(): after staff confirm a Tikka (or a booking's code) at the counter, the
--     screen says "Book Ada's next visit" with the next-visit reward waiting for her and any visit
--     she already has booked. Team members (owners and staff). Never the number (rule 4).
--   * book_next_visit(): staff or the owner book that next visit from the counter. The name and
--     number come from the Tikka or the booking behind the code, never from the browser, so staff
--     book without ever seeing the number. A next-visit Tikka still to use goes on the booking, so
--     it's one visit and the reward shows when they come. source 'owner', like every booking the
--     business adds; the usual checks (opening hours, how far ahead, places left), never forced.
--   * private.ledger_json(): a paid payment link keeps the Tikka it was made for (claim_id), so the
--     client book counts the Tikka and its payment as one paid visit, whatever day the link was paid
--     (a used Tikka paid by link showed ₦0 and earned no loyalty stamp).

-- Who the code belongs to, at this business: a Tikka's code, else a booking's BK- code. A used
-- next-visit Tikka can still find the next one (the customer is the same).
create function private.next_visit_who(p_business uuid, p_code text, out phone text, out first_name text) returns record
language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  select c.phone, c.first_name into phone, first_name
  from public.claims c join public.drops d on d.id = c.drop_id
  where c.code = private.clean_code(p_code) and d.business_id = p_business;
  if phone is null and v_code ~ '^BK[A-Z0-9]{6}$' then
    select b.phone, b.first_name into phone, first_name
    from public.bookings b
    where b.code = 'BK-' || substr(v_code, 3) and b.business_id = p_business and b.status <> 'held';
  end if;
end;
$$;
revoke all on function private.next_visit_who(uuid, text) from public, anon, authenticated;

-- The next-visit Tikka this number still has to use here (not used, not run out), the one that runs
-- out first, and whether a live booking already carries it.
create function private.next_visit_reward(p_business uuid, p_phone text, out claim_id uuid, out title text, out expires_at timestamptz, out booked boolean) returns record
language sql stable security definer set search_path = '' as $$
  select c.id, d.bounce_back ->> 'title', c.expires_at,
         exists (select 1 from public.bookings k where k.claim_id = c.id and k.status in ('booked', 'held', 'arrived'))
  from public.claims c join public.drops d on d.id = c.drop_id
  where d.business_id = p_business and c.phone = p_phone and c.kind = 'bounce_back'
    and c.redeemed_at is null and c.expires_at > now()
  order by c.expires_at
  limit 1;
$$;
revoke all on function private.next_visit_reward(uuid, text) from public, anon, authenticated;

create function public.next_visit_prompt(p_business uuid, p_code text) returns jsonb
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
  rw := private.next_visit_reward(p_business, who.phone);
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
revoke all on function public.next_visit_prompt(uuid, text) from public, anon;
grant execute on function public.next_visit_prompt(uuid, text) to authenticated;

create function public.book_next_visit(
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
  rw := private.next_visit_reward(p_business, who.phone);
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
revoke all on function public.book_next_visit(uuid, text, uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.book_next_visit(uuid, text, uuid, timestamptz, jsonb) to authenticated;

-- A paid payment link keeps the Tikka it was made for. Everything else as in
-- 20261224100000_numbers_and_deposits.sql.
create or replace function private.ledger_json(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  since timestamptz := now() - interval '400 days';
begin
  return jsonb_build_object(
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'at', s.at, 'name', s.name, 'item', s.item, 'total_kobo', s.total_kobo, 'booking_id', s.booking_id,
          'phone', s.phone, 'receipt_token', s.receipt_token, 'added_label', s.added_label, 'added_kobo', s.added_kobo,
          'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                                from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb))
        order by s.at)
      from public.sales s
      where s.business_id = p_business and s.at >= since
        and not exists (select 1 from public.pay_links l join public.bookings k on k.deposit_pay_link = l.id where l.sale_id = s.id)), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'kind', e.kind, 'kobo', e.kobo) order by e.at)
      from public.expenses e where e.business_id = p_business and e.at >= since), '[]'::jsonb),
    'regular', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at is null), '[]'::jsonb),
    'pay_links', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'paid_at', l.paid_at, 'kobo', l.paid_kobo, 'note', l.note, 'claim_id', l.claim_id,
          'name', coalesce(l.customer_name, d.first_name), 'phone', coalesce(l.phone, d.phone)) order by l.paid_at)
      from public.pay_links l left join public.leads d on d.id = l.lead_id
      where l.business_id = p_business and l.status = 'paid' and l.sale_id is null and l.paid_at >= since and l.paystack_mode = 'live'
        and not exists (select 1 from public.bookings k where k.deposit_pay_link = l.id)), '[]'::jsonb));
end;
$$;

-- The reason to come back, on the customer's own pages (their used Tikka, their booking pass, their
-- receipt): a visit already booked, the next-visit reward waiting, and the loyalty card. Found by the
-- page's own token (a claim's view token, a booking's pass, a sale's receipt), so it only ever
-- answers about the person holding that link. Server only. Never the number.
create function public.come_back(p_kind text, p_token text) returns jsonb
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

  rw := private.next_visit_reward(v_business, v_phone);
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
revoke all on function public.come_back(text, text) from public, anon, authenticated;
grant execute on function public.come_back(text, text) to service_role;
