-- The morning brief (19 Dec 2026; the business manager, docs/PLAN_2027.md): at 07:00 WAT each owner
-- with alerts on gets one web push about the day ahead: today's appointments (how many, who's
-- first), money owed from earlier days, payments to check, then "Tap to see your things to do",
-- which opens Today (components/today/ThingsToDo.tsx). A quiet day gets a nudge to share their page.
-- Spark writes this later from the same facts.
--
-- Same rules as the 1pm check-in: owners only, by the phones they turned alerts on (never staff,
-- rule 4), never a phone number (first names, services and times only), its own switch per phone
-- (remind_morning, on by default), once per business per day (recorded before it goes).

alter table public.push_subscriptions add column remind_morning boolean not null default true;

create table public.morning_briefs_sent (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (business_id, day)
);
alter table public.morning_briefs_sent enable row level security;
revoke all on public.morning_briefs_sent from anon, authenticated;

-- The switch for this phone (Settings → Your account). Only the caller's own phone, while they own the business.
create function public.set_morning_brief(p_endpoint text, p_on boolean) returns boolean
language sql security definer set search_path = '' as $$
  with changed as (
    update public.push_subscriptions s set remind_morning = coalesce(p_on, true)
    where s.endpoint = p_endpoint and s.user_id = auth.uid()
      and exists (select 1 from public.business_members m where m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner')
    returning 1)
  select exists (select 1 from changed);
$$;

-- Whether this phone gets the morning brief (false when it has no alerts at all).
create function public.morning_brief_on(p_endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select remind_morning from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()), false);
$$;

revoke all on function public.set_morning_brief(text, boolean), public.morning_brief_on(text) from public, anon;
grant execute on function public.set_morning_brief(text, boolean), public.morning_brief_on(text) to authenticated;

-- The 07:00 send. Server only (service role). One row per business with at least one owner's phone
-- with the brief on: today's appointments in time order (booked or arrived; held, cancelled and
-- no-shows left out) with first name, service and time; what's owed from sales before today (how
-- many and how much, as Today's "People who owe you" counts it: total less payments); transfers
-- customers say they sent, waiting for the owner (as waiting_transfers() lists them). Never a number. Not for suspended or demo
-- businesses. p_again (development's "send it now") includes businesses already sent today.
create function public.morning_briefs(p_again boolean default false)
returns table (business_id uuid, business_name text, day date, today jsonb, owed_count int, owed_kobo bigint, to_check int, subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with d as (
    select (now() at time zone 'Africa/Lagos')::date d,
           ((now() at time zone 'Africa/Lagos')::date::timestamp at time zone 'Africa/Lagos') day_start
  ),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
    where s.remind_morning
    group by s.business_id
  ),
  owed as (
    select s.business_id, count(*)::int n, sum(s.total_kobo - coalesce(p.paid, 0))::bigint kobo
    from public.sales s
    cross join d
    left join lateral (select sum(sp.kobo) paid from public.sale_payments sp where sp.sale_id = s.id) p on true
    where s.at < d.day_start and s.total_kobo > coalesce(p.paid, 0)
    group by s.business_id
  )
  select b.id, b.name, d.d,
    coalesce((
      select jsonb_agg(jsonb_build_object('first_name', k.first_name, 'service', k.service_name, 'starts_at', k.starts_at) order by k.starts_at, k.created_at)
      from public.bookings k
      where k.business_id = b.id and k.status in ('booked', 'arrived')
        and k.starts_at >= d.day_start and k.starts_at < d.day_start + interval '1 day'), '[]'::jsonb),
    coalesce(o.n, 0),
    coalesce(o.kobo, 0),
    ((select count(*) from public.bookings k where k.business_id = b.id and k.pay_by = 'transfer' and k.status = 'held' and k.refund_done_at is null
        and k.transfer_sent_at is not null and k.transfer_answer is null)
     + (select count(*) from public.pay_links l where l.business_id = b.id and l.pay_by = 'transfer' and l.status = 'open'
        and l.transfer_sent_at is not null and l.transfer_answer is null))::int,
    p.subs
  from phones p
  join public.businesses b on b.id = p.business_id and not b.suspended and not b.is_demo
  cross join d
  left join owed o on o.business_id = b.id
  where coalesce(p_again, false)
     or not exists (select 1 from public.morning_briefs_sent r where r.business_id = b.id and r.day = d.d);
$$;

-- Records the send before it goes; false when it already went (so two calls never send twice).
create function public.morning_brief_sent(p_business uuid, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.morning_briefs_sent (business_id, day) values (p_business, p_day) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.morning_briefs(boolean), public.morning_brief_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.morning_briefs(boolean), public.morning_brief_sent(uuid, date) to service_role;

-- The schedule: /api/cron/reminders also runs at 07:00 WAT (the brief), with 13:00 (the check-in)
-- and 18:00 (tomorrow's appointments); the route sends whichever is due. Same job, same Vault values.
select cron.schedule('tikka-reminders', '0 6,12,17 * * *', $$select private.run_tikka_cron('/api/cron/reminders')$$);
