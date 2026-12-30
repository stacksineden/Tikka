-- The homepage's "Clients who came in" (30 Dec 2026), in place of Tikkas claimed: limited offers are
-- hidden and nobody calls them Tikkas any more. One per client (WhatsApp number) per business, once
-- they came: a booking marked arrived, a used offer, or a walk-in's sale. A payment link's sale or a
-- prepaid package's isn't a visit. Real businesses only, like platform_stats(). Server only, and
-- only ever a count.
create or replace function public.clients_came_in() returns integer
language sql stable security definer set search_path = '' as $$
  with real_b as (select id from public.businesses where not is_demo and not suspended and not internal),
  came as (
    select b.business_id, b.phone from public.bookings b where b.status = 'arrived'
    union
    select d.business_id, c.phone from public.claims c join public.drops d on d.id = c.drop_id where c.redeemed_at is not null
    union
    select s.business_id, s.phone from public.sales s
    where s.booking_id is null
      and not exists (select 1 from public.pay_links l where l.sale_id = s.id)
      and not exists (select 1 from public.customer_packages p where p.sale_id = s.id)
  )
  select count(*)::integer from came join real_b r on r.id = came.business_id where came.phone is not null;
$$;
revoke all on function public.clients_came_in() from public, anon, authenticated;
grant execute on function public.clients_came_in() to service_role;
