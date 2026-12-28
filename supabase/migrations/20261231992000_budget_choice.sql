-- "Do you want clients to tell you their budget?" (28 Dec 2026): the owner's own answer, one for the whole
-- business. Some keep strict prices, so "Working with a budget?" shows only after a yes. No row: not asked
-- yet, which is off. A no keeps the last prices and never touches a price already agreed.

create table public.budget_choices (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  on_page boolean not null,
  updated_at timestamptz not null default now()
);
alter table public.budget_choices enable row level security;
revoke all on public.budget_choices from anon, authenticated;

create function public.set_budgets(p_business uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner decides this' using errcode = 'insufficient_privilege';
  end if;
  insert into public.budget_choices (business_id, on_page) values (p_business, p_on)
  on conflict (business_id) do update set on_page = excluded.on_page, updated_at = now();
end;
$$;
revoke all on function public.set_budgets(uuid, boolean) from public, anon;
grant execute on function public.set_budgets(uuid, boolean) to authenticated;

-- offer_price() asks this too, so a page left open can't send a budget after a no.
create or replace function public.price_offers_open(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses b join public.budget_choices c on c.business_id = b.id and c.on_page
                 where b.id = p_business and not b.suspended and not b.is_demo);
$$;

create or replace function public.my_price_offers(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees price offers' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'on', (select on_page from public.budget_choices where business_id = p_business),
    'last', coalesce((select jsonb_agg(jsonb_build_object('service', service, 'option', option_label, 'kobo', kobo)) from public.service_last_prices where business_id = p_business), '[]'::jsonb),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'token', o.token, 'service', o.service_name, 'option', o.option_label, 'list_kobo', o.list_kobo,
          'asked_kobo', o.asked_kobo, 'agreed_kobo', o.agreed_kobo, 'auto', o.auto, 'status', o.status, 'until', o.until, 'day', o.day,
          'name', coalesce(k.first_name, o.first_name), 'phone', coalesce(k.phone, o.phone), 'created_at', o.created_at,
          'booking_id', k.id, 'starts_at', k.starts_at) order by o.created_at desc)
      from public.price_offers o
      left join lateral (select x.id, x.first_name, x.phone, x.starts_at from public.bookings x
                         where x.price_offer_id = o.id and x.status in ('booked', 'arrived') order by x.created_at desc limit 1) k on true
      where o.business_id = p_business and o.created_at > now() - interval '30 days'
        and (o.phone is not null or k.id is not null)), '[]'::jsonb));
end;
$$;
