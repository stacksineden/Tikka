-- Visits to a business's own page (30 Nov 2026): how many people opened usetikka.com/{slug}, so the
-- owner sees their website is working and keeps sharing it. One visit per visitor per day (WAT),
-- counted by a small beacon the page sends after it loads (so link previews and most bots don't
-- count), never the business's own team. Only the owner reads the numbers; no visitor is ever
-- identifiable: the visitor id is hashed on the server before it gets here.

create table public.page_visits (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day date not null,
  visitor_hash text not null check (char_length(visitor_hash) between 8 and 64),
  -- Where they came from, as the page tells it: instagram, whatsapp, tiktok, facebook, google, card,
  -- poster, tikka (Tikka's own search and listing), other or direct.
  source text not null default 'direct' check (source in ('instagram', 'whatsapp', 'tiktok', 'facebook', 'google', 'card', 'poster', 'tikka', 'other', 'direct')),
  first_at timestamptz not null default now(),
  primary key (business_id, day, visitor_hash)
);
create index page_visits_business_day on public.page_visits (business_id, day);

alter table public.page_visits enable row level security;
revoke all on public.page_visits from anon, authenticated;

-- The beacon (/api/page-view): one row per visitor per business per day; repeats are ignored.
-- Server only. A suspended or demo business isn't counted.
create function public.record_page_visit(p_business uuid, p_visitor_hash text, p_source text default 'direct') returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_source text := case when p_source in ('instagram', 'whatsapp', 'tiktok', 'facebook', 'google', 'card', 'poster', 'tikka', 'other', 'direct') then p_source else 'other' end;
  n int;
begin
  if p_visitor_hash is null or char_length(p_visitor_hash) not between 8 and 64 then
    return false;
  end if;
  if not exists (select 1 from public.businesses where id = p_business and not suspended and not is_demo) then
    return false;
  end if;
  insert into public.page_visits (business_id, day, visitor_hash, source)
  values (p_business, (now() at time zone 'Africa/Lagos')::date, p_visitor_hash, v_source)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- The owner's numbers on Your page: today, this week and the one before, the last 30 days, a
-- day-by-day line for 14 days and where the last 30 days' visits came from. Owners only.
create function public.page_visit_stats(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees page visits' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'today', (select count(*) from public.page_visits where business_id = p_business and day = today),
    'week', (select count(*) from public.page_visits where business_id = p_business and day > today - 7),
    'prev_week', (select count(*) from public.page_visits where business_id = p_business and day > today - 14 and day <= today - 7),
    'month', (select count(*) from public.page_visits where business_id = p_business and day > today - 30),
    'total', (select count(*) from public.page_visits where business_id = p_business),
    'days', (select jsonb_agg(jsonb_build_object('day', g.d::date, 'visits', coalesce(v.n, 0)) order by g.d::date)
             from generate_series(today - 13, today, interval '1 day') g(d)
             left join (select day, count(*) n from public.page_visits where business_id = p_business and day > today - 14 group by day) v on v.day = g.d::date),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'visits', n) order by n desc)
                from (select source, count(*) n from public.page_visits where business_id = p_business and day > today - 30 group by source) s), '[]'::jsonb));
end;
$$;

-- The weekly "Your page had X visits" push (Monday, from the daily job): every business with an
-- owner's phone turned on for alerts and at least one visit in the last 7 days. Server only.
create function public.page_visit_digest() returns table (business_id uuid, business_name text, slug text, week int, prev_week int, subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Africa/Lagos')::date d),
  counts as (
    select v.business_id,
           count(*) filter (where v.day > t.d - 7)::int week,
           count(*) filter (where v.day > t.d - 14 and v.day <= t.d - 7)::int prev_week
    from public.page_visits v, today t
    where v.day > t.d - 14
    group by v.business_id
  )
  select b.id, b.name, b.slug, c.week, c.prev_week,
         (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
          from public.push_subscriptions s
          join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
          where s.business_id = b.id)
  from counts c
  join public.businesses b on b.id = c.business_id and not b.suspended and not b.is_demo
  where c.week > 0
    and exists (select 1 from public.push_subscriptions s
                join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
                where s.business_id = b.id);
$$;

revoke all on function public.record_page_visit(uuid, text, text), public.page_visit_digest() from public, anon, authenticated;
grant execute on function public.record_page_visit(uuid, text, text), public.page_visit_digest() to service_role;
revoke all on function public.page_visit_stats(uuid) from public, anon;
grant execute on function public.page_visit_stats(uuid) to authenticated;
