-- "Your December report is ready" (23 Dec 2026, Tikka Plus phase 2 step 5; rules in
-- lib/month-report.ts): once a month, on the 1st at 13:00 WAT (the 2nd and 3rd catch a missed one),
-- owners with alerts on get one web push about the month just finished. Tikka Plus opens the full
-- report, Free its one line. No amounts, names or numbers: it shows on a lock screen. Businesses that
-- recorded nothing that month get none. Also Things to do's "Your December report is ready" job.

create table public.month_reports_sent (
  business_id uuid not null references public.businesses (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  sent_at timestamptz not null default now(),
  primary key (business_id, month)
);
alter table public.month_reports_sent enable row level security;
revoke all on public.month_reports_sent from anon, authenticated;

-- Server only. One row per business with an owner's phone (never staff, rule 4) that recorded
-- something in the month before p_today (WAT): a payment, a deposit, a cost, someone who came in.
create function public.month_report_alerts(p_today date default null, p_again boolean default false)
returns table (business_id uuid, business_name text, month date, plus boolean, subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with m as (
    select (date_trunc('month', x.today::timestamp) - interval '1 month')::date as month,
           (date_trunc('month', x.today::timestamp) - interval '1 month') at time zone 'Africa/Lagos' as t0,
           date_trunc('month', x.today::timestamp) at time zone 'Africa/Lagos' as t1
    from (select coalesce(p_today, (now() at time zone 'Africa/Lagos')::date) as today) x
  ),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members bm on bm.business_id = s.business_id and bm.user_id = s.user_id and bm.role = 'owner'
    group by s.business_id
  )
  select b.id, b.name, m.month, coalesce(b.plus_until > now(), false), p.subs
  from phones p
  join public.businesses b on b.id = p.business_id and not b.suspended and not b.is_demo
  cross join m
  where (coalesce(p_again, false) or not exists (select 1 from public.month_reports_sent r where r.business_id = b.id and r.month = m.month))
    and (
      exists (select 1 from public.sale_payments sp where sp.business_id = b.id and sp.at >= m.t0 and sp.at < m.t1)
      or exists (select 1 from public.bookings k where k.business_id = b.id and k.deposit_paid_at >= m.t0 and k.deposit_paid_at < m.t1)
      or exists (select 1 from public.bookings k where k.business_id = b.id and k.status = 'arrived' and k.starts_at >= m.t0 and k.starts_at < m.t1)
      or exists (select 1 from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = b.id and c.redeemed_at >= m.t0 and c.redeemed_at < m.t1)
      or exists (select 1 from public.expenses e where e.business_id = b.id and e.at >= m.t0 and e.at < m.t1)
    );
$$;

-- Records the send before it goes; false when it already went.
create function public.month_report_sent(p_business uuid, p_month date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.month_reports_sent (business_id, month) values (p_business, p_month) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.month_report_alerts(date, boolean), public.month_report_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.month_report_alerts(date, boolean), public.month_report_sent(uuid, date) to service_role;

-- Things to do: opening the report takes the job off (ref: the month, "2026-12").
alter table public.job_marks drop constraint job_marks_kind_check;
alter table public.job_marks add constraint job_marks_kind_check check (kind in ('owed', 'tomorrow', 'quiet', 'status', 'setup', 'report'));

create or replace function public.mark_job(p_business uuid, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('owed', 'tomorrow', 'quiet', 'status', 'setup', 'report') or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.job_marks (business_id, kind, ref, skipped)
  values (p_business, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, kind, ref) do update set skipped = excluded.skipped, done_at = now();
  return true;
end;
$$;
