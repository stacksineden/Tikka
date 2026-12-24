-- Customers choose who they want (docs/STAFF_CALENDARS.md, "Customers choose who they want"): the owner
-- turns it on, says what each person does, and the booking sheet offers them beside the free times.
-- "Anyone" stays as it was: the owner decides. Never for whole days (weddings).

alter table public.booking_settings add column choose_person boolean not null default false;
-- What they do, by the service's name in lowercase (save_services() deletes and re-adds services).
-- Null: everything. Empty: customers can't choose them.
alter table public.booking_people add column services text[];
alter table public.bookings
  add column asked_person_id uuid references public.booking_people (id) on delete set null,
  -- The owner told the customer that someone else is doing it.
  add column asked_told_at timestamptz;

/** Nothing on them then: no booking (its gap included) and no time off. */
create function private.person_free(p_person uuid, p_from timestamptz, p_to timestamptz, p_ignore uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
      select 1 from public.bookings b
      where b.person_id = p_person and b.id is distinct from p_ignore and private.booking_counts(b.status, b.hold_expires_at)
        and coalesce(b.busy_from, b.starts_at) < p_to and coalesce(b.busy_to, b.ends_at) > p_from)
    and not exists (select 1 from public.person_time_off o where o.person_id = p_person and o.starts_at < p_to and o.ends_at > p_from);
$$;

create function private.booking_person_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A hold that ran out comes back (paid late): if the person was booked meanwhile, the owner decides who.
  if old.status = 'held' and not private.booking_counts(old.status, old.hold_expires_at) and private.booking_counts(new.status, new.hold_expires_at)
     and new.person_id is not null and not private.person_free(new.person_id, coalesce(new.busy_from, new.starts_at), coalesce(new.busy_to, new.ends_at), new.id) then
    new.person_id := null;
  end if;
  if new.person_id is distinct from old.person_id then
    new.asked_told_at := null;
  end if;
  return new;
end;
$$;
create trigger booking_person_changes before update of status, hold_expires_at, person_id on public.bookings
  for each row execute function private.booking_person_changes();

-- ------------------------------------------------------------ the owner

create function public.choose_person_state(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner' using errcode = 'insufficient_privilege';
  end if;
  return (select jsonb_build_object('on', s.choose_person, 'capacity', s.capacity) from public.booking_settings s where s.business_id = p_business);
end;
$$;

create function public.set_choose_person(p_business uuid, p_on boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner decides this' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_on, false) and not private.has_plus(p_business) then
    return 'needs_plus';
  end if;
  update public.booking_settings set choose_person = coalesce(p_on, false) where business_id = p_business;
  return case when found then 'saved' else 'no_bookings' end;
end;
$$;

/** What someone does: null is everything. */
create function public.set_person_services(p_business uuid, p_person uuid, p_services text[]) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner decides this' using errcode = 'insufficient_privilege';
  end if;
  if not private.has_plus(p_business) then
    return 'needs_plus';
  end if;
  if cardinality(p_services) > 100 then
    return 'too_many';
  end if;
  update public.booking_people
  set services = case when p_services is not null then
    array(select distinct left(lower(trim(x)), 120) from unnest(p_services) x where trim(coalesce(x, '')) <> '') end
  where id = p_person and business_id = p_business and removed_at is null;
  return case when found then 'saved' else 'not_found' end;
end;
$$;

/** The owner told the customer someone else is doing it. */
create function public.person_change_told(p_business uuid, p_booking uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner' using errcode = 'insufficient_privilege';
  end if;
  update public.bookings set asked_told_at = now() where id = p_booking and business_id = p_business and asked_person_id is not null;
  return found;
end;
$$;

create or replace function public.booking_people(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees the list' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'user_id', p.user_id, 'services', p.services, 'off', private.time_off_json(p.id),
        'invited', exists (select 1 from public.business_invites i where i.person_id = p.id and i.accepted_at is null and i.expires_at > now())) order by p.created_at, p.name)
    from public.booking_people p where p.business_id = p_business and p.removed_at is null), '[]'::jsonb);
end;
$$;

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
        'deposit_paid_kobo', b.deposit_paid_kobo, 'plan', b.plan, 'later_payments', case when b.plan is not null then private.later_payments(b.id) end, 'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'deposit_counts', b.deposit_counts,
        'deposit_paid_at', b.deposit_paid_at, 'deposit_method', b.deposit_method,
        'detail', b.detail, 'home', b.home_area is not null, 'home_area', case when owner then b.home_area end,
        'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
        -- Found through Tikka search, and whether new to the business (owners only).
        'found_via', b.found_via, 'found_new', case when owner then b.found_new end,
        'paid_in_full', b.paid_in_full, 'tikka_off_kobo', nullif(b.tikka_off_kobo, 0),
        -- Who's doing it (staff calendars), and whether that's the person reading.
        'person_id', bp.id, 'person_name', bp.name, 'mine', coalesce(bp.user_id = auth.uid(), false),
        -- Who the customer chose when booking, and whether they've been told about a change (owners only).
        'asked_id', case when owner then b.asked_person_id end,
        'asked_name', case when owner then (select a.name from public.booking_people a where a.id = b.asked_person_id) end,
        'asked_told', b.asked_told_at is not null)
      order by b.starts_at)
    from public.bookings b
    left join public.booking_people bp on bp.id = b.person_id
    where b.business_id = p_business and b.status <> 'held' and b.starts_at < p_to and b.ends_at > p_from), '[]'::jsonb);
end;
$$;

-- ------------------------------------------------------------ the customer (server only)

/**
 * Who can be chosen, what they do and when they're taken (never why, or by whom). Null when the owner
 * hasn't turned it on or Tikka Plus is over.
 */
create function public.booking_choosers(p_business uuid, p_days int default 186) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'services', p.services, 'busy', coalesce((
        select jsonb_agg(jsonb_build_array(x.f, x.t) order by x.f) from (
          select coalesce(b.busy_from, b.starts_at) as f, coalesce(b.busy_to, b.ends_at) as t from public.bookings b
          where b.person_id = p.id and private.booking_counts(b.status, b.hold_expires_at)
          union all
          select o.starts_at, o.ends_at from public.person_time_off o where o.person_id = p.id) x
        where x.t > now() and x.f < now() + make_interval(days => p_days)), '[]'::jsonb)) order by p.created_at, p.name)
    from public.booking_people p where p.business_id = s.business_id and p.removed_at is null), '[]'::jsonb)
  from public.booking_settings s
  where s.business_id = p_business and s.enabled and s.choose_person and private.has_plus(p_business);
$$;

create function private.can_choose(p_business uuid, p_person uuid, p_service uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.booking_people p
    join public.booking_settings s on s.business_id = p.business_id and s.choose_person
    join public.business_services v on v.business_id = p.business_id and v.id = p_service and not coalesce(v.event_day, false)
    where p.id = p_person and p.business_id = p_business and p.removed_at is null and private.has_plus(p_business)
      and (p.services is null or lower(trim(v.name)) = any (p.services)));
$$;

/** Puts the chosen person on a booking just made; raises TK001 when they're taken, which undoes the booking. */
create function private.give_chosen(p_booking uuid, p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
begin
  -- Waits for anyone else choosing the same person.
  perform 1 from public.booking_people where id = p_person for update;
  select * into b from public.bookings where id = p_booking;
  if not private.person_free(p_person, coalesce(b.busy_from, b.starts_at), coalesce(b.busy_to, b.ends_at), b.id) then
    raise exception 'person_busy' using errcode = 'TK001';
  end if;
  update public.bookings set person_id = p_person, asked_person_id = p_person where id = p_booking;
end;
$$;

/** book_time_v2() with the person they chose: all of it, or nothing. */
create function public.book_time_with(
  p_person uuid, p_business uuid, p_service uuid, p_start timestamptz, p_first_name text, p_phone text,
  p_choice jsonb, p_address text, p_area text, p_answers text,
  p_future boolean, p_visitor text, p_mode text, p_email text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  if not private.can_choose(p_business, p_person, p_service) then
    return jsonb_build_object('kind', 'no_person');
  end if;
  begin
    r := public.book_time_v2(p_business, p_service, p_start, p_first_name, p_phone, p_choice, p_address, p_area, p_answers, p_future, p_visitor, p_mode, p_email);
    if r ->> 'kind' in ('booked', 'pay') then
      perform private.give_chosen((r ->> 'id')::uuid, p_person);
    end if;
  exception when sqlstate 'TK001' then
    return jsonb_build_object('kind', 'person_busy');
  end;
  return r;
end;
$$;

/** The same for "Book a time to use it" from a Tikka. */
create function public.book_for_claim_with(p_person uuid, p_view_token text, p_service uuid, p_start timestamptz, p_choice jsonb, p_answers text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  if not private.can_choose((select v.business_id from public.business_services v where v.id = p_service), p_person, p_service) then
    return jsonb_build_object('kind', 'no_person');
  end if;
  begin
    r := public.book_for_claim_v2(p_view_token, p_service, p_start, p_choice, p_answers);
    if r ->> 'kind' = 'booked' then
      perform private.give_chosen((r ->> 'id')::uuid, p_person);
    end if;
  exception when sqlstate 'TK001' then
    return jsonb_build_object('kind', 'person_busy');
  end;
  return r;
end;
$$;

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
    'deposit_method', b.deposit_method, 'deposit_paid_at', b.deposit_paid_at,
    'plan', b.plan, 'later_payments', case when b.plan is not null then private.later_payments(b.id) end,
    'settled', exists (select 1 from public.sales s where s.booking_id = b.id),
    'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'hold_live', b.status = 'held' and b.hold_expires_at > now(),
    'detail', b.detail, 'home', b.home_area is not null, 'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
    'source', b.source, 'paid_in_full', b.paid_in_full,
    'pay_by', b.pay_by, 'hold_until', case when b.status = 'held' then b.hold_expires_at end,
    'account', case when b.pay_by = 'transfer' and b.status = 'held'
                     and not (b.transfer_received_kobo > 0 and b.hold_expires_at <= now()) then b.transfer_account end,
    'transfer_sent_at', b.transfer_sent_at, 'transfer_answer', b.transfer_answer,
    'transfer_said_kobo', b.transfer_said_kobo, 'transfer_received_kobo', b.transfer_received_kobo,
    'transfer_missing', b.transfer_missing_at is not null,
    'transfer_lapsed', b.status = 'held' and b.transfer_received_kobo > 0 and b.hold_expires_at <= now(),
    'card_too', b.pay_by = 'transfer' and b.status = 'held' and b.transfer_sent_at is null and b.deposit_subaccount is not null,
    'id_checked', z.id_checked,
    -- Who they chose, or who the business gave it to since; and the one a new time must suit.
    'with_person', case when b.asked_person_id is not null then (select p.name from public.booking_people p where p.id = b.person_id) end,
    'chosen_person', case when b.asked_person_id = b.person_id then b.person_id end)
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
  -- They chose this person: the new time has to suit them too.
  if b.asked_person_id = b.person_id and not b.event_day and not private.person_free(b.person_id, v_from, v_to, b.id) then
    return jsonb_build_object('kind', 'person_busy');
  end if;
  update public.bookings
  set starts_at = p_start, ends_at = v_end, busy_from = v_from, busy_to = v_to, moved_at = now()
  where id = b.id;
  return jsonb_build_object('kind', 'moved', 'starts_at', p_start);
end;
$$;

revoke all on function private.person_free(uuid, timestamptz, timestamptz, uuid), private.booking_person_changes(), private.can_choose(uuid, uuid, uuid), private.give_chosen(uuid, uuid) from public, anon, authenticated;
revoke all on function public.choose_person_state(uuid), public.set_choose_person(uuid, boolean), public.set_person_services(uuid, uuid, text[]), public.person_change_told(uuid, uuid) from public, anon;
grant execute on function public.choose_person_state(uuid), public.set_choose_person(uuid, boolean), public.set_person_services(uuid, uuid, text[]), public.person_change_told(uuid, uuid) to authenticated;
revoke all on function public.booking_choosers(uuid, int), public.book_for_claim_with(uuid, text, uuid, timestamptz, jsonb, text),
  public.book_time_with(uuid, uuid, uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.booking_choosers(uuid, int), public.book_for_claim_with(uuid, text, uuid, timestamptz, jsonb, text),
  public.book_time_with(uuid, uuid, uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text, text) to service_role;
