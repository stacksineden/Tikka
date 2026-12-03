-- Tomorrow's appointments, the evening before (3 Dec 2026): an owner said they worry about forgetting
-- an appointment, so at 18:00 WAT each owner with alerts on gets one web push about tomorrow's
-- bookings ("Tomorrow: 3 appointments" / "First at 10:00am: Ada, Knotless braids. Last at 4:00pm.").
-- 18:00, not 19:00: Sunday's money summary goes at 19:00 and "Anything you spent today?" at 20:00,
-- and at 6pm there's still time to buy supplies or message tomorrow's customers.
--
-- Owners only, by the phones they turned alerts on (push_subscriptions); staff never get it (rule 4)
-- and it never carries a phone number: first names, services and times only. Each phone can switch
-- it off on its own (remind_tomorrow, on by default). One per business per day: the sender records
-- it in tomorrow_reminders_sent first, so a second call the same evening sends nothing.
-- WhatsApp reminders for owners come later, once Meta approves the template.

alter table public.push_subscriptions add column remind_tomorrow boolean not null default true;

create table public.tomorrow_reminders_sent (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (business_id, day)
);
alter table public.tomorrow_reminders_sent enable row level security;
revoke all on public.tomorrow_reminders_sent from anon, authenticated;

-- The switch for this phone (Settings → Your account). Only the caller's own phone, and only while
-- they still own the business it's saved for.
create function public.set_tomorrow_reminder(p_endpoint text, p_on boolean) returns boolean
language sql security definer set search_path = '' as $$
  with changed as (
    update public.push_subscriptions s set remind_tomorrow = coalesce(p_on, true)
    where s.endpoint = p_endpoint and s.user_id = auth.uid()
      and exists (select 1 from public.business_members m where m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner')
    returning 1)
  select exists (select 1 from changed);
$$;

-- Whether this phone gets tomorrow's reminder (false when it has no alerts at all).
create function public.tomorrow_reminder_on(p_endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select remind_tomorrow from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()), false);
$$;

revoke all on function public.set_tomorrow_reminder(text, boolean), public.tomorrow_reminder_on(text) from public, anon;
grant execute on function public.set_tomorrow_reminder(text, boolean), public.tomorrow_reminder_on(text) to authenticated;

-- The evening send. Server only (service role). One row per business with bookings tomorrow (WAT)
-- and at least one owner's phone with the reminder on: tomorrow's date, how many, and each booking's
-- first name, service and time in order (never the number). Held (unpaid) bookings, cancelled and
-- no-shows don't count. Not for suspended or demo businesses. p_again (development's "send it now")
-- includes businesses already sent today.
create function public.tomorrow_reminders(p_again boolean default false) returns table (business_id uuid, business_name text, day date, total int, bookings jsonb, subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with tomorrow as (select (now() at time zone 'Africa/Lagos')::date + 1 d),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
    where s.remind_tomorrow
    group by s.business_id
  ),
  booked as (
    select k.business_id, count(*)::int total,
           jsonb_agg(jsonb_build_object('first_name', k.first_name, 'service', k.service_name, 'starts_at', k.starts_at) order by k.starts_at, k.created_at) list
    from public.bookings k, tomorrow t
    where k.status = 'booked'
      and k.starts_at >= (t.d::timestamp at time zone 'Africa/Lagos')
      and k.starts_at < ((t.d + 1)::timestamp at time zone 'Africa/Lagos')
    group by k.business_id
  )
  select b.id, b.name, t.d, k.total, k.list, p.subs
  from booked k
  join public.businesses b on b.id = k.business_id and not b.suspended and not b.is_demo
  join phones p on p.business_id = b.id
  cross join tomorrow t
  where coalesce(p_again, false)
     or not exists (select 1 from public.tomorrow_reminders_sent r where r.business_id = b.id and r.day = t.d);
$$;

-- Records the send before it goes; false when it already went (so two calls never send twice).
create function public.tomorrow_reminder_sent(p_business uuid, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.tomorrow_reminders_sent (business_id, day) values (p_business, p_day) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.tomorrow_reminders(boolean), public.tomorrow_reminder_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.tomorrow_reminders(boolean), public.tomorrow_reminder_sent(uuid, date) to service_role;

-- The schedule: /api/cron/reminders at 18:00 WAT (17:00 UTC). Same Vault values as the other jobs.
create or replace function private.run_tikka_cron(p_path text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  site text := (select decrypted_secret from vault.decrypted_secrets where name = 'tikka_site_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'tikka_cron_secret');
begin
  if site is null or secret is null or p_path not in ('/api/cron/outbound', '/api/cron/daily', '/api/cron/money', '/api/cron/reminders') then
    return null;
  end if;
  return net.http_get(
    url := rtrim(site, '/') || p_path,
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 120000
  );
end;
$$;

revoke all on function private.run_tikka_cron(text) from public, anon, authenticated;

select cron.schedule('tikka-reminders', '0 17 * * *', $$select private.run_tikka_cron('/api/cron/reminders')$$);
