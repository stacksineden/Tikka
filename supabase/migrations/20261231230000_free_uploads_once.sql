-- The free photos are uploads, once (decided 8 Dec 2026).
--
-- Before: the free page held 20 photos and videos, so removing one gave room back, and when Tikka Plus
-- ended an owner could remove photos and upload again, forever. Every upload is a stored file Tikka
-- pays for. Now:
-- * Without Plus, a business gets 20 free uploads in all, ever. Removing one never gives it back:
--   uploads are counted in portfolio_adds, which only ever grows. Uploads from before portfolio_adds
--   existed count as what's on the page now.
-- * Founding members, season packs and paid drops (private.open_without_plus()) keep their room for 60
--   on the page, as before: few businesses have it and none can buy it any more.
-- * Tikka Plus is how to add more: each month of Plus gives 60 new uploads (or what's left of the
--   free ones, if that's more), up to 300 on the page, as before.
-- * When Plus ends nothing is hidden or deleted, and there are no free uploads to go back to once
--   they're used: adding more needs Plus again.
-- portfolio_room() keeps every key it returned and adds `allowance` (20 free uploads, or the room for
-- 60) and `used` (how much of it is gone). `items` is still the most the page can hold right now.

create or replace function private.portfolio_room(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  n int;
  open60 boolean := private.open_without_plus(p_business);
  base int := case when open60 then 60 else 20 end;
  start timestamptz := private.plus_month_start(p_business);
  ever int;
  free_left int;
  cap int;
  added int := 0;
begin
  select count(*) into n from public.business_portfolio where business_id = p_business;
  select greatest(count(*)::int, n) into ever from public.portfolio_adds where business_id = p_business;
  -- The free 20 are uploads, once; the room for 60 is what the page holds.
  free_left := case when open60 then 0 else greatest(0, 20 - ever) end;
  cap := case when open60 then 60 else 0 end;
  if start is null then
    return jsonb_build_object('items', greatest(cap, n + free_left), 'videos', case when open60 then 8 else 3 end, 'plus', false,
      'allowance', base, 'used', case when open60 then least(n, 60) else least(ever, 20) end);
  end if;
  select count(*) into added from public.portfolio_adds where business_id = p_business and at >= start;
  return jsonb_build_object(
    'items', least(300, greatest(cap, n + greatest(0, 60 - added, free_left))),
    'videos', 8, 'plus', true, 'added', added, 'per_month', 60, 'max', 300,
    'month_ends', start + interval '30 days',
    'allowance', base, 'used', case when open60 then least(n, 60) else least(ever, 20) end);
end;
$$;

create or replace function private.portfolio_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  room jsonb;
  n int;
  v int;
begin
  perform 1 from public.businesses where id = new.business_id for update;
  room := private.portfolio_room(new.business_id);
  select count(*), count(*) filter (where kind = 'video') into n, v from public.business_portfolio where business_id = new.business_id;
  if n >= (room ->> 'items')::int then
    if n >= 300 then
      raise exception 'Up to 300 photos and videos on your page' using errcode = 'check_violation';
    end if;
    if (room ->> 'plus')::boolean then
      raise exception 'Up to 60 new photos and videos each month of Plus' using errcode = 'check_violation';
    end if;
    if (room ->> 'allowance')::int = 60 then
      raise exception 'Up to 60 photos and videos on your page' using errcode = 'check_violation';
    end if;
    raise exception 'You''ve used your 20 free uploads. Get Tikka Plus to add more' using errcode = 'check_violation';
  end if;
  if new.kind = 'video' and v >= (room ->> 'videos')::int then
    raise exception 'Up to % videos', (room ->> 'videos')::int using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
