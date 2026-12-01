-- No-show protection, part 1 (1 Dec 2026): a customer who has missed bookings at a business pays
-- the full price upfront to book there again, instead of the normal deposit.
--
-- * booking_settings.no_show_full (on by default) and no_show_limit (2 by default, 1 to 5).
-- * Missed bookings are this business's bookings for that WhatsApp number marked 'no_show' in the
--   last 12 months, after the owner last forgave them (no_show_forgiven; "Forgive missed bookings"
--   on the customer's page). Forgiving keeps the history; older no-shows just stop counting.
-- * private.deposit_on_for() is deposit_on() with the customer's number: the full total when the
--   rule applies (still only with payments ready and an account of the site's Paystack mode, at
--   least ₦1,000, never above the business's maximum per payment). A full payment always counts
--   towards the bill.
-- * book_time_v2() charges it and says so ('full'); price_booking() takes the number (5 arguments,
--   server only, since it tells whether a number missed bookings) so the sheet shows it before Pay.
-- The older book_time() / deposit_for() serve only the old demo sheet; every real business books
-- through book_time_v2().

alter table public.booking_settings
  add column no_show_full boolean not null default true,
  add column no_show_limit int not null default 2 check (no_show_limit between 1 and 5);

create table public.no_show_forgiven (
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null,
  forgiven_at timestamptz not null default now(),
  forgiven_by uuid,
  primary key (business_id, phone)
);
alter table public.no_show_forgiven enable row level security;
-- No policies: only through the functions below.

/* ------------------------------------------------------------ counting */

-- Missed bookings that count: 'no_show' in the last 12 months, after the last forgiving.
create function private.no_shows(p_business uuid, p_phone text) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.bookings b
  where b.business_id = p_business and b.phone = p_phone and b.status = 'no_show'
    and b.starts_at > now() - interval '12 months'
    and b.starts_at > coalesce((select f.forgiven_at from public.no_show_forgiven f where f.business_id = p_business and f.phone = p_phone), '-infinity'::timestamptz);
$$;

-- Does this number pay in full here? The rule on, and at least the limit of missed bookings.
create function private.pays_in_full(p_business uuid, p_phone text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.no_show_full and private.no_shows(p_business, p_phone) >= s.no_show_limit
    from public.booking_settings s where s.business_id = p_business), false)
  and coalesce(p_phone, '') <> '';
$$;

-- deposit_on() with the customer's number: the full total when they missed bookings here.
create function private.deposit_on_for(p_business uuid, p_service public.business_services, p_total bigint, p_mode text, p_phone text)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  d int := private.deposit_on(p_business, p_service, p_total, p_mode);
  max_k int;
begin
  if p_total < 100000 or not private.pays_in_full(p_business, p_phone) then
    return d;
  end if;
  if private.payments_problem(p_business) is not null
     or not exists (select 1 from public.business_payouts where business_id = p_business and paystack_mode = p_mode) then
    return d;
  end if;
  select max_kobo into max_k from public.business_payments where business_id = p_business;
  return greatest(d, least(p_total, coalesce(max_k, p_total), 2000000000))::int;
end;
$$;

/* ------------------------------------------------------------ the booking sheet */

-- The sheet's price with the customer's number (server only). 'full': they pay in full because
-- they missed bookings here; the deposit then always counts towards the bill.
create function public.price_booking(p_business uuid, p_service uuid, p_choice jsonb, p_mode text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  biz public.businesses%rowtype;
  svc public.business_services%rowtype;
  v_home boolean;
  price jsonb;
  plain int;
  dep int;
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
  return jsonb_build_object(
    'total_kobo', price -> 'total_kobo', 'minutes', price -> 'minutes', 'detail', price -> 'detail', 'home', v_home,
    'qty', price -> 'qty', 'unit_kobo', price -> 'unit_kobo',
    'deposit_kobo', dep,
    'full', dep > plain,
    'deposit_counts', svc.event_day or dep > plain or coalesce((select deposit_counts from public.booking_settings where business_id = p_business), true),
    'gap_minutes', case when svc.event_day then 0 else coalesce(private.gap_after(p_business, svc, v_home), 0) end);
end;
$$;

create or replace function public.book_time_v2(
  p_business uuid, p_service uuid, p_start timestamptz, p_first_name text, p_phone text,
  p_choice jsonb, p_address text, p_area text, p_answers text,
  p_future boolean, p_visitor text, p_mode text, p_email text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
  v_full := dep > plain;
  if dep > 0 and coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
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
  set status = 'held', hold_expires_at = now() + interval '10 minutes', terms_shown_at = now(), deposit_kobo = dep,
      -- Event days always count the deposit towards the bill (lib/booking-price.ts).
      deposit_counts = svc.event_day or v_full or coalesce((select deposit_counts from public.booking_settings where business_id = p_business), true),
      deposit_email = left(trim(p_email), 120), deposit_subaccount = o.subaccount_code, deposit_mode = o.paystack_mode
  where id = bk.id;
  return jsonb_build_object('kind', 'pay', 'token', bk.view_token, 'id', bk.id, 'deposit_kobo', dep, 'total_kobo', bk.price_kobo, 'full', v_full);
end;
$$;


/* ------------------------------------------------------------ the owner */

-- The rule as Booking settings shows it (owner only).
create function public.get_no_show_rule(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_build_object('on', s.no_show_full, 'limit', s.no_show_limit)
                   from public.booking_settings s where s.business_id = p_business),
                  jsonb_build_object('on', true, 'limit', 2));
end;
$$;

-- Switch the rule on or off, and how many missed bookings it takes (owner only).
create function public.set_no_show_rule(p_business uuid, p_on boolean, p_limit int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_on is null or p_limit is null or p_limit < 1 or p_limit > 5 then
    return 'bad_limit';
  end if;
  update public.booking_settings set no_show_full = p_on, no_show_limit = p_limit where business_id = p_business;
  return case when found then 'saved' else 'not_set_up' end;
end;
$$;

-- One customer's missed bookings, for their page (owner only): how many count, the rule, and
-- whether they pay in full.
create function public.no_show_status(p_business uuid, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into s from public.booking_settings where business_id = p_business;
  return jsonb_build_object(
    'count', private.no_shows(p_business, p_phone),
    'on', coalesce(s.no_show_full, true),
    'limit', coalesce(s.no_show_limit, 2),
    'pays_in_full', private.pays_in_full(p_business, p_phone),
    'forgiven_at', (select forgiven_at from public.no_show_forgiven where business_id = p_business and phone = p_phone));
end;
$$;

-- "Forgive missed bookings": the ones so far stop counting (owner only). The history stays.
create function public.forgive_no_shows(p_business uuid, p_phone text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return 'bad_phone';
  end if;
  insert into public.no_show_forgiven (business_id, phone, forgiven_at, forgiven_by)
  values (p_business, p_phone, now(), auth.uid())
  on conflict (business_id, phone) do update set forgiven_at = excluded.forgiven_at, forgiven_by = excluded.forgiven_by;
  return 'saved';
end;
$$;

/* ------------------------------------------------------------ access */

revoke all on function private.no_shows(uuid, text), private.pays_in_full(uuid, text),
  private.deposit_on_for(uuid, public.business_services, bigint, text, text) from public, anon, authenticated;
revoke all on function public.price_booking(uuid, uuid, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.price_booking(uuid, uuid, jsonb, text, text) to service_role;
revoke all on function public.get_no_show_rule(uuid), public.set_no_show_rule(uuid, boolean, int),
  public.no_show_status(uuid, text), public.forgive_no_shows(uuid, text) from public, anon;
grant execute on function public.get_no_show_rule(uuid), public.set_no_show_rule(uuid, boolean, int),
  public.no_show_status(uuid, text), public.forgive_no_shows(uuid, text) to authenticated;
