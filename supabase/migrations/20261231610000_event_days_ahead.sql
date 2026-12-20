-- Whole-day bookings a year ahead (19 Dec 2026). Brides book their makeup artist, gele and
-- photographer 6 to 12 months before the wedding, but bookings stopped at the business's "how far
-- ahead" (3 months by default, 6 at most). A service booked as a whole day (event_day) can now be
-- booked up to 12 months ahead, whatever that setting says; normal appointments keep it.
--
-- 1. private.choice_problem(): event days may start up to 365 days ahead (or the setting, if more).
-- 2. join_waitlist(): the same for a full event day, and an event day is never refused for being a
--    day the business is "closed" (weddings ignore opening hours, as booking them always has).
-- Everything else as in 20261206100000_booking_choices.sql and 20261208100000_waitlist_open_days.sql.

create or replace function private.event_ahead_days() returns int
language sql immutable as $$
  select 365
$$;

create or replace function private.choice_problem(
  p_business uuid, p_start timestamptz, p_minutes int, p_gap int, p_event_day boolean, p_ignore uuid
) returns text language plpgsql stable security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
  local timestamp := p_start at time zone 'Africa/Lagos';
  start_min int := extract(hour from local)::int * 60 + extract(minute from local)::int;
  day_from timestamptz := (local::date)::timestamp at time zone 'Africa/Lagos';
  hrs int[];
  v_ahead int;
begin
  select * into s from public.booking_settings where business_id = p_business;
  if not found or not s.enabled then
    return 'off';
  end if;
  v_ahead := s.ahead_days;
  if p_event_day then
    v_ahead := greatest(s.ahead_days, private.event_ahead_days());
  end if;
  if p_start < now() + make_interval(mins => s.notice_minutes) then
    return 'too_soon';
  end if;
  if p_start > now() + make_interval(days => v_ahead) then
    return 'too_far';
  end if;
  if extract(second from local) <> 0 or start_min % 30 <> 0 then
    return 'closed';
  end if;
  if p_event_day then
    if start_min < 4 * 60 or start_min > 12 * 60 then
      return 'closed';
    end if;
    if private.window_full(p_business, day_from, day_from + interval '1 day', p_ignore, s.capacity, true) then
      return 'taken';
    end if;
    return null;
  end if;
  hrs := private.open_minutes((select hours from public.businesses where id = p_business), local::date);
  if hrs is null or start_min < hrs[1] or start_min + p_minutes > hrs[2] then
    return 'closed';
  end if;
  if private.window_full(p_business, p_start, p_start + make_interval(mins => p_minutes + coalesce(p_gap, 0)), p_ignore, s.capacity, false) then
    return 'taken';
  end if;
  return null;
end;
$$;

create or replace function public.join_waitlist(
  p_business uuid, p_service uuid, p_day date, p_first_name text, p_phone text, p_visitor text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
  svc public.business_services%rowtype;
  v_name text := left(trim(coalesce(p_first_name, '')), 30);
  today date := (now() at time zone 'Africa/Lagos')::date;
  v_ahead int;
begin
  if v_name = '' then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  if not exists (select 1 from public.businesses where id = p_business and not suspended) then
    return jsonb_build_object('kind', 'not_found');
  end if;
  select * into s from public.booking_settings where business_id = p_business;
  if not found or not s.enabled then
    return jsonb_build_object('kind', 'off');
  end if;
  select * into svc from public.business_services where id = p_service and business_id = p_business;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  v_ahead := s.ahead_days;
  if svc.event_day then
    v_ahead := greatest(s.ahead_days, private.event_ahead_days());
  end if;
  if p_day is null or p_day < today or p_day > today + v_ahead then
    return jsonb_build_object('kind', 'closed');
  end if;
  -- A waitlist is for a full day the business works, never a day it's closed (a wedding can be any day).
  if not svc.event_day and private.open_minutes((select hours from public.businesses where id = p_business), p_day) is null then
    return jsonb_build_object('kind', 'closed');
  end if;
  -- Tidy: entries 30 days past their day go.
  delete from public.booking_waitlist where business_id = p_business and day < today - 30;
  if exists (select 1 from public.booking_waitlist where business_id = p_business and day = p_day and phone = p_phone) then
    return jsonb_build_object('kind', 'joined');
  end if;
  if (select count(*) from public.booking_waitlist where business_id = p_business and day >= today) >= 500 then
    return jsonb_build_object('kind', 'slow_down');
  end if;
  insert into public.booking_waitlist (business_id, day, service_id, service_name, first_name, phone, visitor_id)
  values (p_business, p_day, svc.id, svc.name, v_name, p_phone, p_visitor)
  on conflict (business_id, day, phone) do nothing;
  return jsonb_build_object('kind', 'joined');
end;
$$;

revoke all on function private.event_ahead_days() from public, anon, authenticated;
