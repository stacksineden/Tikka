-- The 1pm check-in (10 Dec 2026): owners heard from Tikka only in the evening (tomorrow's
-- appointments at 18:00, "Anything you spent today?" at 20:00). Now, at 13:00 WAT, each owner with
-- alerts on gets one web push about their day so far: who's done, who's next, new bookings since
-- the morning, and a nudge to add walk-ins and anything spent. A quiet day gets a nudge to share
-- their page instead. Free to send (web push), so one a day costs Tikka next to nothing.
--
-- Same rules as tomorrow's reminder: owners only, by the phones they turned alerts on (never staff,
-- rule 4), never a phone number (first names, services and times only), its own switch per phone
-- (remind_midday, on by default), once per business per day (recorded before it goes).

alter table public.push_subscriptions add column remind_midday boolean not null default true;

create table public.midday_checkins_sent (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (business_id, day)
);
alter table public.midday_checkins_sent enable row level security;
revoke all on public.midday_checkins_sent from anon, authenticated;

-- The switch for this phone (Settings → Your account). Only the caller's own phone, while they own the business.
create function public.set_midday_checkin(p_endpoint text, p_on boolean) returns boolean
language sql security definer set search_path = '' as $$
  with changed as (
    update public.push_subscriptions s set remind_midday = coalesce(p_on, true)
    where s.endpoint = p_endpoint and s.user_id = auth.uid()
      and exists (select 1 from public.business_members m where m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner')
    returning 1)
  select exists (select 1 from changed);
$$;

-- Whether this phone gets the 1pm check-in (false when it has no alerts at all).
create function public.midday_checkin_on(p_endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select remind_midday from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()), false);
$$;

revoke all on function public.set_midday_checkin(text, boolean), public.midday_checkin_on(text) from public, anon;
grant execute on function public.set_midday_checkin(text, boolean), public.midday_checkin_on(text) to authenticated;

-- The 1pm send. Server only (service role). One row per business with at least one owner's phone
-- with the check-in on, every day (a quiet day gets its own words): today's appointments in time
-- order (booked or arrived; held, cancelled and no-shows left out) with first name, service, time
-- and whether they came, and how many bookings customers made today (page or Tikka, not owner-added,
-- not held or cancelled). Never a number. Not for suspended or demo businesses. p_again
-- (development's "send it now") includes businesses already sent today.
create function public.midday_checkins(p_again boolean default false) returns table (business_id uuid, business_name text, day date, today jsonb, new_today int, subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with d as (
    select (now() at time zone 'Africa/Lagos')::date d,
           ((now() at time zone 'Africa/Lagos')::date::timestamp at time zone 'Africa/Lagos') day_start
  ),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
    where s.remind_midday
    group by s.business_id
  )
  select b.id, b.name, d.d,
    coalesce((
      select jsonb_agg(jsonb_build_object('first_name', k.first_name, 'service', k.service_name, 'starts_at', k.starts_at, 'came', k.status = 'arrived')
                       order by k.starts_at, k.created_at)
      from public.bookings k
      where k.business_id = b.id and k.status in ('booked', 'arrived')
        and k.starts_at >= d.day_start and k.starts_at < d.day_start + interval '1 day'), '[]'::jsonb),
    (select count(*)::int from public.bookings k
      where k.business_id = b.id and k.source in ('page', 'tikka') and k.status not in ('held', 'cancelled')
        and k.created_at >= d.day_start),
    p.subs
  from phones p
  join public.businesses b on b.id = p.business_id and not b.suspended and not b.is_demo
  cross join d
  where coalesce(p_again, false)
     or not exists (select 1 from public.midday_checkins_sent r where r.business_id = b.id and r.day = d.d);
$$;

-- Records the send before it goes; false when it already went (so two calls never send twice).
create function public.midday_checkin_sent(p_business uuid, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.midday_checkins_sent (business_id, day) values (p_business, p_day) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.midday_checkins(boolean), public.midday_checkin_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.midday_checkins(boolean), public.midday_checkin_sent(uuid, date) to service_role;

-- The schedule: /api/cron/reminders now runs at 13:00 WAT (the check-in) as well as 18:00 WAT
-- (tomorrow's appointments); the route sends whichever is due. Same job, same Vault values.
select cron.schedule('tikka-reminders', '0 12,17 * * *', $$select private.run_tikka_cron('/api/cron/reminders')$$);
