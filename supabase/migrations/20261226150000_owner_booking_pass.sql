-- The booking pass for bookings the owner adds (28 Nov 2026). The owner sends the same pass a
-- customer gets after booking online, from their own WhatsApp. A price agreed in a chat can be more
-- or less than the price on the page, so the pass of a booking the owner added never shows a
-- balance amount: it shows the deposit and either "pay the rest at your appointment" or "Paid in
-- full". The owner still sees the balance from the service price on Today and adjusts it with
-- "You agreed a different price" on Paid.
--
-- 1. bookings.paid_in_full: the owner said nothing more is due. set_booking_paid_in_full() makes the
--    booking's price its deposit (kept in price_before_full, put back when it's unset), so Today and
--    Money show nothing to collect.
-- 2. booking_pass() also returns who made it (source), paid_in_full and how the deposit was paid.
-- 3. change_from_pass(): a booking the owner added is moved or cancelled by messaging the business
--    ('ask_business'); online and Tikka bookings work as before.

alter table public.bookings
  add column paid_in_full boolean not null default false,
  add column price_before_full int;

-- 'saved', or why not: 'not_found', 'cancelled', 'no_deposit' (paid in full needs the amount they paid),
-- 'settled' (already marked paid at the visit).
create function public.set_booking_paid_in_full(p_business uuid, p_booking uuid, p_full boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then
    return 'not_found';
  end if;
  if b.status in ('cancelled', 'held') then
    return 'cancelled';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  if coalesce(p_full, false) then
    if b.deposit_paid_kobo is null then
      return 'no_deposit';
    end if;
    update public.bookings
    set paid_in_full = true,
        price_before_full = case when b.paid_in_full then b.price_before_full else b.price_kobo end,
        price_kobo = b.deposit_paid_kobo, price_kind = 'fixed', deposit_counts = true
    where id = p_booking;
  elsif b.paid_in_full then
    update public.bookings set paid_in_full = false, price_kobo = b.price_before_full, price_before_full = null where id = p_booking;
  end if;
  return 'saved';
end;
$$;
revoke all on function public.set_booking_paid_in_full(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_booking_paid_in_full(uuid, uuid, boolean) to authenticated;

create or replace function public.booking_pass(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', b.code, 'service', b.service_name, 'minutes', b.minutes, 'starts_at', b.starts_at, 'status', b.status,
    'first_name', b.first_name, 'moved', b.moved_at is not null, 'business_slug', z.slug, 'business_id', z.id,
    'tikka_token', c.view_token,
    'tikka_reward', case when c.id is null then null
      else coalesce((select r.title from public.cards k join public.rewards r on r.id = k.reward_id where k.id = c.card_id),
                    (select d.bounce_back ->> 'title' from public.drops d where d.id = c.drop_id)) end,
    'tikka_used', c.redeemed_at is not null,
    'deposit_kobo', b.deposit_kobo, 'deposit_paid_kobo', b.deposit_paid_kobo, 'deposit_counts', b.deposit_counts,
    'deposit_method', b.deposit_method,
    'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'hold_live', b.status = 'held' and b.hold_expires_at > now(),
    'detail', b.detail, 'home', b.home_area is not null, 'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
    'source', b.source, 'paid_in_full', b.paid_in_full)
  from public.bookings b
  join public.businesses z on z.id = b.business_id
  left join public.claims c on c.id = b.claim_id
  where b.view_token = p_token;
$$;

create or replace function public.change_from_pass(p_token text, p_kind text, p_start timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  problem text;
  v_end timestamptz;
  v_from timestamptz;
  v_to timestamptz;
begin
  select * into b from public.bookings where view_token = p_token for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if b.status <> 'booked' then
    return jsonb_build_object('kind', 'not_booked');
  end if;
  -- Arranged with the owner in a chat: moved or cancelled by messaging them.
  if b.source = 'owner' then
    return jsonb_build_object('kind', 'ask_business');
  end if;
  if p_kind = 'cancel' then
    update public.bookings set status = 'cancelled', cancelled_at = now() where id = b.id;
    return jsonb_build_object('kind', 'cancelled', 'deposit_paid_kobo', b.deposit_paid_kobo);
  end if;
  if p_kind <> 'move' or p_start is null then
    return jsonb_build_object('kind', 'bad_request');
  end if;
  if b.starts_at - now() < interval '24 hours' then
    return jsonb_build_object('kind', 'too_late');
  end if;
  perform 1 from public.booking_settings where business_id = b.business_id for update;
  problem := private.choice_problem(b.business_id, p_start, b.minutes, coalesce(b.gap_minutes, 0), b.event_day, b.id);
  if problem is not null then
    return jsonb_build_object('kind', problem);
  end if;
  v_end := p_start + make_interval(mins => b.minutes);
  if b.event_day then
    v_from := ((p_start at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
    v_to := v_from + interval '1 day';
    v_end := least(v_end, v_to);
  else
    v_from := p_start;
    v_to := v_end + make_interval(mins => coalesce(b.gap_minutes, 0));
  end if;
  update public.bookings
  set starts_at = p_start, ends_at = v_end, busy_from = v_from, busy_to = v_to, moved_at = now()
  where id = b.id;
  return jsonb_build_object('kind', 'moved', 'starts_at', p_start);
end;
$$;


-- The owner's list knows which bookings are paid in full (the Add deposit sheet shows it).
create or replace function public.get_bookings(p_business uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  owner boolean := private.is_owner(p_business);
begin
  if not private.is_member(p_business) then
    raise exception 'Only the business''s team sees its bookings' using errcode = 'insufficient_privilege';
  end if;
  -- Held times waiting for a deposit aren't bookings yet.
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', b.id, 'service', b.service_name, 'service_id', b.service_id, 'minutes', b.minutes,
        'starts_at', b.starts_at, 'ends_at', b.ends_at, 'first_name', b.first_name,
        'phone', case when owner then b.phone end, 'source', b.source, 'status', b.status, 'code', b.code,
        'claim_id', b.claim_id, 'lead_id', case when owner then b.lead_id end, 'view_token', case when owner then b.view_token end,
        'moved', b.moved_at is not null, 'created_at', b.created_at,
        'deposit_paid_kobo', b.deposit_paid_kobo, 'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'deposit_counts', b.deposit_counts,
        'deposit_paid_at', b.deposit_paid_at, 'deposit_method', b.deposit_method,
        'detail', b.detail, 'home', b.home_area is not null, 'home_area', case when owner then b.home_area end,
        'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
        -- Found through Tikka search, and whether new to the business (owners only).
        'found_via', b.found_via, 'found_new', case when owner then b.found_new end,
        'paid_in_full', b.paid_in_full)
      order by b.starts_at)
    from public.bookings b
    where b.business_id = p_business and b.status <> 'held' and b.starts_at < p_to and b.ends_at > p_from), '[]'::jsonb);
end;
$$;

