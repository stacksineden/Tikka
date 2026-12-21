-- A payment saved apart from its booking (21 Dec 2026, Maril kay): Lois had a booking today with
-- ₦10,000 left; the owner sent a new payment link for it instead of Take ₦10,000, so the ₦10,000 became
-- a walk-in sale and the booking still read "₦10,000 left". Today now asks "Is this for Lois's 11:00
-- booking?" and Yes puts that sale on the booking: one visit, one bill, the money counted once.
--
-- Only a sale with no booking yet, for a booking of the same business with no sale yet (booked or came
-- in), the same WhatsApp number, made on the booking's day (WAT). The sale's total becomes what was left
-- on the booking if that's more (so a part payment leaves the rest owed), and its item the booking's
-- service. Owner only. Answers 'saved', or 'not_found', 'settled', 'other_person', 'other_day'.

create function public.attach_sale_to_booking(p_business uuid, p_sale uuid, p_booking uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s public.sales%rowtype;
  b public.bookings%rowtype;
  v_left int;
begin
  perform private.owner_or_raise(p_business);
  select * into s from public.sales where id = p_sale and business_id = p_business and booking_id is null for update;
  if not found then
    return 'not_found';
  end if;
  select * into b from public.bookings where id = p_booking and business_id = p_business and status in ('booked', 'arrived') for update;
  if not found then
    return 'not_found';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  if s.phone is null or b.phone is null or s.phone <> b.phone then
    return 'other_person';
  end if;
  if (s.at at time zone 'Africa/Lagos')::date <> (b.starts_at at time zone 'Africa/Lagos')::date then
    return 'other_day';
  end if;
  v_left := greatest(0, coalesce(b.price_kobo, 0) - case when b.deposit_counts is false then 0 else coalesce(b.deposit_paid_kobo, 0) end);
  update public.sales
  set booking_id = p_booking,
      total_kobo = greatest(total_kobo, v_left),
      item = left(b.service_name || coalesce(', ' || lower(nullif(b.detail, '')), ''), 60)
  where id = p_sale;
  return 'saved';
end;
$$;

revoke all on function public.attach_sale_to_booking(uuid, uuid, uuid) from public, anon;
grant execute on function public.attach_sale_to_booking(uuid, uuid, uuid) to authenticated;
