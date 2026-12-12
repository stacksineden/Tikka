-- Removes one test drop and everything it made, so the business can run it again as new.
-- For Tikka studio's "first-job-on-us-almost" (11 Dec 2026). Run in the Supabase SQL editor (live).
--
-- STEP 1: run only the PREVIEW block and read what it lists.
-- STEP 2: run the REMOVE block. It ends with COMMIT; change it to ROLLBACK to try it without keeping.
--
-- What goes: the drop, its rewards, cards, claim codes, claims, link activity, live feed, reviews,
-- counter checks, Notify me rows for it, queued WhatsApp messages for its claims, and the leads that
-- came only from this drop (no other claim, no booking). The drop's voucher (the month's drop) is put
-- back unused, so the next drop doesn't need paying for. A payment for it, if any, stays (and is listed).

-- ============================================================ PREVIEW
with d as (
  select dr.id, dr.title, dr.status, dr.created_at, b.name as business
  from public.drops dr join public.businesses b on b.id = dr.business_id
  where b.slug = 'tikkastudio' and dr.slug = 'first-job-on-us-almost'
)
select 'drop' as what, d.business || ' · ' || d.title || ' · ' || d.status as detail, 1 as how_many from d
union all
select 'claims', string_agg(c.first_name, ', '), count(*) from public.claims c join d on c.drop_id = d.id
union all
select 'leads only from this drop (go)', string_agg(l.first_name, ', '), count(*)
  from public.leads l
  where l.id in (select c.lead_id from public.claims c join d on c.drop_id = d.id)
    and not exists (select 1 from public.claims c2 where c2.lead_id = l.id and c2.drop_id not in (select id from d))
    and not exists (select 1 from public.bookings bk where bk.lead_id = l.id)
union all
select 'link activity', null, count(*) from public.events e join d on e.drop_id = d.id
union all
select 'reviews', null, count(*) from public.reviews r join d on r.drop_id = d.id
union all
select 'voucher to give back', string_agg(v.source, ', '), count(*) from public.drop_vouchers v join d on v.used_by_drop_id = d.id
union all
select 'payments for it (kept)', string_agg(p.status || ' ' || p.amount_kobo / 100 || ' naira', ', '), count(*) from public.payments p join d on p.drop_id = d.id;

-- ============================================================ REMOVE
begin;

create temp table _d on commit drop as
  select dr.id from public.drops dr join public.businesses b on b.id = dr.business_id
  where b.slug = 'tikkastudio' and dr.slug = 'first-job-on-us-almost';

do $$ begin
  if (select count(*) from _d) <> 1 then raise exception 'Expected exactly one drop, found %', (select count(*) from _d); end if;
end $$;

create temp table _claims on commit drop as
  select id, lead_id from public.claims where drop_id in (select id from _d);

create temp table _leads on commit drop as
  select l.id from public.leads l
  where l.id in (select lead_id from _claims)
    and not exists (select 1 from public.claims c2 where c2.lead_id = l.id and c2.drop_id not in (select id from _d))
    and not exists (select 1 from public.bookings bk where bk.lead_id = l.id);

-- Messages waiting for these claims (they'd otherwise stay with no claim).
delete from public.outbound_messages where claim_id in (select id from _claims);

-- Give the voucher back.
update public.drop_vouchers set used_by_drop_id = null, used_at = null where used_by_drop_id in (select id from _d);

-- The drop: rewards, cards, claim codes, claims, link activity, reviews, counter checks and
-- Notify me rows go with it (on delete cascade).
delete from public.drops where id in (select id from _d);

-- People who came only from this drop.
delete from public.leads where id in (select id from _leads);

commit;
