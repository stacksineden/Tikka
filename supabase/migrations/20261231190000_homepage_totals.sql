-- The homepage's live totals (5 Dec 2026): "so far on Tikka", for real businesses only (never demo or
-- suspended ones), counts and sums only, never a name or number.
-- * bookings: customers' and owners' bookings that weren't cancelled (unpaid holds left out).
-- * booking_kobo: paid on those bookings: deposits (not Paystack test ones) and what was paid on each
--   booking's sale.
-- * drop_kobo: what drops brought in: bills typed at the counter for used Tikkas, live payment links
--   paid for a Tikka, and money paid on bookings made with a Tikka.
-- platform_stats() keeps everything it returned before.

create or replace function public.platform_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  with real_b as (select id, name, city from public.businesses where not is_demo and not suspended),
  real_d as (select d.* from public.drops d join real_b b on b.id = d.business_id where d.status in ('published', 'ended_early')),
  real_c as (
    select c.claimed_at, c.redeemed_at, c.bill_amount_kobo, coalesce(r.tier, 'common') as tier, b.name, b.city, c.id
    from public.claims c
    join real_d d on d.id = c.drop_id
    join real_b b on b.id = d.business_id
    left join public.cards k on k.id = c.card_id
    left join public.rewards r on r.id = k.reward_id
    where c.kind = 'drop'
  ),
  bk as (select b.id, b.claim_id, b.deposit_mode, b.deposit_paid_kobo from public.bookings b join real_b r on r.id = b.business_id where b.status not in ('held', 'cancelled')),
  bk_money as (
    select b.id, b.claim_id,
      case when b.deposit_mode = 'test' then 0 else coalesce(b.deposit_paid_kobo, 0) end
      + coalesce((select sum(sp.kobo) from public.sales s join public.sale_payments sp on sp.sale_id = s.id where s.booking_id = b.id), 0) as kobo
    from bk b
  )
  select jsonb_build_object(
    'businesses', (select count(*) from real_b),
    'drops_live', (select count(*) from real_d where status = 'published' and now() between starts_at and ends_at),
    'tikkas_claimed', (select count(*) from real_c),
    'recorded_sales_kobo', (select coalesce(sum(bill_amount_kobo), 0) from real_c where redeemed_at is not null),
    'bookings', (select count(*) from bk),
    'booking_kobo', (select coalesce(sum(kobo), 0) from bk_money),
    'drop_kobo',
      (select coalesce(sum(bill_amount_kobo), 0) from real_c where redeemed_at is not null)
      + (select coalesce(sum(p.paid_kobo), 0) from public.pay_links p join real_c c on c.id = p.claim_id where p.status = 'paid' and p.paystack_mode = 'live')
      + (select coalesce(sum(kobo), 0) from bk_money where claim_id is not null),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'city', x.city, 'tier', x.tier, 'business_name', x.name, 'at', x.claimed_at) order by x.claimed_at desc)
      from (select * from real_c where claimed_at > now() - interval '1 day' order by claimed_at desc limit 12) x), '[]')
  );
$$;
grant execute on function public.platform_stats() to anon, authenticated;
