-- Transfers without the customer's tap (15 Dec 2026). Direct transfers waited on the customer tapping
-- "I've sent it": a customer who paid and left the page (Maril kay, Tofunmi) left the owner with no
-- way to confirm it (Check payments listed only sent ones, Money only said Waiting) and no alert.
--
-- 1. The owner can confirm any waiting transfer: unsent_transfers() lists payment links and held
--    bookings the customer hasn't marked as sent (or the owner said Not received), and answer_transfer()
--    / answer_link_transfer() already accept them. get_pay_links() and unpaid_holds() say how each is
--    paid, so Money and "Didn't finish paying" can offer "They paid me" on transfer ones.
-- 2. Copying the account number (or the amount) is recorded (mark_transfer_copied(), server only,
--    the first copy), and 10 minutes later, still not marked as sent, the owner's phone is told once
--    (transfers_to_nudge() / transfer_nudged(), the outbound cron).

alter table public.bookings
  add column transfer_copied_at timestamptz,
  add column transfer_nudged_at timestamptz;
alter table public.pay_links
  add column transfer_copied_at timestamptz,
  add column transfer_nudged_at timestamptz;

-- The customer copied the account number or the amount (server only, rate-limited by its route).
create function public.mark_transfer_copied(p_kind text, p_token text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_kind = 'booking' then
    update public.bookings set transfer_copied_at = coalesce(transfer_copied_at, now())
    where view_token = p_token and pay_by = 'transfer' and status = 'held' and transfer_sent_at is null;
  elsif p_kind = 'link' then
    update public.pay_links set transfer_copied_at = coalesce(transfer_copied_at, now())
    where token = p_token and pay_by = 'transfer' and status = 'open' and transfer_sent_at is null;
  else
    return 'not_found';
  end if;
  return case when found then 'ok' else 'not_found' end;
end;
$$;
revoke all on function public.mark_transfer_copied(text, text) from public, anon, authenticated;
grant execute on function public.mark_transfer_copied(text, text) to service_role;

-- Transfers not marked as sent (owner only): open payment links from the last 30 days, and held
-- bookings from the last 3 days the owner hasn't cleared from "Didn't finish paying"; also ones the
-- owner said Not received, in case the money arrives later. Copied ones first.
create function public.unsent_transfers(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(x order by (x ->> 'copied_at') desc nulls last, x ->> 'created_at' desc)
    from (
      select jsonb_build_object('kind', 'booking', 'id', b.id, 'first_name', b.first_name, 'phone', b.phone,
               'kobo', b.deposit_kobo, 'for', b.service_name, 'starts_at', b.starts_at, 'ref', b.code,
               'token', b.view_token, 'created_at', b.created_at, 'copied_at', b.transfer_copied_at,
               'not_received', b.transfer_answer = 'not_received', 'expired', b.hold_expires_at <= now()) as x
      from public.bookings b
      where b.business_id = p_business and b.pay_by = 'transfer' and b.status = 'held'
        and (b.transfer_sent_at is null or b.transfer_answer = 'not_received')
        and b.created_at > now() - interval '3 days' and b.unpaid_seen_at is null
        and b.deposit_kobo is not null
      union all
      select jsonb_build_object('kind', 'link', 'id', p.id, 'first_name', coalesce(p.customer_name, 'Customer'), 'phone', p.phone,
               'kobo', p.amount_kobo, 'for', p.note, 'starts_at', null, 'ref', upper(p.token),
               'token', p.token, 'created_at', p.created_at, 'copied_at', p.transfer_copied_at,
               'not_received', p.transfer_answer = 'not_received', 'expired', false)
      from public.pay_links p
      where p.business_id = p_business and p.pay_by = 'transfer' and p.status = 'open'
        and (p.transfer_sent_at is null or p.transfer_answer = 'not_received')
        and p.created_at > now() - interval '30 days'
    ) w), '[]'::jsonb);
end;
$$;
revoke all on function public.unsent_transfers(uuid) from public, anon;
grant execute on function public.unsent_transfers(uuid) to authenticated;

-- Copied 10 minutes ago (within the last day), still not marked as sent, not yet nudged (server only).
create function public.transfers_to_nudge() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', w.kind, 'id', w.id)), '[]'::jsonb)
  from (
    select 'booking' as kind, b.id
    from public.bookings b
    where b.pay_by = 'transfer' and b.status = 'held' and b.transfer_sent_at is null and b.transfer_answer is null
      and b.transfer_nudged_at is null
      and b.transfer_copied_at <= now() - interval '10 minutes' and b.transfer_copied_at > now() - interval '1 day'
    union all
    select 'link', p.id
    from public.pay_links p
    where p.pay_by = 'transfer' and p.status = 'open' and p.transfer_sent_at is null and p.transfer_answer is null
      and p.transfer_nudged_at is null
      and p.transfer_copied_at <= now() - interval '10 minutes' and p.transfer_copied_at > now() - interval '1 day'
  ) w;
$$;

create function public.transfer_nudged(p_kind text, p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.bookings set transfer_nudged_at = now() where p_kind = 'booking' and id = p_id;
  update public.pay_links set transfer_nudged_at = now() where p_kind = 'link' and id = p_id;
$$;
revoke all on function public.transfers_to_nudge(), public.transfer_nudged(text, uuid) from public, anon, authenticated;
grant execute on function public.transfers_to_nudge(), public.transfer_nudged(text, uuid) to service_role;

-- How each link is paid, for "They paid me" on Money's transfer links.
create or replace function public.get_pay_links(p_business uuid, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees money' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', p.id, 'token', p.token, 'amount_kobo', p.amount_kobo, 'note', p.note, 'customer_name', p.customer_name,
        'status', p.status, 'paid_kobo', p.paid_kobo, 'fee_kobo', p.fee_kobo, 'tikka_kobo', p.tikka_kobo,
        'owner_fee_kobo', case when p.status = 'paid' then private.owner_fee(p.fee_payer, p.customer_fee_kobo, p.fee_kobo, p.tikka_kobo) end,
        'fee_payer', p.fee_payer,
        'paid_at', p.paid_at, 'created_at', p.created_at, 'claim_id', p.claim_id,
        'phone', coalesce(p.phone, (select l.phone from public.leads l where l.id = p.lead_id)), 'mode', p.paystack_mode,
        'sale_id', p.sale_id, 'receipt_token', (select s.receipt_token from public.sales s where s.id = p.sale_id),
        'pay_by', p.pay_by)
      order by p.created_at desc)
    from (select * from public.pay_links where business_id = p_business order by created_at desc limit least(greatest(p_limit, 1), 500)) p), '[]'::jsonb);
end;
$$;

-- "Didn't finish paying": say how each was to be paid, so a transfer one can be confirmed.
create or replace function public.unpaid_holds(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', h.id, 'first_name', h.first_name, 'phone', h.phone, 'service', h.service_name,
        'starts_at', h.starts_at, 'deposit_kobo', h.deposit_kobo, 'price_kobo', h.price_kobo,
        'created_at', h.created_at, 'tries', h.tries, 'pay_by', h.pay_by,
        'paid_kobo', coalesce((
          select t.amount_kobo from public.payment_tries t
          where t.reference like 'bk\_' || h.view_token || '\_%' order by t.created_at desc limit 1), null))
      order by h.created_at desc)
    from (
      select distinct on (b.phone) b.*,
             count(*) over (partition by b.phone) as tries
      from public.bookings b
      where b.business_id = p_business and b.status = 'held' and b.source = 'page'
        and b.hold_expires_at < now() and b.created_at > now() - interval '3 days'
        and b.unpaid_seen_at is null
        and not exists (
          select 1 from public.bookings n
          where n.business_id = p_business and n.phone = b.phone and n.created_at > b.created_at
            and n.status in ('booked', 'arrived'))
      order by b.phone, b.created_at desc
    ) h), '[]'::jsonb);
end;
$$;
