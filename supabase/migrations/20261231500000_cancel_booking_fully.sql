-- Cancel a booking fully (decided 15 Dec 2026). Cancelling left its payment links open (a customer
-- could still pay a cancelled booking) and worked only before the visit: a booking marked "came in"
-- by mistake, with a bill and a payment link from Today, couldn't be taken back.
--
-- cancel_booking() now works on a booked, held, arrived or no-show booking: it cancels every open
-- payment link made for it (pay_links.booking_id, or its bill's sale_id), and removes its bill when
-- nothing was paid on it. A bill with payments stays (that money came in) and the answer says so;
-- a paid deposit stays recorded, and the owner refunds it themself if agreed (Tikka never refunds).

create or replace function public.cancel_booking(p_business uuid, p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_sale uuid;
  v_links int;
  v_paid boolean := false;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner cancels bookings' using errcode = 'insufficient_privilege';
  end if;
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if b.id is null or b.status not in ('booked', 'held', 'arrived', 'no_show') then
    return jsonb_build_object('kind', 'not_booked');
  end if;
  select id into v_sale from public.sales where booking_id = b.id for update;
  if v_sale is not null then
    v_paid := exists (select 1 from public.sale_payments where sale_id = v_sale)
           or exists (select 1 from public.pay_links where sale_id = v_sale and status = 'paid');
  end if;

  update public.pay_links set status = 'cancelled', cancelled_at = now()
  where business_id = p_business and status = 'open'
    and (booking_id = b.id or (v_sale is not null and sale_id = v_sale));
  get diagnostics v_links = row_count;

  if v_sale is not null and not v_paid then
    delete from public.sales where id = v_sale;
  end if;

  update public.bookings
  set status = 'cancelled', cancelled_at = now(), hold_expires_at = case when status = 'held' then least(hold_expires_at, now()) else hold_expires_at end
  where id = b.id;
  return jsonb_build_object('kind', 'cancelled', 'links_cancelled', v_links, 'kept_paid_bill', v_paid);
end;
$$;
