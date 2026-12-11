-- Partners' bank accounts (11 Dec 2026): where Tikka sends a partner's money. Tikka admin types the bank
-- and the 10-digit account number (the partner sends them on WhatsApp); the server asks the bank for the
-- account name through Paystack before saving, when it can. Admins see the full number (to pay); the
-- partner's own page shows only the bank, the last 4 digits and the name, so they can spot a mistake.

alter table public.partners
  add column bank_code text check (bank_code is null or char_length(bank_code) between 1 and 20),
  add column bank_name text check (bank_name is null or char_length(bank_name) between 2 and 80),
  add column account_number text check (account_number is null or account_number ~ '^[0-9]{10}$'),
  add column account_name text check (account_name is null or char_length(account_name) between 2 and 120),
  add column bank_set_at timestamptz,
  add constraint partners_bank_complete check ((account_number is null) = (bank_name is null));

-- Save (or, with a null number, remove) a partner's bank account. {ok} or {ok: false, error: not_found | bank | number}.
create function public.admin_save_partner_bank(p_id uuid, p_bank_code text, p_bank_name text, p_number text, p_account_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n text := nullif(regexp_replace(coalesce(p_number, ''), '[^0-9]', '', 'g'), '');
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.partners where id = p_id) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if n is null then
    update public.partners set bank_code = null, bank_name = null, account_number = null, account_name = null, bank_set_at = null where id = p_id;
    return jsonb_build_object('ok', true);
  end if;
  if n !~ '^[0-9]{10}$' then return jsonb_build_object('ok', false, 'error', 'number'); end if;
  if char_length(trim(coalesce(p_bank_name, ''))) < 2 then return jsonb_build_object('ok', false, 'error', 'bank'); end if;
  update public.partners
     set bank_code = nullif(trim(coalesce(p_bank_code, '')), ''), bank_name = left(trim(p_bank_name), 80), account_number = n,
         account_name = nullif(left(trim(coalesce(p_account_name, '')), 120), ''), bank_set_at = now()
   where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- admin_partners() with the bank account.
create or replace function public.admin_partners() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
               sum(case when d.first_at is not null then 100000 else 0 end) as bonus_kobo,
               sum(round(coalesce(pl.kobo, 0) * 0.3)) as share_kobo
        from public.partner_referrals r
        join public.businesses b on b.id = r.business_id
        left join lateral (
          select min(k.deposit_paid_at) as first_at from public.bookings k
          where k.business_id = b.id and k.deposit_paid_at is not null and k.deposit_mode = 'live') d on true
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
$$;

-- partner_page() with the bank, the last 4 digits and the name (never the full number).
create or replace function public.partner_page(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
             sum(case when d.first_at is not null then 100000 else 0 end) as bonus_kobo,
             sum(round(coalesce(pl.kobo, 0) * 0.3)) as share_kobo
      from public.partner_referrals r
      join public.businesses b on b.id = r.business_id
      left join lateral (
        select min(k.deposit_paid_at) as first_at from public.bookings k
        where k.business_id = b.id and k.deposit_paid_at is not null and k.deposit_mode = 'live') d on true
      left join lateral (
        select sum(y.amount_kobo) as kobo from public.payments y
        where y.business_id = b.id and y.kind = 'plus' and y.status = 'paid'
          and y.paid_at < r.created_at + interval '12 months') pl on true
      where r.partner_id = p.id
    ) x);
end;
$$;

revoke all on function public.admin_save_partner_bank(uuid, text, text, text, text) from public, anon;
grant execute on function public.admin_save_partner_bank(uuid, text, text, text, text) to authenticated;
