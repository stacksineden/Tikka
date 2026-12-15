-- The marketplace's "just claimed" ticker with real claims (15 Dec 2026). It was switched off on
-- 5 Dec because it made up times and tiers from each drop's hourly count (docs/PLAN_DEC_2026.md,
-- Step 14). This gives the latest real claims instead: the tier, the business and its place, and
-- the minute it happened. Never the person (rule 4: anonymous visitors never see claimers'
-- details), never the claim's id, code or reward. The same drops as marketplace_drops(): published,
-- shown on the marketplace, not ended, never a demo or suspended business.

create function public.market_recent_claims(p_limit int default 24) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t order by t.claimed_at desc, t.id), '[]')
  from (
    select
      md5(c.id::text) as id,
      case r.tier when 'legendary' then 'legendary' when 'rare' then 'rare' else 'thank_you' end as tier,
      b.name as business_name, b.slug as business_slug, d.slug as drop_slug, b.area, b.city,
      date_trunc('minute', c.claimed_at) as claimed_at
    from public.claims c
    join public.cards k on k.id = c.card_id
    join public.rewards r on r.id = k.reward_id
    join public.drops d on d.id = c.drop_id
    join public.businesses b on b.id = d.business_id
    where c.kind = 'drop' and c.claimed_at > now() - interval '24 hours'
      and d.status = 'published' and d.show_in_marketplace and d.ends_at > now()
      and not b.suspended and not b.is_demo
    order by c.claimed_at desc
    limit least(greatest(coalesce(p_limit, 24), 1), 50)
  ) t;
$$;

revoke all on function public.market_recent_claims(int) from public;
grant execute on function public.market_recent_claims(int) to anon, authenticated;
