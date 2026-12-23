-- A regular cost the owner stops keeps the days before it was stopped (23 Dec 2026). Stopping the rent
-- in January took it out of October too, so "kept" went up in months already finished: wrong on Money
-- and the monthly report, and not something to give a bank (the business statement, lib/statement.ts).
-- One added and stopped the same day (a mistake) still never counts
-- (regularDates() in lib/ledger.ts counts the days before the day it stopped).

create or replace function private.ledger_json(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  since timestamptz := now() - interval '400 days';
begin
  return jsonb_build_object(
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'at', s.at, 'name', s.name, 'item', s.item, 'total_kobo', s.total_kobo, 'booking_id', s.booking_id,
          'phone', s.phone, 'receipt_token', s.receipt_token, 'added_label', s.added_label, 'added_kobo', s.added_kobo,
          -- Packages: the sale that bought one, or a visit used from one (nothing to collect).
          'package_id', (select c.id from public.customer_packages c where c.sale_id = s.id limit 1),
          'package_use', (select u.package_id from public.package_uses u where u.sale_id = s.id),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                                from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb))
        order by s.at)
      from public.sales s
      where s.business_id = p_business and s.at >= since
        and not exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id))), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'kind', e.kind, 'kobo', e.kobo) order by e.at)
      from public.expenses e where e.business_id = p_business and e.at >= since), '[]'::jsonb),
    'regular', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at is null), '[]'::jsonb),
    -- Stopped ones still count on the days before they were stopped. Their own key, so code from before
    -- this never counts them after.
    'stopped', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at, 'until', r.ended_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at >= since), '[]'::jsonb),
    'pay_links', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'paid_at', l.paid_at, 'kobo', l.paid_kobo, 'note', l.note, 'claim_id', l.claim_id,
          'name', coalesce(l.customer_name, d.first_name), 'phone', coalesce(l.phone, d.phone)) order by l.paid_at)
      from public.pay_links l left join public.leads d on d.id = l.lead_id
      where l.business_id = p_business and l.status = 'paid' and l.sale_id is null and l.paid_at >= since and l.paystack_mode = 'live'
        and not private.link_on_booking(l.id)), '[]'::jsonb));
end;
$$;
