-- The guarantee sells Plus (docs/PLAN_DEC_2026.md, Step 6): a drop that came with Tikka Plus (its
-- voucher's source is 'plus') is covered like a drop paid for, and the promise is 5 customers, not 10.
-- The other conditions stay: once per business; the drop's link and posters had views from at least 3
-- places; a drop not made from a ready-made offer had none of the builder's warnings ignored.
-- lib/guarantee.ts evaluateGuarantee() mirrors it.

update public.drop_tiers set guarantee_min_redemptions = 5 where price_kobo > 0 and guarantee_min_redemptions is not null;

create or replace function public.evaluate_due_guarantees() returns int
language plpgsql security definer set search_path = '' as $$
declare
  d record;
  earned int := 0;
  redemptions int;
  sources int;
  used boolean;
begin
  for d in
    select dr.*, t.guarantee_min_redemptions as min_redemptions,
           (select v.source from public.drop_vouchers v where v.id = dr.voucher_id) as voucher_source
    from public.drops dr left join public.drop_tiers t on t.id = dr.tier_id
    where dr.status in ('published', 'ended_early') and dr.guarantee_checked_at is null and dr.ends_at <= now()
      and not exists (select 1 from public.claims c where c.drop_id = dr.id and c.kind = 'drop' and c.redeemed_at is null and c.expires_at > now())
    for update of dr skip locked
  loop
    update public.drops set guarantee_checked_at = now() where id = d.id;
    continue when d.min_redemptions is null;
    continue when not (d.paid_with = 'payment' or (d.paid_with = 'voucher' and d.voucher_source = 'plus'));
    select guarantee_used into used from public.business_private where business_id = d.business_id for update;
    continue when coalesce(used, false);
    select count(*) into redemptions from public.claims c where c.drop_id = d.id and c.kind = 'drop' and c.redeemed_at is not null;
    continue when redemptions >= d.min_redemptions;
    select count(distinct coalesce('poster:' || e.poster_id, coalesce(e.source, 'direct'))) into sources
    from public.events e where e.drop_id = d.id and e.type = 'view';
    continue when sources < 3;
    continue when d.template_id is null and cardinality(d.ignored_warnings) > 0;

    insert into public.drop_vouchers (business_id, tier_id, source) values (d.business_id, d.tier_id, 'guarantee');
    update public.business_private set guarantee_used = true where business_id = d.business_id;
    earned := earned + 1;
  end loop;
  return earned;
end;
$$;
revoke all on function public.evaluate_due_guarantees() from public, anon, authenticated;
grant execute on function public.evaluate_due_guarantees() to service_role;
