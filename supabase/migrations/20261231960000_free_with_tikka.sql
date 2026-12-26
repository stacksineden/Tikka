-- A visit covered by a free reward costs nothing (26 Dec 2026). A customer claimed a Legendary
-- card, "Free Christmas glam, photos + content video", and the owner booked her in for it: only money off
-- comes off a booking's price (20261231510000_tikka_off_booking.sql), so her pass said "₦26,000 to pay at
-- your appointment" and Today was ready to take ₦26,000. A free reward isn't always the whole visit (free
-- lashes with a paid makeup), so the owner says so: set_booking_free() makes the booking ₦0 and paid in
-- full, which Arrived already finishes in one tap. No new column: a booking is free with its Tikka when it
-- carries one, is paid in full and costs ₦0. The price it had is kept in price_before_full (to go back)
-- and in tikka_off_kobo (what the reward was worth). Nothing changes on bookings nobody marks.

create function public.set_booking_free(p_business uuid, p_booking uuid, p_free boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_free boolean;
begin
  perform private.owner_or_raise(p_business);
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then
    return 'not_found';
  end if;
  if b.claim_id is null then
    return 'no_tikka';
  end if;
  if b.status not in ('booked', 'arrived') then
    return 'cancelled';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  v_free := b.paid_in_full and b.price_kobo is not distinct from 0;
  if coalesce(p_free, false) = v_free then
    return 'saved';
  end if;
  if v_free then
    -- Not free after all: back to what it cost.
    update public.bookings
    set paid_in_full = false, price_kobo = b.price_before_full, price_before_full = null,
        price_kind = case when b.price_before_full is null then 'ask' else 'fixed' end,
        tikka_off_kobo = greatest(coalesce(b.tikka_off_kobo, 0) - coalesce(b.price_before_full, 0), 0)
    where id = p_booking;
    return 'saved';
  end if;
  if coalesce(b.deposit_paid_kobo, 0) > 0 then
    return 'has_deposit';
  end if;
  update public.bookings
  set price_kobo = 0, price_kind = 'fixed', paid_in_full = true, price_before_full = b.price_kobo,
      tikka_off_kobo = coalesce(b.tikka_off_kobo, 0) + coalesce(b.price_kobo, 0)
  where id = p_booking;
  -- A payment link already sent for it asks for money nobody owes now (one they say they've paid stays, to be checked).
  update public.pay_links set status = 'cancelled', cancelled_at = now()
  where booking_id = p_booking and business_id = p_business and status = 'open' and transfer_sent_at is null;
  return 'saved';
end;
$$;
revoke all on function public.set_booking_free(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_booking_free(uuid, uuid, boolean) to authenticated;

-- A free booking that gets a price again (Change total, a deposit, travel, a group) isn't paid in full any
-- more. An extra on top (lashes, ₦5,000) keeps what the reward took off; the whole price back doesn't.
create function private.booking_free_ends() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.claim_id is not null and old.paid_in_full and old.price_kobo = 0 and coalesce(new.price_kobo, 0) > 0 then
    new.paid_in_full := false;
    new.price_before_full := null;
    if new.price_kobo >= coalesce(old.price_before_full, 0) then
      new.tikka_off_kobo := greatest(coalesce(old.tikka_off_kobo, 0) - coalesce(old.price_before_full, 0), 0);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.booking_free_ends() from public, anon, authenticated;
-- Triggers fire by name: after booking_deposit_raises_price, so a deposit's price counts too.
create trigger booking_free_ends before update of price_kobo, deposit_paid_kobo on public.bookings
  for each row execute function private.booking_free_ends();
