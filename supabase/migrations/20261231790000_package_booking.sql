-- Booking online with a prepaid package (docs/PACKAGES.md, part 2, 23 Dec 2026): someone who already
-- paid for their visits isn't asked for a deposit again.
--
-- * private.package_cover(): what a visit on that day covers, for this number and service, while they
--   have a visit that isn't already spoken for by another booking. Null: nothing covers it.
-- * book_time_v2() and price_booking() (now with the time) charge no deposit when it's covered.
--   Nothing is used up until they come in (use_package_visit()).
-- * package_booker() (server only): who a package link belongs to, so its Book a visit needs no typing.
--   The number stays on the server.
-- * booking_package() (server only): what the booking's pass says, "Paid with your package".

-- Visits left on packages still good on that day.
create function private.package_left(p_business uuid, p_phone text, p_service text, p_day date) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(0, c.visits - (select count(*) from public.package_uses u where u.package_id = c.id))), 0)::int
  from public.customer_packages c
  where c.business_id = p_business and c.phone = p_phone and lower(c.service_name) = lower(p_service)
    and c.started_at is not null and c.last_day >= p_day;
$$;

-- Their bookings for that service still waiting for a visit (before one time and booking, when given).
create function private.package_ahead(p_business uuid, p_phone text, p_service text, p_before timestamptz, p_not uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.bookings k
  where k.business_id = p_business and k.phone = p_phone and lower(k.service_name) = lower(p_service)
    and k.status in ('booked', 'arrived') and k.claim_id is null and k.quote_id is null
    and k.starts_at > now() - interval '12 hours'
    and k.id is distinct from p_not
    and (p_before is null or k.starts_at < p_before or (k.starts_at = p_before and k.id < p_not))
    and not exists (select 1 from public.sales s where s.booking_id = k.id)
    and not exists (select 1 from public.package_uses u where u.booking_id = k.id);
$$;

-- One visit's worth on the package that would be used: the one that ends first, as Today picks it.
create function private.package_worth(p_business uuid, p_phone text, p_service text, p_day date) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(c.each_kobo, coalesce(private.package_each(c.business_id, c.service_name, c.option_label), 0))
  from public.customer_packages c
  where c.business_id = p_business and c.phone = p_phone and lower(c.service_name) = lower(p_service)
    and c.started_at is not null and c.last_day >= p_day
    and c.visits > (select count(*) from public.package_uses u where u.package_id = c.id)
  order by c.last_day, c.created_at limit 1;
$$;

create function private.package_cover(p_business uuid, p_phone text, p_service text, p_start timestamptz) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when p_phone is null then null
    when private.package_left(p_business, p_phone, p_service, (p_start at time zone 'Africa/Lagos')::date)
         > private.package_ahead(p_business, p_phone, p_service, null, null)
      then private.package_worth(p_business, p_phone, p_service, (p_start at time zone 'Africa/Lagos')::date)
  end;
$$;

revoke all on function private.package_left(uuid, text, text, date), private.package_ahead(uuid, text, text, timestamptz, uuid),
  private.package_worth(uuid, text, text, date), private.package_cover(uuid, text, text, timestamptz) from public, anon, authenticated;

-- Who a package link belongs to and how many visits can still be booked. Server only: the number never leaves it.
create function public.package_booker(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('business_id', c.business_id, 'name', c.name, 'phone', c.phone, 'service', c.service_name, 'option', c.option_label,
    'last_day', c.last_day, 'visits', c.visits,
    'worth_kobo', greatest(c.each_kobo, coalesce(private.package_each(c.business_id, c.service_name, c.option_label), 0)),
    'free', case when c.last_day < (now() at time zone 'Africa/Lagos')::date then 0 else greatest(0, least(
      c.visits - (select count(*) from public.package_uses u where u.package_id = c.id),
      private.package_left(c.business_id, c.phone, c.service_name, (now() at time zone 'Africa/Lagos')::date)
        - private.package_ahead(c.business_id, c.phone, c.service_name, null, null))) end,
    'booked', coalesce((select jsonb_agg(jsonb_build_object('token', k.view_token, 'starts_at', k.starts_at) order by k.starts_at)
                        from public.bookings k
                        where k.business_id = c.business_id and k.phone = c.phone and lower(k.service_name) = lower(c.service_name)
                          and k.status = 'booked' and k.starts_at > now() and k.claim_id is null and k.quote_id is null), '[]'::jsonb))
  from public.customer_packages c join public.businesses b on b.id = c.business_id
  where c.token = p_token and c.started_at is not null and not b.suspended;
$$;

-- The pass: {used} once a visit was counted, or {left_kobo} (only the extras) while a visit covers it.
create function public.booking_package(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_day date;
begin
  select * into b from public.bookings where view_token = p_token;
  if b.id is null or b.phone is null then
    return null;
  end if;
  if exists (select 1 from public.package_uses where booking_id = b.id and not missed) then
    return jsonb_build_object('used', true, 'left_kobo', coalesce((
      select greatest(0, s.total_kobo - coalesce((select sum(x.kobo) from public.sale_payments x where x.sale_id = s.id), 0))
      from public.sales s where s.booking_id = b.id limit 1), 0));
  end if;
  if b.status not in ('booked', 'arrived') or b.claim_id is not null or b.quote_id is not null
     or exists (select 1 from public.sales where booking_id = b.id) then
    return null;
  end if;
  v_day := (b.starts_at at time zone 'Africa/Lagos')::date;
  if private.package_left(b.business_id, b.phone, b.service_name, v_day)
     <= private.package_ahead(b.business_id, b.phone, b.service_name, b.starts_at, b.id) then
    return null;
  end if;
  return jsonb_build_object('used', false, 'left_kobo', greatest(0, coalesce(b.price_kobo, 0)
    - private.package_worth(b.business_id, b.phone, b.service_name, v_day)
    - case when b.deposit_counts is false then 0 else coalesce(b.deposit_paid_kobo, 0) end));
end;
$$;

revoke all on function public.package_booker(text), public.booking_package(text) from public, anon, authenticated;
grant execute on function public.package_booker(text), public.booking_package(text) to service_role;

-- ------------------------------------------------------------ no deposit when a visit covers it
-- The rest of both is unchanged (20261231380000_direct_transfers.sql).

drop function public.price_booking(uuid, uuid, jsonb, text, text);
CREATE OR REPLACE FUNCTION public.price_booking(p_business uuid, p_service uuid, p_choice jsonb, p_mode text, p_phone text, p_start timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  biz public.businesses%rowtype;
  svc public.business_services%rowtype;
  v_home boolean;
  price jsonb;
  plain int;
  dep int;
  v_cover int;
begin
  select * into biz from public.businesses where id = p_business and not suspended;
  select * into svc from public.business_services where id = p_service and business_id = p_business;
  if biz.id is null or svc.id is null then
    return null;
  end if;
  v_home := biz.work_place = 'home' or (biz.work_place = 'both' and coalesce((p_choice ->> 'home')::boolean, false));
  price := private.price_choice(svc, coalesce(p_choice, '{}'::jsonb), case when v_home then biz.travel_fee_kobo else 0 end, v_home);
  plain := private.deposit_on(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''));
  dep := private.deposit_on_for(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''), p_phone);
  v_cover := private.package_cover(p_business, p_phone, svc.name, coalesce(p_start, now()));
  if v_cover is not null then
    plain := 0;
    dep := 0;
  end if;
  return jsonb_build_object(
    'total_kobo', price -> 'total_kobo', 'minutes', price -> 'minutes', 'detail', price -> 'detail', 'home', v_home,
    'qty', price -> 'qty', 'unit_kobo', price -> 'unit_kobo',
    'deposit_kobo', dep,
    -- Covered by their prepaid package: what's left on the day is anything above this.
    'package_kobo', v_cover,
    'full', dep > plain,
    'deposit_counts', svc.event_day or dep > plain or coalesce((select deposit_counts from public.booking_settings where business_id = p_business), true),
    'gap_minutes', case when svc.event_day then 0 else coalesce(private.gap_after(p_business, svc, v_home), 0) end,
    'pay_by', private.pay_route(p_business, coalesce(p_mode, '')),
    'card_too', private.card_too(p_business, coalesce(p_mode, '')));
end;
$function$
;
revoke all on function public.price_booking(uuid, uuid, jsonb, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.price_booking(uuid, uuid, jsonb, text, text, timestamptz) to service_role;

CREATE OR REPLACE FUNCTION public.book_time_v2(p_business uuid, p_service uuid, p_start timestamp with time zone, p_first_name text, p_phone text, p_choice jsonb, p_address text, p_area text, p_answers text, p_future boolean, p_visitor text, p_mode text, p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  biz public.businesses%rowtype;
  svc public.business_services%rowtype;
  v_name text := left(trim(coalesce(p_first_name, '')), 30);
  v_home boolean;
  v_area text;
  v_answers text := nullif(left(trim(coalesce(p_answers, '')), 300), '');
  price jsonb;
  v_minutes int;
  v_gap int;
  v_end timestamptz;
  v_from timestamptz;
  v_to timestamptz;
  problem text;
  dep int;
  plain int;
  v_full boolean := false;
  v_route text;
  v_card boolean := false;
  bk public.bookings%rowtype;
  o public.business_payouts%rowtype;
  v_code text;
  v_detail text;
begin
  if v_name = '' then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  select * into biz from public.businesses where id = p_business;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if biz.suspended then
    return jsonb_build_object('kind', 'off');
  end if;
  -- One booking at a time per business, so the last place can't go twice.
  perform 1 from public.booking_settings where business_id = p_business for update;
  select * into svc from public.business_services where id = p_service and business_id = p_business;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;

  v_home := biz.work_place = 'home' or (biz.work_place = 'both' and coalesce((p_choice ->> 'home')::boolean, false));
  v_area := nullif(left(concat_ws(', ', nullif(trim(coalesce(p_address, '')), ''), nullif(trim(coalesce(p_area, '')), '')), 120), '');
  if v_home and v_area is null then
    return jsonb_build_object('kind', 'bad_address');
  end if;
  if svc.questions is not null and v_answers is null then
    return jsonb_build_object('kind', 'bad_answers');
  end if;

  price := private.price_choice(svc, coalesce(p_choice, '{}'::jsonb), case when v_home then biz.travel_fee_kobo else 0 end, v_home);
  v_minutes := (price ->> 'minutes')::int;
  v_gap := case when svc.event_day then 0 else coalesce(private.gap_after(p_business, svc, v_home), 0) end;

  problem := private.choice_problem(p_business, p_start, v_minutes, v_gap, svc.event_day, null);
  if problem is not null then
    return jsonb_build_object('kind', problem);
  end if;
  if (select count(*) from public.bookings
      where business_id = p_business and phone = p_phone and status = 'booked' and starts_at > now()) >= 3 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  -- Missed bookings here before (no-show protection): the deposit is the full price.
  plain := private.deposit_on(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''));
  dep := private.deposit_on_for(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''), p_phone);
  -- A visit from their prepaid package covers it: no deposit, any extras are paid on the day.
  if private.package_cover(p_business, p_phone, svc.name, p_start) is not null then
    plain := 0;
    dep := 0;
  end if;
  v_full := dep > plain;
  v_route := case when dep > 0 then private.pay_route(p_business, coalesce(p_mode, '')) end;
  v_card := v_route = 'transfer' and private.card_too(p_business, coalesce(p_mode, ''));
  -- Paystack sends its receipt by email; a transfer needs none.
  if v_route = 'paystack' and coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    return jsonb_build_object('kind', 'bad_email');
  end if;

  v_end := p_start + make_interval(mins => v_minutes);
  if svc.event_day then
    v_from := ((p_start at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
    v_to := v_from + interval '1 day';
    v_end := least(v_end, v_to);
  else
    v_from := p_start;
    v_to := v_end + make_interval(mins => v_gap);
  end if;
  v_detail := nullif(left(concat_ws(' · ', price ->> 'detail', v_answers), 200), '');

  loop
    v_code := private.booking_code();
    exit when not exists (select 1 from public.bookings where code = v_code);
  end loop;
  insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, lead_id,
                               source, future_offers, code, view_token, visitor_id, created_by,
                               price_kobo, price_kind, detail, home_area, choice, answers, event_day, gap_minutes, busy_from, busy_to)
  values (p_business, svc.id, svc.name, greatest(15, (extract(epoch from (v_end - p_start)) / 60)::int), p_start, v_end, v_name, p_phone,
          private.booking_lead(p_business, p_phone, v_name), 'page', coalesce(p_future, false), v_code,
          encode(extensions.gen_random_bytes(12), 'hex'), p_visitor, auth.uid(),
          (price ->> 'total_kobo')::int, 'fixed', v_detail, case when v_home then v_area end,
          jsonb_strip_nulls(price - 'total_kobo' - 'minutes' - 'detail'), v_answers, svc.event_day, nullif(v_gap, 0), v_from, v_to)
  returning * into bk;

  if dep = 0 then
    return jsonb_build_object('kind', 'booked', 'token', bk.view_token, 'code', bk.code, 'id', bk.id, 'total_kobo', bk.price_kobo);
  end if;
  select * into o from public.business_payouts where business_id = p_business;
  update public.bookings
  set status = 'held',
      hold_expires_at = now() + case when v_route = 'transfer' then private.transfer_hold() else interval '10 minutes' end,
      terms_shown_at = now(), deposit_kobo = dep,
      -- Event days always count the deposit towards the bill (lib/booking-price.ts).
      deposit_counts = svc.event_day or v_full or coalesce((select deposit_counts from public.booking_settings where business_id = p_business), true),
      deposit_email = nullif(left(trim(coalesce(p_email, '')), 120), ''),
      deposit_subaccount = case when v_route = 'paystack' or v_card then o.subaccount_code end,
      deposit_mode = case when v_route = 'paystack' or v_card then o.paystack_mode end,
      pay_by = v_route,
      transfer_account = case when v_route = 'transfer' then private.transfer_account(p_business) end
  where id = bk.id;
  return jsonb_build_object('kind', 'pay', 'token', bk.view_token, 'id', bk.id, 'code', bk.code, 'deposit_kobo', dep,
                            'total_kobo', bk.price_kobo, 'full', v_full, 'pay_by', v_route, 'card_too', v_card,
                            'account', case when v_route = 'transfer' then private.transfer_account(p_business) end);
end;
$function$
;
