-- Staff look after their own day (docs/STAFF_CALENDARS.md): the owner invites a person by name with one
-- link (the sign-in connects to the name by itself), staff turn on alerts about their own bookings, and
-- they say when they can't work.

-- ------------------------------------------------------------ inviting a person by name

alter table public.business_invites
  alter column email drop not null,
  add column person_id uuid references public.booking_people (id) on delete cascade,
  add constraint business_invites_who check (email is not null or person_id is not null);
create index business_invites_person on public.business_invites (person_id) where person_id is not null;

/** Puts a sign-in on a name when both are free. */
create function private.connect_person(p_person uuid, p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
begin
  select business_id into v_business from public.booking_people where id = p_person and removed_at is null and user_id is null for update;
  if v_business is null
     or not exists (select 1 from public.business_members m where m.business_id = v_business and m.user_id = p_user and m.role = 'staff')
     or exists (select 1 from public.booking_people p where p.business_id = v_business and p.user_id = p_user and p.removed_at is null) then
    return false;
  end if;
  update public.booking_people set user_id = p_user where id = p_person;
  return true;
end;
$$;

-- Off the list, or connected another way: their open invite stops working.
create function private.person_invite_over() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.removed_at is not null then
    delete from public.business_invites where person_id = new.id and accepted_at is null;
  end if;
  return new;
end;
$$;
create trigger person_invite_over after update of removed_at on public.booking_people
  for each row execute function private.person_invite_over();

/** The link that lets this person in: the same one while it works, so sending it again breaks nothing. */
create function public.invite_person(p_business uuid, p_person uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.booking_people%rowtype;
  i public.business_invites%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can invite staff' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.booking_people where id = p_person and business_id = p_business and removed_at is null for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if p.user_id is not null then
    return jsonb_build_object('kind', 'connected');
  end if;
  if (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff') >= 20 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  if not private.has_plus(p_business)
     and (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff')
       + (select count(*) from public.business_invites v where v.business_id = p_business and v.accepted_at is null
            and v.expires_at > now() and v.person_id is distinct from p_person) >= 1 then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  select * into i from public.business_invites where person_id = p_person and accepted_at is null and expires_at > now() + interval '1 day'
  order by created_at desc limit 1;
  if not found then
    delete from public.business_invites where person_id = p_person and accepted_at is null;
    insert into public.business_invites (business_id, person_id, invited_by) values (p_business, p_person, auth.uid()) returning * into i;
  end if;
  return jsonb_build_object('kind', 'invited', 'token', i.token, 'expires_at', i.expires_at);
end;
$$;
revoke all on function public.invite_person(uuid, uuid) from public, anon;
grant execute on function public.invite_person(uuid, uuid) to authenticated;

/** The email they're signing up with on a person's invite, so the email that confirms it finds its way back. */
create function public.note_invite_email(p_token text, p_email text) returns void
language sql security definer set search_path = '' as $$
  update public.business_invites set email = lower(trim(p_email))
  where token = p_token and person_id is not null and accepted_at is null and p_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$';
$$;
revoke all on function public.note_invite_email(text, text) from public, anon, authenticated;
grant execute on function public.note_invite_email(text, text) to service_role;

create or replace function public.invite_staff(p_business uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  i public.business_invites%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can invite staff' using errcode = 'insufficient_privilege';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    return jsonb_build_object('kind', 'bad_email');
  end if;
  if v_email = lower((select u.email from auth.users u where u.id = auth.uid())) then
    return jsonb_build_object('kind', 'own_email');
  end if;
  if exists (select 1 from public.business_members m join auth.users u on u.id = m.user_id where m.business_id = p_business and lower(u.email) = v_email) then
    return jsonb_build_object('kind', 'already_staff');
  end if;
  if (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff') >= 20 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  -- Without Tikka Plus: one staff member, counting an open invite to someone else.
  if not exists (select 1 from public.businesses b where b.id = p_business and b.plus_until > now())
     and (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff')
       + (select count(*) from public.business_invites v where v.business_id = p_business and v.accepted_at is null
            and v.expires_at > now() and lower(v.email) is distinct from v_email) >= 1 then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  delete from public.business_invites where business_id = p_business and lower(business_invites.email) = v_email and accepted_at is null;
  insert into public.business_invites (business_id, email, invited_by) values (p_business, v_email, auth.uid()) returning * into i;
  return jsonb_build_object('kind', 'invited', 'token', i.token, 'email', i.email, 'expires_at', i.expires_at);
end;
$$;

create or replace function public.accept_invite(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  i public.business_invites%rowtype;
  me text := lower((select u.email from auth.users u where u.id = auth.uid()));
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  select * into i from public.business_invites where token = p_token for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if exists (select 1 from public.business_members m where m.business_id = i.business_id and m.user_id = auth.uid()) then
    -- Already on the team (invited by email before): their name's invite only connects the sign-in.
    if i.person_id is not null and i.accepted_at is null and i.expires_at > now() and private.connect_person(i.person_id, auth.uid()) then
      update public.business_invites set accepted_at = now() where id = i.id;
    end if;
    return jsonb_build_object('kind', 'joined', 'business_id', i.business_id);
  end if;
  if i.accepted_at is not null then
    return jsonb_build_object('kind', 'accepted');
  end if;
  if i.expires_at <= now() then
    return jsonb_build_object('kind', 'expired');
  end if;
  -- A person's own invite is the link itself, used once; one by email is only for that email.
  if i.person_id is null and me is distinct from lower(i.email) then
    return jsonb_build_object('kind', 'wrong_email', 'email', i.email);
  end if;
  -- One account is either a business's owner or someone's staff (the dashboard shows one business).
  if exists (select 1 from public.business_members m where m.user_id = auth.uid()) then
    return jsonb_build_object('kind', 'has_business');
  end if;
  insert into public.business_members (business_id, user_id, role) values (i.business_id, auth.uid(), 'staff');
  update public.business_invites set accepted_at = now(), email = coalesce(me, email) where id = i.id;
  if i.person_id is not null then
    perform private.connect_person(i.person_id, auth.uid());
  end if;
  return jsonb_build_object('kind', 'joined', 'business_id', i.business_id);
end;
$$;

create or replace function public.invite_info(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state', case when i.accepted_at is not null then 'accepted' when i.expires_at <= now() then 'expired' else 'open' end,
    'email', i.email, 'person', (select p.name from public.booking_people p where p.id = i.person_id),
    'business', jsonb_build_object('name', b.name, 'logo_path', b.logo_path, 'brand_color', b.brand_color, 'on_brand_color', b.on_brand_color))
  from public.business_invites i join public.businesses b on b.id = i.business_id
  where i.token = p_token and not b.suspended;
$$;

-- ------------------------------------------------------------ days and hours off

create table public.person_time_off (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  person_id uuid not null references public.booking_people (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index person_time_off_person on public.person_time_off (person_id, starts_at);
create index person_time_off_business on public.person_time_off (business_id);
alter table public.person_time_off enable row level security;
revoke all on public.person_time_off from public, anon, authenticated;

create function private.time_off_json(p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'starts_at', o.starts_at, 'ends_at', o.ends_at) order by o.starts_at), '[]'::jsonb)
  from public.person_time_off o where o.person_id = p_person and o.ends_at > now() - interval '1 day';
$$;

/** The reader's own name on the list, for staff and owners alike; null when they aren't on it. */
create function private.my_person(p_business uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.booking_people p where p.business_id = p_business and p.user_id = auth.uid() and p.removed_at is null
    and private.is_member(p_business);
$$;

/**
 * They can't work from p_from to p_to. Staff: only themselves (p_person null). The owner: anyone on the list.
 * Answers how many of their bookings fall inside it; those stay theirs until the owner gives them out again.
 */
create function public.add_time_off(p_business uuid, p_person uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_person uuid := case when p_person is null then private.my_person(p_business) else p_person end;
  v_id uuid;
begin
  if not private.is_member(p_business) or (p_person is not null and not private.is_owner(p_business) and p_person is distinct from private.my_person(p_business)) then
    raise exception 'Only their own days off' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.booking_people where id = v_person and business_id = p_business and removed_at is null for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to <= now() or p_from > now() + interval '1 year' or p_to - p_from > interval '60 days' then
    return jsonb_build_object('kind', 'bad_time');
  end if;
  if exists (select 1 from public.person_time_off o where o.person_id = v_person and o.starts_at <= p_from and o.ends_at >= p_to) then
    return jsonb_build_object('kind', 'already');
  end if;
  if (select count(*) from public.person_time_off o where o.person_id = v_person and o.ends_at > now()) >= 50 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  insert into public.person_time_off (business_id, person_id, starts_at, ends_at, created_by) values (p_business, v_person, p_from, p_to, auth.uid()) returning id into v_id;
  return jsonb_build_object('kind', 'saved', 'id', v_id, 'bookings', (
    select count(*) from public.bookings b where b.business_id = p_business and b.person_id = v_person and b.status = 'booked' and b.starts_at < p_to and b.ends_at > p_from));
end;
$$;

create function public.remove_time_off(p_business uuid, p_off uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(p_business) then
    raise exception 'Only their own days off' using errcode = 'insufficient_privilege';
  end if;
  delete from public.person_time_off where id = p_off and business_id = p_business and (private.is_owner(p_business) or person_id = private.my_person(p_business));
  return found;
end;
$$;

/** The reader's own days off. */
create function public.my_time_off(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.time_off_json(private.my_person(p_business));
$$;

create or replace function public.booking_people(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees the list' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'user_id', p.user_id, 'off', private.time_off_json(p.id),
        'invited', exists (select 1 from public.business_invites i where i.person_id = p.id and i.accepted_at is null and i.expires_at > now())) order by p.created_at, p.name)
    from public.booking_people p where p.business_id = p_business and p.removed_at is null), '[]'::jsonb);
end;
$$;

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
    if not private.has_plus(p_business) then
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

-- ------------------------------------------------------------ alerts on their phone

-- Apart from push_subscriptions, so an alert meant for owners (new leads, money) can never reach staff.
create table public.staff_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index staff_push_subscriptions_user on public.staff_push_subscriptions (business_id, user_id);
alter table public.staff_push_subscriptions enable row level security;
revoke all on public.staff_push_subscriptions from public, anon, authenticated;

/** Alerts about their own bookings on this phone. Staff on the list only. A phone belongs to whoever turned it on last. */
create function public.save_staff_push(p_business uuid, p_endpoint text, p_p256dh text, p_auth text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_person(p_business) is null or private.is_owner(p_business) then
    raise exception 'Only staff on the list' using errcode = 'insufficient_privilege';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.staff_push_subscriptions (business_id, user_id, endpoint, p256dh, auth) values (p_business, auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set business_id = excluded.business_id, user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  return true;
end;
$$;

create function public.remove_staff_push(p_endpoint text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.staff_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
  return found;
end;
$$;

create function public.staff_push_on(p_business uuid, p_endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff_push_subscriptions s where s.business_id = p_business and s.endpoint = p_endpoint and s.user_id = auth.uid());
$$;

-- An owner turning on their own alerts on a phone staff used before takes it over.
create function private.owner_takes_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.staff_push_subscriptions where endpoint = new.endpoint;
  return new;
end;
$$;
create trigger owner_takes_phone after insert or update of user_id on public.push_subscriptions
  for each row execute function private.owner_takes_phone();

create or replace function public.forget_push_endpoint(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
  delete from public.staff_push_subscriptions where endpoint = p_endpoint;
$$;

/**
 * What a person's alert about a booking says, and their phones. p_person null: whoever is on it now.
 * Server only; first name, service and time, never a number. Nothing for people without a staff sign-in.
 */
create function public.staff_booking_alert(p_booking uuid, p_token text, p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('booking_id', b.id, 'business_name', z.name, 'first_name', b.first_name, 'service', b.service_name, 'starts_at', b.starts_at,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.booking_people p
      join public.business_members m on m.business_id = p.business_id and m.user_id = p.user_id and m.role = 'staff'
      join public.staff_push_subscriptions s on s.business_id = p.business_id and s.user_id = p.user_id
      where p.id = coalesce(p_person, b.person_id) and p.business_id = b.business_id and p.removed_at is null), '[]'::jsonb))
  from public.bookings b join public.businesses z on z.id = b.business_id
  where (b.id = p_booking or (p_booking is null and b.view_token = p_token)) and b.ends_at > now();
$$;

/** Staff said they're off: the owner's phones, and how many of their bookings fall then. Server only. */
create function public.time_off_alert(p_off uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', p.name, 'business_name', z.name, 'starts_at', o.starts_at, 'ends_at', o.ends_at,
    'bookings', (select count(*) from public.bookings b where b.person_id = o.person_id and b.status = 'booked' and b.starts_at < o.ends_at and b.ends_at > o.starts_at),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
      where s.business_id = o.business_id), '[]'::jsonb))
  from public.person_time_off o join public.booking_people p on p.id = o.person_id join public.businesses z on z.id = o.business_id
  where o.id = p_off;
$$;

revoke all on function private.connect_person(uuid, uuid), private.person_invite_over(), private.time_off_json(uuid), private.my_person(uuid), private.owner_takes_phone() from public, anon, authenticated;
revoke all on function public.add_time_off(uuid, uuid, timestamptz, timestamptz), public.remove_time_off(uuid, uuid), public.my_time_off(uuid),
  public.save_staff_push(uuid, text, text, text), public.remove_staff_push(text), public.staff_push_on(uuid, text) from public, anon;
grant execute on function public.add_time_off(uuid, uuid, timestamptz, timestamptz), public.remove_time_off(uuid, uuid), public.my_time_off(uuid),
  public.save_staff_push(uuid, text, text, text), public.remove_staff_push(text), public.staff_push_on(uuid, text) to authenticated;
revoke all on function public.staff_booking_alert(uuid, text, uuid), public.time_off_alert(uuid), public.forget_push_endpoint(text) from public, anon, authenticated;
grant execute on function public.staff_booking_alert(uuid, text, uuid), public.time_off_alert(uuid), public.forget_push_endpoint(text) to service_role;
