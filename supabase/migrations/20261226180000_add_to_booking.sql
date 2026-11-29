-- "Add to bill" on a booking before it's marked paid (28 Nov 2026, Today made simpler): the
-- customer asked for something extra on the day (lashes, ₦5,000). The booking's price goes up by it
-- and its detail says what was added, so "Paid in full" becomes "₦5,000 left to pay" and the pass,
-- Today and Calendar all show the new total. Once a booking is marked paid, add_to_sale() does it.
-- Owners only.

create function public.add_to_booking(p_business uuid, p_booking uuid, p_item text, p_kobo int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_item text := nullif(left(trim(coalesce(p_item, '')), 60), '');
begin
  perform private.owner_or_raise(p_business);
  if v_item is null then
    return 'bad_item';
  end if;
  if p_kobo is null or p_kobo <= 0 or p_kobo > 1000000000 then
    return 'bad_amount';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  update public.bookings
  set price_kobo = least(coalesce(price_kobo, 0) + p_kobo, 1000000000), price_kind = 'fixed',
      detail = left(concat_ws(' + ', nullif(detail, ''), v_item), 200),
      paid_in_full = false, price_before_full = null
  where id = p_booking and business_id = p_business and status in ('booked', 'arrived');
  return case when found then 'saved' else 'not_found' end;
end;
$$;
revoke all on function public.add_to_booking(uuid, uuid, text, int) from public, anon;
grant execute on function public.add_to_booking(uuid, uuid, text, int) to authenticated;
