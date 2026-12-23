-- Staff calendars (docs/STAFF_CALENDARS.md, Tikka Plus phase 5): the people who do the work, and who
-- is doing each booking. A person is only a name; the owner can say which staff sign-in is theirs, so
-- that person sees their own day. Owners only change it, with Tikka Plus; taking a name off always works.

create table public.booking_people (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 30),
  -- Their sign-in (staff, or the owner themself). Cleared when they leave the team.
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Taken off the list: past bookings keep their name.
  removed_at timestamptz
);
create unique index booking_people_name on public.booking_people (business_id, lower(name)) where removed_at is null;
create unique index booking_people_user on public.booking_people (business_id, user_id) where removed_at is null and user_id is not null;
alter table public.booking_people enable row level security;
revoke all on public.booking_people from public, anon, authenticated;

alter table public.bookings add column person_id uuid references public.booking_people (id) on delete set null;
create index bookings_person on public.bookings (person_id, starts_at) where person_id is not null;

-- Leaving the team takes the sign-in off their name, however they left.
create function private.booking_person_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.booking_people set user_id = null where business_id = old.business_id and user_id = old.user_id;
  return old;
end;
$$;
revoke all on function private.booking_person_left() from public, anon, authenticated;
create trigger booking_person_left after delete on public.business_members
  for each row execute function private.booking_person_left();

/** The owner's list, oldest first. */
create function public.booking_people(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees the list' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'user_id', p.user_id) order by p.created_at, p.name)
    from public.booking_people p where p.business_id = p_business and p.removed_at is null), '[]'::jsonb);
end;
$$;

/** Add a person (p_person null) or change their name and whose sign-in it is. */
create function public.save_booking_person(p_business uuid, p_person uuid, p_name text, p_user uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner names people' using errcode = 'insufficient_privilege';
  end if;
  if not private.has_plus(p_business) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  if char_length(v_name) not between 2 and 30 then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  perform 1 from public.businesses where id = p_business for update;
  if p_user is not null and not exists (select 1 from public.business_members m where m.business_id = p_business and m.user_id = p_user) then
    return jsonb_build_object('kind', 'not_on_team');
  end if;
  if exists (select 1 from public.booking_people p where p.business_id = p_business and p.removed_at is null
             and lower(p.name) = lower(v_name) and p.id is distinct from p_person) then
    return jsonb_build_object('kind', 'name_taken');
  end if;
  if p_user is not null and exists (select 1 from public.booking_people p where p.business_id = p_business and p.removed_at is null
             and p.user_id = p_user and p.id is distinct from p_person) then
    return jsonb_build_object('kind', 'sign_in_taken');
  end if;
  if p_person is null then
    if (select count(*) from public.booking_people p where p.business_id = p_business and p.removed_at is null) >= 30 then
      return jsonb_build_object('kind', 'too_many');
    end if;
    insert into public.booking_people (business_id, name, user_id) values (p_business, v_name, p_user) returning id into v_id;
  else
    update public.booking_people set name = v_name, user_id = p_user
    where id = p_person and business_id = p_business and removed_at is null returning id into v_id;
    if v_id is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
  end if;
  return jsonb_build_object('kind', 'saved', 'id', v_id);
end;
$$;

/** Take someone off: bookings still to come have nobody on them again; past ones keep the name. */
create function public.remove_booking_person(p_business uuid, p_person uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner takes people off' using errcode = 'insufficient_privilege';
  end if;
  update public.booking_people set removed_at = now(), user_id = null
  where id = p_person and business_id = p_business and removed_at is null;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  update public.bookings set person_id = null
  where business_id = p_business and person_id = p_person and status in ('booked', 'held') and ends_at > now();
  get diagnostics n = row_count;
  return jsonb_build_object('kind', 'removed', 'cleared', n);
end;
$$;

/**
 * Who's doing a booking (null: nobody). If they already have another one then, answers 'busy' with it
 * unless p_force: one stylist often has two customers going, so the owner decides.
 */
create function public.set_booking_person(p_business uuid, p_booking uuid, p_person uuid, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  bk public.bookings%rowtype;
  clash record;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner gives out bookings' using errcode = 'insufficient_privilege';
  end if;
  select * into bk from public.bookings where id = p_booking and business_id = p_business for update;
  if not found or bk.status = 'held' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if bk.status = 'cancelled' then
    return jsonb_build_object('kind', 'cancelled');
  end if;
  if p_person is not null then
    if not private.has_plus(p_business) then
      return jsonb_build_object('kind', 'needs_plus');
    end if;
    if not exists (select 1 from public.booking_people p where p.id = p_person and p.business_id = p_business and p.removed_at is null) then
      return jsonb_build_object('kind', 'no_person');
    end if;
    if not coalesce(p_force, false) then
      select b.first_name, b.service_name, b.starts_at into clash from public.bookings b
      where b.business_id = p_business and b.person_id = p_person and b.id <> bk.id and b.status in ('booked', 'arrived')
        and b.starts_at < bk.ends_at and b.ends_at > bk.starts_at
      order by b.starts_at limit 1;
      if found then
        return jsonb_build_object('kind', 'busy', 'first_name', clash.first_name, 'service', clash.service_name, 'starts_at', clash.starts_at);
      end if;
    end if;
  end if;
  update public.bookings set person_id = p_person where id = bk.id;
  return jsonb_build_object('kind', 'saved');
end;
$$;

-- The day's list says who is doing each booking, and which are the reader's own.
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
        'person_id', bp.id, 'person_name', bp.name, 'mine', coalesce(bp.user_id = auth.uid(), false))
      order by b.starts_at)
    from public.bookings b
    left join public.booking_people bp on bp.id = b.person_id
    where b.business_id = p_business and b.status <> 'held' and b.starts_at < p_to and b.ends_at > p_from), '[]'::jsonb);
end;
$$;

/** Is the reader on the list of people who do the work? Then Redeem opens on their own day. */
create function public.my_booking_person(p_business uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.name from public.booking_people p
  where p.business_id = p_business and p.user_id = auth.uid() and p.removed_at is null and private.is_member(p_business);
$$;

revoke all on function public.booking_people(uuid) from public, anon;
revoke all on function public.save_booking_person(uuid, uuid, text, uuid) from public, anon;
revoke all on function public.remove_booking_person(uuid, uuid) from public, anon;
revoke all on function public.set_booking_person(uuid, uuid, uuid, boolean) from public, anon;
revoke all on function public.my_booking_person(uuid) from public, anon;
grant execute on function public.booking_people(uuid) to authenticated;
grant execute on function public.save_booking_person(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.remove_booking_person(uuid, uuid) to authenticated;
grant execute on function public.set_booking_person(uuid, uuid, uuid, boolean) to authenticated;
grant execute on function public.my_booking_person(uuid) to authenticated;
