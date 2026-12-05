-- Removing unused free first drops (docs/PLAN_DEC_2026.md, Step 4, decided 5 Dec 2026).
-- Run by hand on production ONLY after the founder has seen the list from part 1 and said yes.
-- Part 1 changes nothing. Part 2 deletes, inside a transaction you finish with COMMIT or ROLLBACK.

-- Part 1: the list (business, slug, verified, when the free drop was given).
select b.name, b.slug, b.verified, v.created_at as given_at, v.id as voucher_id
from public.drop_vouchers v
join public.businesses b on b.id = v.business_id
where v.source = 'signup' and v.used_by_drop_id is null and not b.is_demo
order by v.created_at;

-- Part 2: delete them (after the yes). Check the count matches part 1, then COMMIT.
-- begin;
-- delete from public.drop_vouchers v
-- using public.businesses b
-- where b.id = v.business_id and v.source = 'signup' and v.used_by_drop_id is null and not b.is_demo;
-- commit;
