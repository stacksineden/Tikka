-- One deposit per booking, once (20 Dec 2026). Maril kay made two ₦10,000 deposit links for Lois's
-- booking 33 seconds apart; Lois paid one, and the owner pressed Got it on both on Check payments, so
-- the same ₦10,000 was counted twice (the extra was removed by hand the same day). Three safeguards:
--   1. create_deposit_link() gives back the booking's open deposit link when the amount is the same,
--      and cancels the old one when the owner asks for a different amount, so there's one open link.
--   2. When a booking's deposit is recorded, by any route (a link paid, a transfer confirmed, typed in
--      by hand, a link used as the deposit), its other open payment links are cancelled.
--   3. answer_link_transfer() refuses a link for a booking whose deposit came in another way
--      ('booking_paid'), in case one slips through.
-- Everything else as in 20261225110000_deposit_links.sql and 20261231490000_part_paid_transfers.sql.

-- 1. One open deposit link per booking.
create or replace function public.create_deposit_link(p_business uuid, p_booking uuid, p_amount_kobo int, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  open_link public.pay_links%rowtype;
  r jsonb;
  v_note text;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner makes pay links' using errcode = 'insufficient_privilege';
  end if;
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if b.status not in ('booked', 'arrived') then
    return jsonb_build_object('kind', 'cancelled');
  end if;
  if b.deposit_paid_kobo is not null then
    return jsonb_build_object('kind', 'has_deposit');
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return jsonb_build_object('kind', 'settled');
  end if;
  if b.phone is null then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  -- Already one open for this booking: the same amount gives it back (the customer may have it);
  -- a different amount replaces it.
  select * into open_link from public.pay_links
  where booking_id = p_booking and business_id = p_business and status = 'open'
  order by created_at desc limit 1;
  if open_link.id is not null and open_link.amount_kobo = p_amount_kobo then
    return jsonb_build_object('kind', 'created', 'token', open_link.token, 'pay_by', open_link.pay_by, 'note', open_link.note, 'existing', true);
  end if;
  v_note := left('Deposit for ' || b.service_name || ', ' || to_char(b.starts_at at time zone 'Africa/Lagos', 'FMDy FMDD Mon'), 80);
  r := public.create_pay_link(p_business, p_amount_kobo, v_note, b.first_name, b.claim_id, p_mode, null, b.phone);
  if r ->> 'kind' = 'created' then
    update public.pay_links set status = 'cancelled', cancelled_at = now()
    where booking_id = p_booking and business_id = p_business and status = 'open';
    update public.pay_links set booking_id = p_booking where token = r ->> 'token';
    r := r || jsonb_build_object('note', v_note);
  end if;
  return r;
end;
$$;
revoke all on function public.create_deposit_link(uuid, uuid, int, text) from public, anon;
grant execute on function public.create_deposit_link(uuid, uuid, int, text) to authenticated;

-- 2. A booking's deposit is in: its other open links stop working.
create function private.close_other_deposit_links() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.pay_links set status = 'cancelled', cancelled_at = now()
  where booking_id = new.id and business_id = new.business_id and status = 'open'
    and id is distinct from new.deposit_pay_link;
  return null;
end;
$$;
revoke all on function private.close_other_deposit_links() from public, anon, authenticated;
create trigger booking_deposit_closes_links after update of deposit_paid_kobo on public.bookings
  for each row when (new.deposit_paid_kobo is not null and old.deposit_paid_kobo is null)
  execute function private.close_other_deposit_links();

-- Links already left open for bookings whose deposit is in.
update public.pay_links p set status = 'cancelled', cancelled_at = now()
from public.bookings k
where p.booking_id = k.id and p.status = 'open' and k.deposit_paid_kobo is not null
  and p.id is distinct from k.deposit_pay_link;

-- 3. Check payments: never a second deposit for a booking.
create or replace function public.answer_link_transfer(p_link uuid, p_received boolean, p_kobo int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  v_sale uuid;
  v_kobo int;
begin
  select * into p from public.pay_links where id = p_link for update;
  if p.id is null or p.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(p.business_id);
  if p.status = 'paid' then
    return jsonb_build_object('kind', 'already', 'answer', 'received');
  end if;
  if p.status <> 'open' then
    return jsonb_build_object('kind', p.status);
  end if;
  if coalesce(p_received, false) and p.booking_id is not null and exists (
    select 1 from public.bookings k where k.id = p.booking_id and k.deposit_paid_kobo is not null and k.deposit_pay_link is distinct from p.id
  ) then
    update public.pay_links set status = 'cancelled', cancelled_at = now() where id = p.id;
    return jsonb_build_object('kind', 'booking_paid');
  end if;
  if not coalesce(p_received, false) then
    update public.pay_links set transfer_answer = 'not_received', transfer_answered_at = now(), transfer_answered_by = auth.uid()
    where id = p.id;
    return jsonb_build_object('kind', 'not_received', 'id', p.id);
  end if;
  v_kobo := coalesce(p_kobo, p.amount_kobo);
  if v_kobo < 100 or v_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  update public.pay_links
  set status = 'paid', reference = 'tr_' || p.token, paid_kobo = v_kobo, fee_kobo = 0, tikka_kobo = 0, paid_at = now(),
      transfer_answer = 'received', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
      transfer_sent_at = coalesce(transfer_sent_at, now())
  where id = p.id;
  v_sale := p.sale_id;
  if v_sale is null or not exists (select 1 from public.sales where id = v_sale) then
    insert into public.sales (business_id, name, item, total_kobo, phone)
    values (p.business_id, coalesce(p.customer_name, 'Customer'), left(p.note, 60), greatest(v_kobo, p.amount_kobo),
            coalesce(p.phone, (select l.phone from public.leads l where l.id = p.lead_id)))
    returning id into v_sale;
    update public.pay_links set sale_id = v_sale where id = p.id;
  end if;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (v_sale, p.business_id, v_kobo, 'pay_link');
  perform private.give_receipt(v_sale);
  return jsonb_build_object('kind', 'received', 'id', p.id, 'token', p.token, 'kobo', v_kobo,
                            'short', v_kobo < p.amount_kobo, 'left_kobo', greatest(p.amount_kobo - v_kobo, 0));
end;
$$;
