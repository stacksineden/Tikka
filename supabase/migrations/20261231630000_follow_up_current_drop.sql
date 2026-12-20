-- Follow up chases only the current drop's claimers (decided 20 Dec 2026: an owner messaged a long
-- list of people who claimed in earlier drops). The current drop is the one that started last (the
-- live one, else the last to end; drafts and drops not open yet never count), as `currentDropId()` in
-- lib/follow-up.ts. Claimers from earlier drops are followed up for their other reasons (due back,
-- haven't been back, …) in the app. Next-visit Tikkas (kind 'bounce_back') belong to the customer's
-- own visit, so they still count whatever drop they came from.
-- Everything else as in 20261231360000_follow_up.sql.
create or replace function public.follow_up_nudges(p_again boolean default false) returns table (business_id uuid, business_name text, day date, names text[], subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with d as (
    select (now() at time zone 'Africa/Lagos')::date d,
           ((now() at time zone 'Africa/Lagos')::date::timestamp at time zone 'Africa/Lagos') day_start
  ),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
    where s.remind_follow_up
    group by s.business_id
  ),
  cur as (
    select distinct on (x.business_id) x.business_id, x.id drop_id
    from public.drops x
    where x.status <> 'draft' and x.starts_at <= now()
    order by x.business_id, x.starts_at desc
  ),
  waiting as (
    select dr.business_id, c.phone, c.first_name, c.claimed_at
    from public.claims c join public.drops dr on dr.id = c.drop_id cross join d
    left join cur on cur.business_id = dr.business_id
    where c.redeemed_at is null and c.expires_at > now()
      and (c.kind <> 'drop' or c.drop_id = cur.drop_id)
      and (
      (c.kind = 'drop' and c.claimed_at >= d.day_start
        and not exists (select 1 from public.follow_up_marks m where m.business_id = dr.business_id and m.phone = c.phone and m.kind = 'claimed' and m.ref = c.id::text))
      or (c.expires_at < d.day_start + interval '2 days' and c.expires_at >= d.day_start + interval '1 day'
        and not exists (select 1 from public.follow_up_marks m where m.business_id = dr.business_id and m.phone = c.phone and m.kind = 'expiring' and m.ref = c.id::text))
      or (c.kind = 'bounce_back' and c.claimed_at < now() - interval '7 days'
        and not exists (select 1 from public.bookings k where k.claim_id = c.id and k.status in ('booked', 'held', 'arrived'))
        and not exists (select 1 from public.follow_up_marks m where m.business_id = dr.business_id and m.phone = c.phone and m.kind = 'next_visit' and m.ref = c.id::text)))
  ),
  per as (
    select w.business_id, array_agg(w.first_name order by w.claimed_at desc) names
    from (select distinct on (business_id, phone) * from waiting order by business_id, phone, claimed_at desc) w
    group by w.business_id
  )
  select b.id, b.name, d.d, per.names, p.subs
  from phones p
  join per on per.business_id = p.business_id
  join public.businesses b on b.id = p.business_id and not b.suspended and not b.is_demo
  cross join d
  where coalesce(p_again, false)
     or not exists (select 1 from public.follow_up_nudges_sent r where r.business_id = b.id and r.day = d.d);
$$;
revoke all on function public.follow_up_nudges(boolean) from public, anon, authenticated;
grant execute on function public.follow_up_nudges(boolean) to service_role;
