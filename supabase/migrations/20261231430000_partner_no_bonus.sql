-- Partners earn only from Tikka Plus (decided 14 Dec 2026): 30% of each business's Tikka Plus
-- payments for its first 12 months. The ₦1,000 bonus at a business's first deposit is gone: with
-- direct transfers Tikka earns nothing on a deposit, so it came out of Tikka's pocket. No bonus was
-- ever paid. bonus_kobo stays in the answers as 0 so older code reads it safely; the first deposit
-- is still returned, as a step the partner can see.

CREATE OR REPLACE FUNCTION public.admin_partners()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc)
    from (
      select p.id, p.name, p.phone, p.code, p.page_token, p.note, p.paused_at, p.created_at,
        p.bank_code, p.bank_name, p.account_number, p.account_name, p.bank_set_at,
        coalesce(bz.list, '[]'::jsonb) as businesses,
        coalesce(bz.bonus_kobo, 0) as bonus_kobo,
        coalesce(bz.share_kobo, 0) as share_kobo,
        coalesce(po.paid_kobo, 0) as paid_out_kobo,
        coalesce(po.list, '[]'::jsonb) as payouts
      from public.partners p
      left join lateral (
        select jsonb_agg(jsonb_build_object(
                 'id', b.id, 'name', b.name, 'slug', b.slug, 'joined_at', r.created_at,
                 'active', private.is_active(b.id), 'suspended', b.suspended,
                 'first_deposit_at', d.first_at, 'plus_kobo', coalesce(pl.kobo, 0),
                 'plus_until', b.plus_until) order by r.created_at desc) as list,
               0::bigint as bonus_kobo,
               sum(round(coalesce(pl.kobo, 0) * 0.3)) as share_kobo
        from public.partner_referrals r
        join public.businesses b on b.id = r.business_id
        left join lateral (
          select min(k.deposit_paid_at) as first_at from public.bookings k
          where k.business_id = b.id and k.deposit_paid_at is not null and (k.deposit_mode = 'live' or k.pay_by = 'transfer')) d on true
        left join lateral (
          select sum(y.amount_kobo) as kobo from public.payments y
          where y.business_id = b.id and y.kind = 'plus' and y.status = 'paid'
            and y.paid_at < r.created_at + interval '12 months') pl on true
        where r.partner_id = p.id
      ) bz on true
      left join lateral (
        select sum(o.amount_kobo) as paid_kobo,
               jsonb_agg(jsonb_build_object('amount_kobo', o.amount_kobo, 'paid_on', o.paid_on, 'note', o.note) order by o.paid_on desc, o.created_at desc) as list
        from public.partner_payouts o where o.partner_id = p.id
      ) po on true
    ) x), '[]'::jsonb);
end;
$function$

;

CREATE OR REPLACE FUNCTION public.partner_page(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.partners;
begin
  select * into p from public.partners where page_token = p_token;
  if p.id is null then return null; end if;
  return (
    select jsonb_build_object(
      'name', p.name, 'code', p.code, 'paused', p.paused_at is not null, 'since', p.created_at,
      'bank', case when p.account_number is null then null else jsonb_build_object('bank_name', p.bank_name, 'last4', right(p.account_number, 4), 'account_name', p.account_name) end,
      'businesses', coalesce(x.list, '[]'::jsonb),
      'bonus_kobo', coalesce(x.bonus_kobo, 0), 'share_kobo', coalesce(x.share_kobo, 0),
      'paid_out_kobo', coalesce((select sum(amount_kobo) from public.partner_payouts where partner_id = p.id), 0),
      'payouts', coalesce((select jsonb_agg(jsonb_build_object('amount_kobo', o.amount_kobo, 'paid_on', o.paid_on) order by o.paid_on desc, o.created_at desc)
                           from public.partner_payouts o where o.partner_id = p.id), '[]'::jsonb))
    from (
      select jsonb_agg(jsonb_build_object(
               'name', b.name, 'slug', case when b.suspended then null else b.slug end, 'joined_at', r.created_at,
               'ends_at', r.created_at + interval '12 months',
               'first_deposit_at', d.first_at, 'plus_kobo', coalesce(pl.kobo, 0),
               'on_plus', coalesce(b.plus_until > now(), false)) order by r.created_at desc) as list,
             0::bigint as bonus_kobo,
             sum(round(coalesce(pl.kobo, 0) * 0.3)) as share_kobo
      from public.partner_referrals r
      join public.businesses b on b.id = r.business_id
      left join lateral (
        select min(k.deposit_paid_at) as first_at from public.bookings k
        where k.business_id = b.id and k.deposit_paid_at is not null and (k.deposit_mode = 'live' or k.pay_by = 'transfer')) d on true
      left join lateral (
        select sum(y.amount_kobo) as kobo from public.payments y
        where y.business_id = b.id and y.kind = 'plus' and y.status = 'paid'
          and y.paid_at < r.created_at + interval '12 months') pl on true
      where r.partner_id = p.id
    ) x);
end;
$function$

;

