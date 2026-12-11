-- Partners, part 2 (11 Dec 2026):
-- * Each partner has a private page (usetikka.com/p/<token>): what's in it for them, their link, the
--   businesses that joined through it and what each has earned them, and what Tikka has paid.
--   partner_page() is server only and never returns a phone number.
-- * Setup asks "Did someone tell you about Tikka?": referral_who() says whose code it is (a business's
--   invite or a partner's), server only, so setup can show "Ada Okoro's code".
-- * Tikka admin can link a business to a partner by hand (one the link missed).
-- * my_referral() also lists the businesses an owner invited, for their Invite page.

alter table public.partners
  add column page_token text not null unique default encode(extensions.gen_random_bytes(12), 'hex');

-- The partner's own page.
create function public.partner_page(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.partners;
begin
  select * into p from public.partners where page_token = p_token;
  if p.id is null then return null; end if;
  return (
    select jsonb_build_object(
      'name', p.name, 'code', p.code, 'paused', p.paused_at is not null, 'since', p.created_at,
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

-- Whose code is this? {kind: 'business' | 'partner', name}, or null. Paused partners, demo and
-- suspended businesses aren't anyone's.
create function public.referral_who(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('kind', 'business', 'name', name) from public.businesses
     where referral_code = lower(trim(coalesce(p_code, ''))) and not is_demo and not suspended),
    (select jsonb_build_object('kind', 'partner', 'name', name) from public.partners
     where code = lower(trim(coalesce(p_code, ''))) and paused_at is null));
$$;

-- Tikka admin links a business to a partner by hand (the link was missed: another browser, too late).
-- Never one already linked to a partner or invited by a business, never a demo business.
create function public.admin_link_partner_business(p_partner uuid, p_slug text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b uuid;
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.partners where id = p_partner) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select id into b from public.businesses where slug = lower(trim(coalesce(p_slug, ''))) and not is_demo;
  if b is null then return jsonb_build_object('ok', false, 'error', 'no_business'); end if;
  if exists (select 1 from public.partner_referrals where business_id = b) or exists (select 1 from public.referrals where referred_id = b) then
    return jsonb_build_object('ok', false, 'error', 'already_linked');
  end if;
  insert into public.partner_referrals (business_id, partner_id) values (b, p_partner);
  return jsonb_build_object('ok', true);
end;
$$;

-- The owner's invite code, how many joined and earned a month, and who they are.
create or replace function public.my_referral(p_business uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner' using errcode = 'insufficient_privilege';
  end if;
  select referral_code into v_code from public.businesses where id = p_business for update;
  if v_code is null then
    loop
      v_code := lower(substr(translate(encode(extensions.gen_random_bytes(8), 'base64'), '+/=', ''), 1, 6));
      exit when v_code ~ '^[a-z0-9]{6}$'
        and not exists (select 1 from public.businesses where referral_code = v_code)
        and not exists (select 1 from public.partners p where p.code = v_code);
    end loop;
    update public.businesses set referral_code = v_code where id = p_business;
  end if;
  return jsonb_build_object(
    'code', v_code,
    'joined', (select count(*) from public.referrals r where r.referrer_id = p_business),
    'rewarded', (select count(*) from public.referrals r where r.referrer_id = p_business and r.rewarded_at is not null),
    'businesses', coalesce((
      select jsonb_agg(jsonb_build_object('name', b.name, 'joined_at', r.created_at, 'rewarded_at', r.rewarded_at,
                                          'active', private.is_active(b.id)) order by r.created_at desc)
      from public.referrals r join public.businesses b on b.id = r.referred_id
      where r.referrer_id = p_business), '[]'::jsonb));
end;
$$;

-- admin_partners() also returns each partner's page token (for "Their page" and the WhatsApp message).
-- Every partner with the businesses they brought and what they've earned:
-- ₦1,000 for each business that has taken a live online deposit, and 30% of each business's paid
-- Tikka Plus within 12 months of joining. Owed = earned − paid out.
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

revoke all on function public.partner_page(text), public.referral_who(text) from public, anon, authenticated;
grant execute on function public.partner_page(text), public.referral_who(text) to service_role;
revoke all on function public.admin_link_partner_business(uuid, text) from public, anon;
grant execute on function public.admin_link_partner_business(uuid, text) to authenticated;
