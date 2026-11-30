-- A percent deposit on a big price overflowed: price_kobo * deposit_percent was worked out in int,
-- so 30% of anything above about ₦715,800 (100% above about ₦214,700) raised "integer out of range"
-- when a customer booked, and broke /admin's ID checks. Multiply in numeric. Same signatures, so the
-- grants stay as they are.
create or replace function private.deposit_for(p_business uuid, p_service uuid, p_mode text) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
  v public.business_services%rowtype;
  max_k int;
  d int := 0;
  priced boolean;
begin
  if private.payments_problem(p_business) is not null
     or not exists (select 1 from public.business_payouts where business_id = p_business and paystack_mode = p_mode) then
    return 0;
  end if;
  select * into s from public.booking_settings where business_id = p_business;
  select * into v from public.business_services where id = p_service and business_id = p_business;
  if s.business_id is null or v.id is null then
    return 0;
  end if;
  priced := v.price_kind = 'fixed' and v.price_kobo is not null;
  if v.deposit_mode = 'none' then
    return 0;
  elsif v.deposit_mode = 'fixed' then
    d := coalesce(v.deposit_kobo, 0);
  elsif v.deposit_mode = 'full' then
    d := case when priced then v.price_kobo else 0 end;
  elsif s.deposit_mode = 'percent' then
    d := case when priced then round(v.price_kobo::numeric * s.deposit_percent / 100)::int else coalesce(s.deposit_fixed_kobo, 0) end;
  elsif s.deposit_mode = 'fixed' then
    d := coalesce(s.deposit_fixed_kobo, 0);
  end if;
  if d <= 0 or (priced and v.price_kobo < 100000) then
    return 0;
  end if;
  d := greatest(d, 100000);
  if priced then
    d := least(d, v.price_kobo);
  end if;
  select max_kobo into max_k from public.business_payments where business_id = p_business;
  return least(d, coalesce(max_k, d));
end;
$$;

create or replace function private.deposit_wanted(p_business uuid, p_service uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
  v public.business_services%rowtype;
  d int := 0;
  priced boolean;
begin
  select * into s from public.booking_settings where business_id = p_business;
  select * into v from public.business_services where id = p_service and business_id = p_business;
  if v.id is null then return 0; end if;
  priced := v.price_kind = 'fixed' and v.price_kobo is not null;
  if v.deposit_mode = 'fixed' then d := coalesce(v.deposit_kobo, 0);
  elsif v.deposit_mode = 'full' then d := case when priced then v.price_kobo else 0 end;
  elsif v.deposit_mode = 'none' or s.business_id is null then d := 0;
  elsif s.deposit_mode = 'percent' then d := case when priced then round(v.price_kobo::numeric * s.deposit_percent / 100)::int else coalesce(s.deposit_fixed_kobo, 0) end;
  elsif s.deposit_mode = 'fixed' then d := coalesce(s.deposit_fixed_kobo, 0);
  end if;
  if priced then d := least(d, v.price_kobo); end if;
  return greatest(d, 0);
end;
$$;
