-- The admin day log (28 Nov 2026): one business's day on one screen, so Tikka can help an owner
-- without tracing their bookings, sales and pay links by hand. Built from what's already saved:
-- bookings (made, marked arrived or no-show, moved, cancelled, deposit paid), sales (made), sale
-- payments, and pay links (made, paid, cancelled). Changes to a sale's total or a removed sale aren't
-- recorded anywhere yet, so they don't show. Phone numbers show only their last 4 digits. Admins only.

create function public.admin_day_log(p_business uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0 timestamptz := (p_day::timestamp at time zone 'Africa/Lagos');
  d1 timestamptz := ((p_day + 1)::timestamp at time zone 'Africa/Lagos');
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'business', (select jsonb_build_object('id', z.id, 'name', z.name, 'slug', z.slug) from public.businesses z where z.id = p_business),
    -- The day's appointments, whenever they were made.
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', b.id, 'starts_at', b.starts_at, 'name', b.first_name, 'phone', right(b.phone, 4), 'service', b.service_name, 'detail', b.detail,
          'status', b.status, 'source', b.source, 'price_kobo', b.price_kobo, 'deposit_kobo', b.deposit_paid_kobo, 'deposit_method', b.deposit_method,
          'paid_in_full', b.paid_in_full,
          'sale_total_kobo', s.total_kobo,
          'sale_paid_kobo', (select coalesce(sum(p.kobo), 0) from public.sale_payments p where p.sale_id = s.id))
        order by b.starts_at)
      from public.bookings b
      left join public.sales s on s.booking_id = b.id
      where b.business_id = p_business and b.starts_at >= d0 and b.starts_at < d1 and b.status <> 'held'), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(e order by (e ->> 'at')) from (
        select jsonb_build_object('at', b.created_at, 'kind', 'booking_made', 'name', b.first_name, 'phone', right(b.phone, 4), 'what', b.service_name,
               'when', b.starts_at, 'source', b.source, 'kobo', b.price_kobo) e
        from public.bookings b where b.business_id = p_business and b.created_at >= d0 and b.created_at < d1 and b.status <> 'held'
        union all
        select jsonb_build_object('at', b.marked_at, 'kind', 'booking_' || b.status, 'name', b.first_name, 'what', b.service_name)
        from public.bookings b where b.business_id = p_business and b.marked_at >= d0 and b.marked_at < d1 and b.status in ('arrived', 'no_show')
        union all
        select jsonb_build_object('at', b.moved_at, 'kind', 'booking_moved', 'name', b.first_name, 'what', b.service_name, 'when', b.starts_at)
        from public.bookings b where b.business_id = p_business and b.moved_at >= d0 and b.moved_at < d1
        union all
        select jsonb_build_object('at', b.cancelled_at, 'kind', 'booking_cancelled', 'name', b.first_name, 'what', b.service_name, 'when', b.starts_at)
        from public.bookings b where b.business_id = p_business and b.cancelled_at >= d0 and b.cancelled_at < d1
        union all
        select jsonb_build_object('at', b.deposit_paid_at, 'kind', 'deposit', 'name', b.first_name, 'what', b.service_name,
               'kobo', b.deposit_paid_kobo, 'method', coalesce(b.deposit_method, 'online'))
        from public.bookings b where b.business_id = p_business and b.deposit_paid_at >= d0 and b.deposit_paid_at < d1
          and b.deposit_paid_kobo is not null and b.status <> 'held'
        union all
        select jsonb_build_object('at', s.at, 'kind', case when s.booking_id is null then 'sale_made' else 'booking_settled' end,
               'name', s.name, 'phone', right(s.phone, 4), 'what', s.item, 'kobo', s.total_kobo,
               'linked_deposit', exists (select 1 from public.pay_links l join public.bookings k on k.deposit_pay_link = l.id where l.sale_id = s.id))
        from public.sales s where s.business_id = p_business and s.at >= d0 and s.at < d1
        union all
        select jsonb_build_object('at', p.at, 'kind', 'payment', 'name', s.name, 'what', s.item, 'kobo', p.kobo, 'method', p.method,
               'linked_deposit', exists (select 1 from public.pay_links l join public.bookings k on k.deposit_pay_link = l.id where l.sale_id = s.id))
        from public.sale_payments p join public.sales s on s.id = p.sale_id
        where s.business_id = p_business and p.at >= d0 and p.at < d1
        union all
        select jsonb_build_object('at', l.created_at, 'kind', 'link_made', 'name', l.customer_name, 'phone', right(l.phone, 4), 'what', l.note, 'kobo', l.amount_kobo, 'mode', l.paystack_mode)
        from public.pay_links l where l.business_id = p_business and l.created_at >= d0 and l.created_at < d1
        union all
        select jsonb_build_object('at', l.paid_at, 'kind', 'link_paid', 'name', l.customer_name, 'what', l.note, 'kobo', l.paid_kobo, 'mode', l.paystack_mode)
        from public.pay_links l where l.business_id = p_business and l.paid_at >= d0 and l.paid_at < d1
        union all
        select jsonb_build_object('at', l.cancelled_at, 'kind', 'link_cancelled', 'name', l.customer_name, 'what', l.note, 'kobo', l.amount_kobo)
        from public.pay_links l where l.business_id = p_business and l.cancelled_at >= d0 and l.cancelled_at < d1
      ) x), '[]'::jsonb),
    -- Everything still owed on its sales today, whenever the sale was made.
    'owed', coalesce((
      select jsonb_agg(jsonb_build_object('name', s.name, 'what', s.item, 'at', s.at, 'owed_kobo', s.total_kobo - paid) order by s.at)
      from (select s.*, (select coalesce(sum(p.kobo), 0) from public.sale_payments p where p.sale_id = s.id) paid
            from public.sales s where s.business_id = p_business) s
      where s.total_kobo > s.paid), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_day_log(uuid, date) from public, anon;
grant execute on function public.admin_day_log(uuid, date) to authenticated;
