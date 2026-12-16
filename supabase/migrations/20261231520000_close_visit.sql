-- "Close this visit" (16 Dec 2026): an old visit they came to that was never closed (no bill), closed in
-- one step without counting old money as today's. Maril kay closed Mrs's 20 Nov visit with Take payment,
-- which records money as paid now, so a ₦20,000 transfer from November showed as "came in today".
-- Eniola, PELUMI and Moyinoluwa had paid by payment link weeks before, but their bookings had no price,
-- so Today asked for payment again. close_visit() sets what the visit cost from what the owner says:
--   - a paid payment link that belongs to this visit (the same checks as "Already paid with a pay link?"),
--   - what they paid on top and on which day (recorded on that day, never today unless it was today),
--   - what they still owe (it goes under People who owe you).
-- The price becomes paid + more + owed, the bill is dated the visit, and nothing paid before is counted
-- again. A Tikka on the booking doesn't come off this price: the owner is saying what it really cost.

create or replace function public.close_visit(
  p_business uuid, p_booking uuid, p_link uuid, p_more_kobo int, p_method text, p_paid_at timestamptz, p_owed_kobo int
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  l public.pay_links%rowtype;
  v_more int := greatest(coalesce(p_more_kobo, 0), 0);
  v_owed int := greatest(coalesce(p_owed_kobo, 0), 0);
  v_at timestamptz := coalesce(p_paid_at, now());
  v_paid int;
  v_sale uuid;
begin
  perform private.owner_or_raise(p_business);
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then
    return 'not_found';
  end if;
  if b.status <> 'arrived' then
    return 'not_came';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  if v_more > 1000000000 or v_owed > 1000000000 then
    return 'bad_amount';
  end if;
  if v_more > 0 then
    if p_method is null or p_method not in ('cash', 'transfer', 'card') then
      return 'bad_method';
    end if;
    if v_at > now() + interval '10 minutes' or v_at < now() - interval '400 days' then
      return 'bad_date';
    end if;
  end if;

  -- A payment link they already paid for this visit becomes its deposit, counted once.
  if p_link is not null then
    select * into l from public.pay_links where id = p_link and business_id = p_business for update;
    if l.id is null or not private.booking_takes_deposit(b) or not private.link_deposit_ok(b, l) then
      return 'link_not_allowed';
    end if;
    update public.bookings
    set deposit_paid_kobo = l.paid_kobo, deposit_paid_at = l.paid_at, deposit_method = 'pay_link',
        deposit_pay_link = l.id, deposit_counts = true
    where id = b.id;
    update public.pay_links set booking_id = b.id where id = l.id;
    select * into b from public.bookings where id = p_booking;
  end if;

  v_paid := case when b.deposit_counts is false then 0 else coalesce(b.deposit_paid_kobo, 0) end;
  if v_paid + v_more + v_owed <= 0 then
    return 'bad_amount';
  end if;

  -- What the visit cost. tikka_off_kobo is set so the Tikka trigger leaves this price alone.
  update public.bookings
  set price_kobo = v_paid + v_more + v_owed, price_kind = 'fixed',
      paid_in_full = (v_owed = 0),
      price_before_full = case when v_owed = 0 then coalesce(b.price_before_full, b.price_kobo) else b.price_before_full end,
      tikka_off_kobo = coalesce(b.tikka_off_kobo, 0)
  where id = b.id;

  -- Its bill, dated the visit: what was paid on top (on the day it was paid) and what's still owed.
  insert into public.sales (business_id, at, name, item, total_kobo, booking_id, phone, created_by)
  values (p_business, b.starts_at, coalesce(nullif(left(trim(b.first_name), 40), ''), 'Customer'),
          coalesce(nullif(left(trim(b.service_name || coalesce(', ' || lower(b.detail), '')), 60), ''), 'Visit'),
          v_more + v_owed, b.id, b.phone, auth.uid())
  returning id into v_sale;
  if v_more > 0 then
    insert into public.sale_payments (sale_id, business_id, at, kobo, method, created_by)
    values (v_sale, p_business, least(v_at, now()), v_more, p_method, auth.uid());
  end if;
  return 'closed';
end;
$$;
revoke all on function public.close_visit(uuid, uuid, uuid, int, text, timestamptz, int) from public, anon;
grant execute on function public.close_visit(uuid, uuid, uuid, int, text, timestamptz, int) to authenticated;
