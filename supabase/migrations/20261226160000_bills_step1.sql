-- Simpler money, step 1 (28 Nov 2026). Owners couldn't fix a sale: a New sale with a pay link they
-- cancelled stayed owed, so they made a second sale for the new amount (Dammy: ₦16,000 owed beside
-- ₦12,000 paid). And a booking added at a per-photo service's price for one photo, with a bigger
-- deposit, lost the extra (Lolade). Now, owners only:
--
-- 1. set_sale_total(): change what a sale costs, never below what's paid.
-- 2. remove_sale(): remove a sale nothing was paid on; its open pay links are cancelled.
-- 3. add_to_sale(): "Dammy already owes ₦4,000. Add this to it?" adds to that sale instead of a new one.
-- 4. set_booking_price(): the agreed price of a booking the owner adds (Add a booking's Agreed price).
-- 5. A deposit bigger than the booking's price raises the price to it (a trigger), so the balance is
--    never quietly lost; unsettled bookings with one now are fixed the same way.

create function public.set_sale_total(p_business uuid, p_sale uuid, p_total_kobo int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s public.sales%rowtype;
  paid bigint;
begin
  perform private.owner_or_raise(p_business);
  select * into s from public.sales where id = p_sale and business_id = p_business for update;
  if not found then
    return 'not_found';
  end if;
  if p_total_kobo is null or p_total_kobo < 0 or p_total_kobo > 1000000000 then
    return 'bad_amount';
  end if;
  select coalesce(sum(kobo), 0) into paid from public.sale_payments where sale_id = p_sale;
  if p_total_kobo < paid then
    return 'below_paid';
  end if;
  update public.sales set total_kobo = p_total_kobo,
    added_label = case when added_kobo > p_total_kobo then null else added_label end,
    added_kobo = case when added_kobo > p_total_kobo then null else added_kobo end
  where id = p_sale;
  return 'saved';
end;
$$;

create function public.remove_sale(p_business uuid, p_sale uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  perform 1 from public.sales where id = p_sale and business_id = p_business for update;
  if not found then
    return 'not_found';
  end if;
  if exists (select 1 from public.sale_payments where sale_id = p_sale)
     or exists (select 1 from public.pay_links where sale_id = p_sale and status = 'paid') then
    return 'has_payments';
  end if;
  update public.pay_links set status = 'cancelled', cancelled_at = now() where sale_id = p_sale and status = 'open';
  delete from public.sales where id = p_sale;
  return 'removed';
end;
$$;

create function public.add_to_sale(p_business uuid, p_sale uuid, p_item text, p_kobo int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_item text := nullif(left(trim(coalesce(p_item, '')), 60), '');
begin
  perform private.owner_or_raise(p_business);
  if v_item is null then
    return 'bad_item';
  end if;
  if p_kobo is null or p_kobo < 0 or p_kobo > 1000000000 then
    return 'bad_amount';
  end if;
  update public.sales
  set total_kobo = least(total_kobo + p_kobo, 1000000000), item = left(item || ' + ' || v_item, 60)
  where id = p_sale and business_id = p_business;
  return case when found then 'saved' else 'not_found' end;
end;
$$;

create function public.set_booking_price(p_business uuid, p_booking uuid, p_kobo int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_kobo is null or p_kobo < 0 or p_kobo > 1000000000 then
    return 'bad_amount';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  update public.bookings set price_kobo = p_kobo, price_kind = 'fixed'
  where id = p_booking and business_id = p_business and status in ('booked', 'arrived');
  return case when found then 'saved' else 'not_found' end;
end;
$$;

revoke all on function public.set_sale_total(uuid, uuid, int), public.remove_sale(uuid, uuid),
  public.add_to_sale(uuid, uuid, text, int), public.set_booking_price(uuid, uuid, int) from public, anon;
grant execute on function public.set_sale_total(uuid, uuid, int), public.remove_sale(uuid, uuid),
  public.add_to_sale(uuid, uuid, text, int), public.set_booking_price(uuid, uuid, int) to authenticated;

-- 5. A deposit bigger than the price raises the price.
create function private.deposit_raises_price() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.deposit_paid_kobo is not null and new.price_kobo is not null and new.deposit_paid_kobo > new.price_kobo then
    new.price_kobo := new.deposit_paid_kobo;
  end if;
  return new;
end;
$$;
revoke all on function private.deposit_raises_price() from public, anon, authenticated;
create trigger booking_deposit_raises_price before insert or update of deposit_paid_kobo, price_kobo on public.bookings
  for each row execute function private.deposit_raises_price();

update public.bookings b set price_kobo = b.deposit_paid_kobo
where b.deposit_paid_kobo > b.price_kobo and b.status in ('booked', 'arrived')
  and not exists (select 1 from public.sales s where s.booking_id = b.id);
