-- What counts as an active business (founder, 24 Dec 2026): one that uses Tikka, not only one whose
-- customers book online. Most customers still start on WhatsApp and the owner adds the booking.
--
-- Active = its page has 3+ photos and a priced service, and in the last 14 days it did any of:
--   - a customer booked online (page or Tikka);
--   - the owner added a booking;
--   - a payment link was paid;
--   - a payment or sale was recorded;
--   - a Tikka was used at the counter.
-- Times on hold that were never paid, and cancelled bookings, never count. Bookings on and the link in
-- the bio are still shown in /admin, but no longer needed. Tikka's own businesses (the owner is a
-- Tikka admin) are left out.
--
-- The free month for inviting a business keeps the old rule (private.earns_invite()): an owner adding
-- one booking herself mustn't be enough to earn someone a free month of Tikka Plus.

create function private.tikkas_own(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m join public.profiles p on p.user_id = m.user_id
                 where m.business_id = p_business and m.role = 'owner' and p.is_admin);
$$;

create or replace function private.active_checks(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'page', (select count(*) from public.business_portfolio f where f.business_id = b.id and f.kind = 'photo') >= 3
            and exists (select 1 from public.business_services v where v.business_id = b.id and v.price_kind <> 'ask' and v.price_kobo is not null),
    'bookings', exists (select 1 from public.booking_settings s where s.business_id = b.id and s.enabled),
    'bio', b.bio_link_at is not null,
    'booked', u.online > 0,
    'online', u.online, 'added', u.added, 'links_paid', u.links_paid, 'sales', u.sales, 'redeemed', u.redeemed,
    'used', u.online + u.added + u.links_paid + u.sales + u.redeemed > 0,
    'last_booking', (select max(k.created_at) from public.bookings k where k.business_id = b.id and k.source in ('page', 'tikka')
                     and k.status in ('booked', 'arrived')))
  from public.businesses b
  cross join lateral (select
    (select count(*) from public.bookings k where k.business_id = b.id and k.source in ('page', 'tikka')
       and k.status in ('booked', 'arrived') and k.created_at > now() - interval '14 days') as online,
    (select count(*) from public.bookings k where k.business_id = b.id and k.source = 'owner'
       and k.status in ('booked', 'arrived') and k.created_at > now() - interval '14 days') as added,
    (select count(*) from public.pay_links l where l.business_id = b.id and l.status = 'paid'
       and l.paid_at > now() - interval '14 days') as links_paid,
    (select count(*) from public.sales s where s.business_id = b.id and s.created_at > now() - interval '14 days') as sales,
    (select count(*) from public.claims c join public.drops d on d.id = c.drop_id
       where d.business_id = b.id and c.redeemed_at > now() - interval '14 days') as redeemed) u
  where b.id = p_business;
$$;

create or replace function private.is_active(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((c ->> 'page')::boolean and (c ->> 'used')::boolean, false) and not private.tikkas_own(p_business)
  from private.active_checks(p_business) c;
$$;

-- The rule for an invite's free month, unchanged since 27 Nov 2026.
create function private.earns_invite(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((c ->> 'page')::boolean and (c ->> 'bookings')::boolean and (c ->> 'bio')::boolean and (c ->> 'booked')::boolean, false)
  from private.active_checks(p_business) c;
$$;
revoke all on function private.tikkas_own(uuid), private.earns_invite(uuid) from public, anon, authenticated;

create or replace function public.admin_active_businesses() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(x.j order by (x.j ->> 'active')::boolean desc, x.j ->> 'name')
    from (
      select jsonb_build_object('id', b.id, 'name', b.name, 'slug', b.slug, 'city', b.city, 'created_at', b.created_at,
                                'active', private.is_active(b.id)) || private.active_checks(b.id) as j
      from public.businesses b
      where not b.is_demo and not b.suspended and not private.tikkas_own(b.id)
    ) x), '[]'::jsonb);
end;
$$;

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
                                          'active', private.earns_invite(b.id)) order by r.created_at desc)
      from public.referrals r join public.businesses b on b.id = r.referred_id
      where r.referrer_id = p_business), '[]'::jsonb));
end;
$$;

create or replace function public.reward_referrals() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_until timestamptz;
  n int := 0;
begin
  for r in select * from public.referrals where rewarded_at is null for update skip locked loop
    if private.earns_invite(r.referred_id)
       and exists (select 1 from public.businesses where id = r.referrer_id and not suspended and not is_demo) then
      update public.businesses set plus_until = greatest(coalesce(plus_until, now()), now()) + interval '30 days'
      where id = r.referrer_id returning plus_until into v_until;
      insert into public.drop_vouchers (business_id, tier_id, source, expires_at)
      values (r.referrer_id, (private.paid_tier()).id, 'plus', v_until);
      update public.referrals set rewarded_at = now() where id = r.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
