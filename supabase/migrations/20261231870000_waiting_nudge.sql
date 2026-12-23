-- The assistant's nudge (23 Dec 2026): owners use Tikka but put off what their assistant finds
-- ("I'll do that later"). When something that matters has waited since at least yesterday, they get
-- one web push in the assistant's name: "Ayo · 3 things are waiting for you". It goes INSTEAD of
-- that day's 1pm check-in, never on top of it, at most once every 3 days, and only when something is
-- really waiting. The words are in lib/waiting-nudge.ts.
--
-- What counts (the urgent things from Things to do, not setup or ideas):
--   * transfers customers say they sent, not answered since before today;
--   * people who asked for a quote before today and have had no answer;
--   * people who didn't finish booking (before today, last 7 days), not messaged;
--   * balances from at least 2 days ago, with a number to remind, no payment link waiting and no
--     reminder in the last 3 days.
-- Same rules as the check-in: owners' phones only (never staff, rule 4), never a phone number, and
-- the check-in's own switch (remind_midday) covers it.

create table public.waiting_nudges_sent (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now()
);
alter table public.waiting_nudges_sent enable row level security;
revoke all on public.waiting_nudges_sent from anon, authenticated;

-- One row per business with something waiting. Server only. First names only, one per kind (shown
-- when it's the only one). p_again (development's "send it now") ignores what was already sent.
create function public.waiting_nudges(p_again boolean default false)
returns table (business_id uuid, business_name text, assistant_name text, day date, to_check int, quotes int, quote_name text, starts int, start_name text, owed int, owed_kobo bigint, owed_name text, subscriptions jsonb)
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
  ),
  biz as (
    select b.id, b.name, b.assistant_name, p.subs, d.d, d.day_start
    from phones p
    join public.businesses b on b.id = p.business_id and not b.suspended and not b.is_demo
    cross join d
    where coalesce(p_again, false)
       or (not exists (select 1 from public.waiting_nudges_sent w where w.business_id = b.id and w.day > d.d - 3)
           and not exists (select 1 from public.midday_checkins_sent c where c.business_id = b.id and c.day = d.d))
  ),
  found as (
    select b.*,
      ((select count(*) from public.bookings k where k.business_id = b.id and k.pay_by = 'transfer' and k.status = 'held' and k.refund_done_at is null
          and k.transfer_sent_at < b.day_start and k.transfer_answer is null)
       + (select count(*) from public.pay_links l where l.business_id = b.id and l.pay_by = 'transfer' and l.status = 'open'
          and l.transfer_sent_at < b.day_start and l.transfer_answer is null))::int to_check,
      q.n quotes, q.who quote_name, s.n starts, s.who start_name, o.n owed, o.kobo owed_kobo, o.who owed_name
    from biz b
    cross join lateral (
      select count(*)::int n, min(r.first_name) who
      from public.quote_requests r
      where r.business_id = b.id and r.closed_at is null and r.created_at < b.day_start and r.created_at > now() - interval '60 days') q
    cross join lateral (
      select count(*)::int n, min(x.first_name) who
      from public.booking_starts x
      where x.business_id = b.id and x.started_at < b.day_start and x.started_at > now() - interval '7 days'
        and private.booking_start_open(x.business_id, x.phone, x.started_at)
        and not exists (select 1 from public.follow_up_marks f where f.business_id = b.id and f.phone = x.phone and f.kind = 'started' and f.ref = x.id::text)
        -- "Didn't finish paying" shows these.
        and not exists (select 1 from public.bookings k where k.business_id = b.id and k.phone = x.phone and k.status = 'held' and k.source = 'page'
                        and k.created_at >= x.started_at and k.created_at > now() - interval '3 days')) s
    cross join lateral (
      select count(distinct z.phone)::int n, coalesce(sum(z.owed), 0)::bigint kobo, min(z.who) who
      from (
        select a.phone, a.total_kobo - coalesce((select sum(sp.kobo) from public.sale_payments sp where sp.sale_id = a.id), 0) owed,
               coalesce((select n.name from public.client_notes n where n.business_id = a.business_id and n.phone = a.phone), a.name) who
        from public.sales a
        where a.business_id = b.id and a.phone is not null and a.at < b.day_start - interval '1 day'
          and not exists (select 1 from public.pay_links l where l.sale_id = a.id and l.status = 'open')
          and not exists (select 1 from public.job_marks j where j.business_id = b.id and j.kind = 'owed' and j.ref = a.id::text and j.done_at > now() - interval '3 days')
      ) z where z.owed > 0) o
  )
  select f.id, f.name, f.assistant_name, f.d, f.to_check, f.quotes, f.quote_name, f.starts, f.start_name, f.owed, f.owed_kobo, f.owed_name, f.subs
  from found f
  where f.to_check + f.quotes + f.starts + f.owed > 0;
$$;

-- Records it before it goes, and takes the place of today's 1pm check-in. False when either already
-- went, or a nudge went in the last 3 days (so two calls never send twice).
create function public.waiting_nudge_sent(p_business uuid, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.waiting_nudges_sent as w (business_id, day) values (p_business, p_day)
  on conflict (business_id) do update set day = excluded.day, sent_at = now() where w.day <= excluded.day - 3;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  insert into public.midday_checkins_sent (business_id, day) values (p_business, p_day) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.waiting_nudges(boolean), public.waiting_nudge_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.waiting_nudges(boolean), public.waiting_nudge_sent(uuid, date) to service_role;
