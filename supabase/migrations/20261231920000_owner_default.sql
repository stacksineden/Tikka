-- The owner does every booking unless they say otherwise (docs/STAFF_CALENDARS.md, "The owner is the
-- default"): most businesses are one person, so nobody should have to put themself on each booking.
-- Every business has its owner on the list of people from the start, with or without Tikka Plus.

/** The owner's own name on the list; null when they've taken themself off. */
create function private.owner_person(p_business uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.booking_people p
  join public.business_members m on m.business_id = p.business_id and m.user_id = p.user_id and m.role = 'owner'
  where p.business_id = p_business and p.removed_at is null;
$$;

/** Puts the owner on the list under the name on their account (they can change it). */
create function private.add_owner_person(p_business uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
begin
  if private.owner_person(p_business) is not null then
    return;
  end if;
  select m.user_id, trim(left(trim(regexp_replace(coalesce(f.display_name, ''), '\s+', ' ', 'g')), 30)) into v_user, v_name
  from public.business_members m left join public.profiles f on f.user_id = m.user_id
  where m.business_id = p_business and m.role = 'owner';
  if v_user is null then
    return;
  end if;
  if char_length(coalesce(v_name, '')) < 2 then
    v_name := 'Owner';
  end if;
  -- Already typed in by hand, without a sign-in: that's them.
  update public.booking_people set user_id = v_user
  where business_id = p_business and removed_at is null and user_id is null and lower(name) = lower(v_name);
  if found then
    return;
  end if;
  if exists (select 1 from public.booking_people where business_id = p_business and removed_at is null and lower(name) = lower(v_name)) then
    v_name := trim(left(v_name, 22)) || ' (owner)';
  end if;
  insert into public.booking_people (business_id, name, user_id) values (p_business, v_name, v_user);
end;
$$;

create function private.owner_joins_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.add_owner_person(new.business_id);
  return new;
end;
$$;
create trigger owner_joins_list after insert on public.business_members
  for each row when (new.role = 'owner') execute function private.owner_joins_list();

/**
 * Who a booking goes to when nobody was picked: the owner. Working alone, always. With others on the
 * list, only when they do that service and are free then; otherwise nobody, and the owner decides.
 */
create function private.default_person(p_business uuid, p_service text, p_from timestamptz, p_to timestamptz, p_ignore uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.booking_people p
  where p.id = private.owner_person(p_business)
    and (not exists (select 1 from public.booking_people o where o.business_id = p_business and o.removed_at is null and o.id <> p.id)
         or ((p.services is null or lower(trim(p_service)) = any (p.services)) and private.person_free(p.id, p_from, p_to, p_ignore)));
$$;

create function private.booking_default_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.person_id is null then
    new.person_id := private.default_person(new.business_id, new.service_name, coalesce(new.busy_from, new.starts_at), coalesce(new.busy_to, new.ends_at), new.id);
  end if;
  return new;
end;
$$;
create trigger booking_default_person before insert on public.bookings
  for each row execute function private.booking_default_person();

create or replace function private.booking_person_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A hold that ran out comes back (paid late): if the person was booked meanwhile, it goes the usual way.
  if old.status = 'held' and not private.booking_counts(old.status, old.hold_expires_at) and private.booking_counts(new.status, new.hold_expires_at)
     and new.person_id is not null and not private.person_free(new.person_id, coalesce(new.busy_from, new.starts_at), coalesce(new.busy_to, new.ends_at), new.id) then
    new.person_id := private.default_person(new.business_id, new.service_name, coalesce(new.busy_from, new.starts_at), coalesce(new.busy_to, new.ends_at), new.id);
  end if;
  if new.person_id is distinct from old.person_id then
    new.asked_told_at := null;
  end if;
  return new;
end;
$$;

/** The owner's list, themself first. */
create or replace function public.booking_people(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := private.owner_person(p_business);
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees the list' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'owner', p.id is not distinct from v_owner, 'name', p.name, 'user_id', p.user_id, 'services', p.services, 'off', private.time_off_json(p.id),
        'invited', exists (select 1 from public.business_invites i where i.person_id = p.id and i.accepted_at is null and i.expires_at > now())) order by (p.id is not distinct from v_owner) desc, p.created_at, p.name)
    from public.booking_people p where p.business_id = p_business and p.removed_at is null), '[]'::jsonb);
end;
$$;

/** Add a person (p_person null) or change their name and whose sign-in it is. */
create or replace function public.save_booking_person(p_business uuid, p_person uuid, p_name text, p_user uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id uuid;
  v_owner uuid := private.owner_person(p_business);
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner names people' using errcode = 'insufficient_privilege';
  end if;
  -- The owner's own name never needs Tikka Plus, and stays tied to them.
  if v_owner is not null and p_person = v_owner then
    p_user := auth.uid();
  elsif not private.has_plus(p_business) and not (p_person is null and p_user is not distinct from auth.uid()) then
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

/** Take someone off: their bookings to come go to the owner when they're free, else to nobody. */
create or replace function public.remove_booking_person(p_business uuid, p_person uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n int := 0;
  given int := 0;
  bk public.bookings%rowtype;
  v_to uuid;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner takes people off' using errcode = 'insufficient_privilege';
  end if;
  -- Working alone, the owner is who does the work.
  if p_person = private.owner_person(p_business)
     and not exists (select 1 from public.booking_people p where p.business_id = p_business and p.removed_at is null and p.id <> p_person) then
    return jsonb_build_object('kind', 'only_you');
  end if;
  update public.booking_people set removed_at = now(), user_id = null
  where id = p_person and business_id = p_business and removed_at is null;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  -- Nobody left on the list: it's the owner again.
  if not exists (select 1 from public.booking_people p where p.business_id = p_business and p.removed_at is null) then
    perform private.add_owner_person(p_business);
  end if;
  -- One at a time, so two at the same time don't both go to the owner.
  for bk in select * from public.bookings where business_id = p_business and person_id = p_person and status in ('booked', 'held') and ends_at > now()
            order by starts_at, created_at for update loop
    v_to := private.default_person(p_business, bk.service_name, coalesce(bk.busy_from, bk.starts_at), coalesce(bk.busy_to, bk.ends_at), bk.id);
    update public.bookings set person_id = v_to where id = bk.id;
    if v_to is null then n := n + 1; else given := given + 1; end if;
  end loop;
  return jsonb_build_object('kind', 'removed', 'cleared', n, 'given', given);
end;
$$;

/** Who's doing a booking (null: nobody). Giving it back to the owner never needs Tikka Plus. */
create or replace function public.set_booking_person(p_business uuid, p_booking uuid, p_person uuid, p_force boolean default false) returns jsonb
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
    if not private.has_plus(p_business) and p_person is distinct from private.owner_person(p_business) then
      return jsonb_build_object('kind', 'needs_plus');
    end if;
    if not exists (select 1 from public.booking_people p where p.id = p_person and p.business_id = p_business and p.removed_at is null) then
      return jsonb_build_object('kind', 'no_person');
    end if;
    if not coalesce(p_force, false) then
      select o.starts_at, o.ends_at into clash from public.person_time_off o
      where o.person_id = p_person and o.starts_at < bk.ends_at and o.ends_at > bk.starts_at order by o.starts_at limit 1;
      if found then
        return jsonb_build_object('kind', 'off');
      end if;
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
  -- Who had it before, so they can be told it's no longer theirs.
  return jsonb_build_object('kind', 'saved', 'was', bk.person_id);
end;
$$;

/** Who can be chosen, the owner first. */
create or replace function public.booking_choosers(p_business uuid, p_days int default 186) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'owner', p.id is not distinct from private.owner_person(s.business_id), 'name', p.name, 'services', p.services, 'busy', coalesce((
        select jsonb_agg(jsonb_build_array(x.f, x.t) order by x.f) from (
          select coalesce(b.busy_from, b.starts_at) as f, coalesce(b.busy_to, b.ends_at) as t from public.bookings b
          where b.person_id = p.id and private.booking_counts(b.status, b.hold_expires_at)
          union all
          select o.starts_at, o.ends_at from public.person_time_off o where o.person_id = p.id) x
        where x.t > now() and x.f < now() + make_interval(days => p_days)), '[]'::jsonb)) order by (p.id is not distinct from private.owner_person(s.business_id)) desc, p.created_at, p.name)
    from public.booking_people p where p.business_id = s.business_id and p.removed_at is null), '[]'::jsonb)
  from public.booking_settings s
  where s.business_id = p_business and s.enabled and s.choose_person and private.has_plus(p_business);
$$;

-- Every business there is now, and every booking with nobody on it where the owner works alone.
select private.add_owner_person(z.id) from public.businesses z;
update public.bookings b set person_id = private.owner_person(b.business_id)
where b.person_id is null and private.owner_person(b.business_id) is not null
  and not exists (select 1 from public.booking_people o where o.business_id = b.business_id and o.removed_at is null and o.id <> private.owner_person(b.business_id));

revoke all on function private.owner_person(uuid), private.add_owner_person(uuid), private.owner_joins_list(),
  private.default_person(uuid, text, timestamptz, timestamptz, uuid), private.booking_default_person() from public, anon, authenticated;
