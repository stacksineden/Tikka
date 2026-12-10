-- The Christmas sale (decided 10 Dec 2026, docs/memory "christmas-sale-2026"): from now until the
-- end of 3 January 2027 (WAT),
-- * a month of Tikka Plus costs ₦5,000 instead of ₦10,000, once per business: buy_plus() prices
--   the first monthly purchase at the sale price and marks the payment (payments.plus_sale); any
--   later purchase is full price. The 3-month plan isn't on sale. When the sale ends the price goes
--   back by itself (nothing to switch off).
-- * Tikka Studio gives 50% off projects booked by 3 January: enquiries made during the sale are
--   marked (studio_enquiries.campaign) so Tikka admin sees which to honour.
-- A sale is a row of public.promotions (not public.sales, the ledger); prices stay on the server (rule 11).

create table public.promotions (
  id text primary key check (id ~ '^[a-z0-9_]{3,40}$'),
  label text not null check (char_length(label) between 3 and 60),
  plus_kobo int check (plus_kobo > 0),
  studio_percent int check (studio_percent between 1 and 90),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);
alter table public.promotions enable row level security;
revoke all on public.promotions from public, anon, authenticated;

insert into public.promotions (id, label, plus_kobo, studio_percent, starts_at, ends_at)
values ('christmas_2026', 'Christmas sale', 500000, 50, '2026-12-10 00:00+01', '2027-01-04 00:00+01');

alter table public.payments add column plus_sale text references public.promotions (id);
alter table public.studio_enquiries add column campaign text references public.promotions (id);

-- The sale on now with a Plus price, if any.
create function private.plus_sale_now() returns public.promotions
language sql stable security definer set search_path = '' as $$
  select s.* from public.promotions s
  where s.plus_kobo is not null and now() >= s.starts_at and now() < s.ends_at
  order by s.ends_at limit 1;
$$;

-- This business can still buy its one month at the sale price: a sale is on and it hasn't paid one.
create function private.plus_sale_for(p_business uuid) returns public.promotions
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.promotions;
begin
  s := private.plus_sale_now();
  if s.id is null then return null; end if;
  if exists (select 1 from public.payments p where p.business_id = p_business and p.plus_sale = s.id and p.status = 'paid') then
    return null;
  end if;
  return s;
end;
$$;

-- What the public pages show (homepage, For businesses, the pop-up): the sale's price and end.
create function public.plus_sale() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.id is null then null else jsonb_build_object('id', s.id, 'label', s.label, 'price_kobo', s.plus_kobo,
    'full_kobo', (select price_kobo from public.plus_prices where id = 'monthly' and active), 'ends_at', s.ends_at) end
  from (select (private.plus_sale_now()).*) s;
$$;
revoke all on function public.plus_sale() from public;
grant execute on function public.plus_sale() to anon, authenticated, service_role;

drop function public.buy_plus(uuid, text);
create function public.buy_plus(p_business uuid, p_plan text default 'monthly') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pr public.plus_prices%rowtype;
  pay public.payments;
  sale public.promotions;
  amount int;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can buy Tikka Plus' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.businesses where id = p_business and (suspended or is_demo)) then
    raise exception 'Not available for this business' using errcode = 'check_violation';
  end if;
  if p_plan not in ('monthly', 'quarter') then
    raise exception 'Unknown plan' using errcode = 'check_violation';
  end if;
  select * into pr from public.plus_prices where id = p_plan and active;
  if not found then
    raise exception 'Tikka Plus is not on sale' using errcode = 'no_data_found';
  end if;
  amount := pr.price_kobo;
  if p_plan = 'monthly' then
    sale := private.plus_sale_for(p_business);
    if sale.id is not null and sale.plus_kobo < amount then amount := sale.plus_kobo; end if;
  end if;
  pay := private.new_payment(p_business, 'plus', amount, null, null, null, null, null);
  update public.payments set plus_days = pr.days, plus_drops = pr.drops,
    plus_sale = case when amount < pr.price_kobo then sale.id end
  where id = pay.id;
  return jsonb_build_object('payment_id', pay.id, 'reference', pay.paystack_reference, 'amount_kobo', pay.amount_kobo, 'plan', p_plan,
    'sale', amount < pr.price_kobo);
end;
$$;
revoke all on function public.buy_plus(uuid, text) from public, anon;
grant execute on function public.buy_plus(uuid, text) to authenticated;

create or replace function public.plus_state(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  sale public.promotions;
begin
  if not private.is_member(p_business) then
    raise exception 'Not your business' using errcode = 'insufficient_privilege';
  end if;
  sale := private.plus_sale_for(p_business);
  return jsonb_build_object(
    'until', (select case when plus_until > now() then plus_until end from public.businesses where id = p_business),
    'price_kobo', (select price_kobo from public.plus_prices where id = 'monthly' and active),
    'days', (select days from public.plus_prices where id = 'monthly' and active),
    'quarter_kobo', (select price_kobo from public.plus_prices where id = 'quarter' and active),
    'quarter_days', (select days from public.plus_prices where id = 'quarter' and active),
    'quarter_drops', (select drops from public.plus_prices where id = 'quarter' and active),
    'drop_left', exists (select 1 from public.drop_vouchers v where v.business_id = p_business and v.source = 'plus'
                         and v.used_by_drop_id is null and v.expires_at > now()),
    'drops_left', (select count(*) from public.drop_vouchers v where v.business_id = p_business and v.source = 'plus'
                   and v.used_by_drop_id is null and v.expires_at > now()),
    'domain', (select jsonb_build_object('domain', r.domain, 'status', r.status, 'at', r.created_at) from public.domain_requests r
               where r.business_id = p_business and r.status in ('new', 'contacted') limit 1),
    'sale', case when sale.id is null then null
                 else jsonb_build_object('id', sale.id, 'label', sale.label, 'price_kobo', sale.plus_kobo, 'ends_at', sale.ends_at) end);
end;
$$;

-- Studio enquiries made while a sale with a Studio discount is on carry its id.
create function private.studio_enquiry_campaign() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.campaign := (select s.id from public.promotions s where s.studio_percent is not null
                   and new.created_at >= s.starts_at and new.created_at < s.ends_at order by s.ends_at limit 1);
  return new;
end;
$$;
create trigger studio_enquiry_campaign before insert on public.studio_enquiries
  for each row execute function private.studio_enquiry_campaign();

create or replace function public.admin_studio_enquiries() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.admin_only();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'business_name', e.business_name, 'phone', e.phone, 'services', e.services,
        'budget_range', e.budget_range, 'note', e.note, 'source_case_study', e.source_case_study,
        'tikka_business', b.name, 'status', e.status, 'created_at', e.created_at,
        'campaign', s.label, 'campaign_percent', s.studio_percent)
      order by e.created_at desc)
    from (select * from public.studio_enquiries order by created_at desc limit 300) e
    left join public.businesses b on b.id = e.business_id
    left join public.promotions s on s.id = e.campaign), '[]');
end;
$$;
