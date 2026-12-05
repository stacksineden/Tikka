-- "Your Tikka Plus ends soon" (docs/PLAN_DEC_2026.md, Step 7): a web push to the owners' phones
-- 3 days before Plus ends and on its last day, from the daily job (/api/cron/daily, 8:00 WAT).
-- Once per business per kind per Plus end date. Words in lib/plus-reminder.ts.

create table public.plus_reminders_sent (
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('three_days', 'last_day')),
  plus_until timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (business_id, kind, plus_until)
);
alter table public.plus_reminders_sent enable row level security;

-- Businesses whose Plus ends in 3 days or today (WAT), with the owners' phones (server only).
create function public.plus_reminders() returns table (business_id uuid, business_name text, kind text, plus_until timestamptz, drops_left int, subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Africa/Lagos')::date d),
  due as (
    select b.id, b.name, b.plus_until,
           case ((b.plus_until at time zone 'Africa/Lagos')::date - t.d) when 3 then 'three_days' when 0 then 'last_day' end as kind
    from public.businesses b, today t
    where b.plus_until > now() and not b.suspended and not b.is_demo
  ),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
    group by s.business_id
  )
  select d.id, d.name, d.kind, d.plus_until,
         (select count(*)::int from public.drop_vouchers v where v.business_id = d.id and v.source = 'plus' and v.used_by_drop_id is null and v.expires_at > now()),
         p.subs
  from due d join phones p on p.business_id = d.id
  where d.kind is not null
    and not exists (select 1 from public.plus_reminders_sent r where r.business_id = d.id and r.kind = d.kind and r.plus_until = d.plus_until);
$$;

-- Records the send before it goes; false when it already went.
create function public.plus_reminder_sent(p_business uuid, p_kind text, p_until timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.plus_reminders_sent (business_id, kind, plus_until) values (p_business, p_kind, p_until);
  return true;
exception when unique_violation then
  return false;
end;
$$;

revoke all on function public.plus_reminders(), public.plus_reminder_sent(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.plus_reminders(), public.plus_reminder_sent(uuid, text, timestamptz) to service_role;
