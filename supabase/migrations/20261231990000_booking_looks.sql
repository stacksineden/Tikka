-- A picture of the look (27 Dec 2026): on the booking sheet's details screen a client can add one picture
-- of what they want, and the business sees it on the booking. Optional, one per booking, free for every
-- business. The picture is in private storage (R2); only its key is here.
-- * look_trash: pictures to delete from storage a day later. Every picture starts here while the client is
--   still booking (stage_look()) and leaves when their booking takes it, once, so a key can't be used on
--   another booking; it comes back when its booking is gone, cancelled, or 60 days past.
-- The owner sees all of them; staff only for the bookings they can see on Redeem.

create table public.booking_looks (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  key text not null check (key ~ '^looks/[0-9a-f]{32}\.webp$'),
  created_at timestamptz not null default now()
);
create index booking_looks_business on public.booking_looks (business_id);
create table public.look_trash (key text primary key, at timestamptz not null default now());

alter table public.booking_looks enable row level security;
alter table public.look_trash enable row level security;
revoke all on public.booking_looks, public.look_trash from public, anon, authenticated;

create function private.look_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.look_trash (key) values (old.key) on conflict do nothing;
  return null;
end;
$$;
create trigger look_gone after delete on public.booking_looks for each row execute function private.look_gone();

-- A picture about to go into storage, not on a booking yet. Server only.
create function public.stage_look(p_key text) returns void
language sql security definer set search_path = '' as $$
  insert into public.look_trash (key) values (p_key);
$$;

-- Puts it on the booking just made: only one that was staged, only while there's none. Server only.
create function public.attach_look(p_token text, p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
begin
  select * into b from public.bookings where view_token = p_token and status in ('booked', 'held') and starts_at > now() for update;
  if not found or exists (select 1 from public.booking_looks l where l.booking_id = b.id) then return false; end if;
  delete from public.look_trash where key = p_key;
  if not found then return false; end if;
  insert into public.booking_looks (booking_id, business_id, key) values (b.id, b.business_id, p_key);
  return true;
end;
$$;

-- As on Redeem: everyone's today (WAT), and the staff member's own for the week ahead.
create function private.sees_look(b public.bookings) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_owner(b.business_id) or (private.is_member(b.business_id) and (
    (b.starts_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
    or (b.starts_at between now() and now() + interval '8 days'
        and exists (select 1 from public.booking_people p where p.id = b.person_id and p.user_id = auth.uid()))));
$$;

-- Which bookings have one.
create function public.booking_looks_for(p_business uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(l.booking_id), '{}') from public.booking_looks l join public.bookings b on b.id = l.booking_id
  where l.business_id = p_business and b.status <> 'cancelled' and private.sees_look(b);
$$;
-- Where one is; null when there's none or it isn't theirs to see.
create function public.booking_look(p_booking uuid) returns text
language sql stable security definer set search_path = '' as $$
  select l.key from public.booking_looks l join public.bookings b on b.id = l.booking_id where l.booking_id = p_booking and private.sees_look(b);
$$;

-- The daily job. Server only.
create function public.looks_to_delete(p_limit int default 500) returns setof text
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.booking_looks l using public.bookings b
  where b.id = l.booking_id and (b.starts_at < now() - interval '60 days' or (b.status = 'cancelled' and l.created_at < now() - interval '7 days'));
  return query select t.key from public.look_trash t where t.at < now() - interval '1 day' order by t.at limit least(greatest(p_limit, 1), 1000);
end;
$$;
create function public.looks_deleted(p_keys text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.look_trash where key = any (p_keys);
$$;

revoke all on function private.look_gone(), private.sees_look(public.bookings) from public, anon, authenticated;
revoke all on function public.stage_look(text), public.attach_look(text, text), public.looks_to_delete(int), public.looks_deleted(text[]) from public, anon, authenticated;
grant execute on function public.stage_look(text), public.attach_look(text, text), public.looks_to_delete(int), public.looks_deleted(text[]) to service_role;
revoke all on function public.booking_looks_for(uuid), public.booking_look(uuid) from public, anon;
grant execute on function public.booking_looks_for(uuid), public.booking_look(uuid) to authenticated;
