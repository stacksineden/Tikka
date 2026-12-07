-- The homepage's totals add up (7 Dec 2026). Before, "Paid on bookings" and "Brought in by drops"
-- overlapped (a booking made with a Tikka counted in both), and a payment link for a Tikka that was
-- also used as a booking deposit counted twice inside the drop number. Now every payment is counted
-- once, as drop money or as other money, and the two make the total:
-- * drop_kobo: bills typed at the counter for used Tikkas, payment links for a Tikka, and money paid
--   on bookings made with a Tikka (their deposit and their sale's payments).
-- * other_kobo: every other deposit, sale payment and paid payment link.
-- * total_kobo = drop_kobo + other_kobo.
-- Same rules as get_ledger(): a payment link used as a deposit counts as the deposit (its own sale is
-- left out), test-mode deposits and links never count, and old paid links without a sale are read
-- from pay_links.
-- Tikka's own businesses (businesses.internal, Tikka studio) are left out of every total.
-- platform_stats() keeps every key it returned before (booking_kobo now also leaves out internal ones).

alter table public.businesses add column internal boolean not null default false;
comment on column public.businesses.internal is 'Tikka''s own business (Tikka studio): left out of platform totals.';
update public.businesses set internal = true where slug = 'tikkastudio';

create or replace function public.platform_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  with real_b as (select id, name, city from public.businesses where not is_demo and not suspended and not internal),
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
  ),
  dep_links as (select b.deposit_pay_link as id from public.bookings b join real_b r on r.id = b.business_id where b.deposit_pay_link is not null),
  -- Every payment once: (kobo, is it drop money).
  money as (
    -- Deposits on bookings that weren't cancelled.
    select b.deposit_paid_kobo as kobo,
      (b.claim_id is not null or exists (select 1 from public.pay_links l where l.id = b.deposit_pay_link and l.claim_id is not null)) as is_drop
    from public.bookings b join real_b r on r.id = b.business_id
    where b.status not in ('held', 'cancelled') and b.deposit_mode is distinct from 'test' and coalesce(b.deposit_paid_kobo, 0) > 0
    union all
    -- Payments on sales: cash, transfer, card and payment links.
    select sp.kobo,
      (exists (select 1 from public.bookings k where k.id = s.booking_id and k.claim_id is not null)
       or exists (select 1 from public.pay_links l where l.sale_id = s.id and l.claim_id is not null))
    from public.sale_payments sp
    join public.sales s on s.id = sp.sale_id
    join real_b r on r.id = s.business_id
    where not exists (select 1 from public.pay_links l join dep_links d on d.id = l.id where l.sale_id = s.id)
      and not (sp.method = 'pay_link' and exists (select 1 from public.pay_links l where l.sale_id = s.id and l.paystack_mode = 'test'))
    union all
    -- Paid payment links from before links made sales.
    select l.paid_kobo, l.claim_id is not null
    from public.pay_links l join real_b r on r.id = l.business_id
    where l.status = 'paid' and l.paystack_mode = 'live' and l.sale_id is null and coalesce(l.paid_kobo, 0) > 0
      and not exists (select 1 from dep_links d where d.id = l.id)
    union all
    -- Bills typed at the counter for used Tikkas.
    select bill_amount_kobo, true from real_c where redeemed_at is not null and coalesce(bill_amount_kobo, 0) > 0
  )
  select jsonb_build_object(
    'businesses', (select count(*) from real_b),
    'drops_live', (select count(*) from real_d where status = 'published' and now() between starts_at and ends_at),
    'tikkas_claimed', (select count(*) from real_c),
    'recorded_sales_kobo', (select coalesce(sum(bill_amount_kobo), 0) from real_c where redeemed_at is not null),
    'bookings', (select count(*) from bk),
    'booking_kobo', (select coalesce(sum(kobo), 0) from bk_money),
    'drop_kobo', (select coalesce(sum(kobo), 0) from money where is_drop),
    'other_kobo', (select coalesce(sum(kobo), 0) from money where not is_drop),
    'total_kobo', (select coalesce(sum(kobo), 0) from money),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'city', x.city, 'tier', x.tier, 'business_name', x.name, 'at', x.claimed_at) order by x.claimed_at desc)
      from (select * from real_c where claimed_at > now() - interval '1 day' order by claimed_at desc limit 12) x), '[]')
  );
$$;
grant execute on function public.platform_stats() to anon, authenticated;
