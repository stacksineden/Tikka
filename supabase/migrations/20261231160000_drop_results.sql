-- Drop results (docs/PLAN_DEC_2026.md, Step 12, 5 Dec 2026):
-- * A drop that came with Tikka Plus says so ('plus'), instead of "Free drop".
-- * Money from bookings made with the drop's Tikkas counts: paid deposits (unless the deposit was a
--   payment link on one of these Tikkas, which drop_paid_online() already counts) and what was paid
--   on each booking's sale.
-- * "Share my Tikka" taps are link activity ('share', one per visitor per day, never the team),
--   counted in the results.
-- Poster QR results come from get_drop_stats().qr_by_poster, which already existed.

alter table public.events drop constraint events_type_check;
alter table public.events add constraint events_type_check check (type in ('view', 'unwrap', 'claim_tap', 'claim_continue', 'claim_completed', 'redeemed', 'reviewed', 'sold_out_view', 'notify_subscribed', 'followup_tap', 'poster_scan', 'share'));

create or replace function public.record_drop_event(p_drop uuid, p_type text, p_source text, p_visitor_hash text, p_poster uuid default null, p_user uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.drops%rowtype;
begin
  select * into d from public.drops where id = p_drop and status in ('published', 'ended_early');
  if not found or p_type not in ('view', 'unwrap', 'claim_tap', 'claim_continue', 'share') then
    return;
  end if;
  -- The owner or staff checking their own link.
  if p_user is not null and exists (
    select 1 from public.business_members m where m.business_id = d.business_id and m.user_id = p_user
  ) then
    return;
  end if;
  -- Views and shares: once per visitor per day (WAT).
  if p_type in ('view', 'share') and exists (
    select 1 from public.events e where e.drop_id = p_drop and e.type = p_type and e.visitor_hash = p_visitor_hash
      and (e.created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
  ) then
    return;
  end if;
  insert into public.events (drop_id, business_id, type, source, visitor_hash, poster_id)
  values (p_drop, d.business_id, p_type, p_source, p_visitor_hash,
          (select p.id from public.posters p where p.id = p_poster and p.business_id = d.business_id));
end;
$$;
revoke all on function public.record_drop_event(uuid, text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_drop_event(uuid, text, text, text, uuid, uuid) to service_role;

create or replace function public.get_drop_report_data(p_drop uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.drops%rowtype;
  v public.drop_vouchers%rowtype;
begin
  select * into d from public.drops where id = p_drop;
  if not found or not private.is_owner(d.business_id) then
    raise exception 'Only the owner sees the report' using errcode = 'insufficient_privilege';
  end if;
  select * into v from public.drop_vouchers where id = d.voucher_id;
  return jsonb_build_object(
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', c.kind,
        'redeemed', c.redeemed_at is not null,
        'bill_kobo', c.bill_amount_kobo,
        'customer_status', c.customer_status,
        'reward_kind', coalesce(r.kind, d.bounce_back ->> 'kind', 'percent_off'),
        'reward_value', coalesce(r.value, (d.bounce_back ->> 'value')::numeric),
        'cost_kobo', r.cost_kobo))
      from public.claims c
      left join public.cards k on k.id = c.card_id
      left join public.rewards r on r.id = k.reward_id
      where c.drop_id = p_drop), '[]'),
    'fee', case
      when d.paid_with = 'payment' then jsonb_build_object('kind', 'paid', 'amount_kobo',
        (select coalesce(sum(p.amount_kobo), 0) from public.payments p where p.drop_id = p_drop and p.status = 'paid'))
      when v.source = 'plus' then jsonb_build_object('kind', 'plus')
      when v.source = 'pack' then jsonb_build_object('kind', 'pack')
      when v.source = 'guarantee' then jsonb_build_object('kind', 'earned')
      when v.source = 'admin' then jsonb_build_object('kind', 'gift')
      when v.source = 'paid' then jsonb_build_object('kind', 'paid', 'amount_kobo', (select t.price_kobo from public.drop_tiers t where t.id = v.tier_id))
      else jsonb_build_object('kind', 'free')
    end,
    'booking_kobo', coalesce((
      select sum(
        case when b.deposit_pay_link is not null and exists (select 1 from public.pay_links pl where pl.id = b.deposit_pay_link and pl.claim_id is not null)
             then 0 else coalesce(b.deposit_paid_kobo, 0) end
        + coalesce((select sum(sp.kobo) from public.sales s join public.sale_payments sp on sp.sale_id = s.id where s.booking_id = b.id), 0))
      from public.bookings b join public.claims c on c.id = b.claim_id
      where c.drop_id = p_drop), 0),
    'bookings', (select count(*) from public.bookings b join public.claims c on c.id = b.claim_id where c.drop_id = p_drop and b.status not in ('cancelled', 'held')),
    'shares', (select count(*) from public.events e where e.drop_id = p_drop and e.type = 'share')
  );
end;
$$;
revoke all on function public.get_drop_report_data(uuid) from public, anon;
grant execute on function public.get_drop_report_data(uuid) to authenticated;
