-- Partners (11 Dec 2026): people outside Tikka who bring businesses in (docs: the partner terms agreed
-- 7 Dec 2026, lawyer before signing). Tikka admin adds a partner with a code; their link is the same
-- usetikka.com/join/<code> as a business invite, and record_referral() now links a new business to a
-- partner when the code is a partner's. A partner earns ₦1,000 once when a business they brought takes
-- its first online deposit (live), and 30% of that business's Tikka Plus payments for its first 12
-- months. Tikka pays them by hand and records each payout here. Admins only; nothing for owners.

create table public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  phone text not null check (phone ~ '^\+234[0-9]{10}$'),
  code text not null unique check (code ~ '^[a-z0-9]{3,20}$'),
  note text check (char_length(note) <= 300),
  paused_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id)
);
alter table public.partners enable row level security;

create table public.partner_referrals (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  partner_id uuid not null references public.partners (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index partner_referrals_partner on public.partner_referrals (partner_id, created_at);
alter table public.partner_referrals enable row level security;

create table public.partner_payouts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  amount_kobo int not null check (amount_kobo between 100 and 100000000),
  paid_on date not null default (now() at time zone 'Africa/Lagos')::date,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id)
);
create index partner_payouts_partner on public.partner_payouts (partner_id, paid_on);
alter table public.partner_payouts enable row level security;
-- No direct access to any of the three: the functions below.

-- A business's invite code never matches a partner's (and the other way round).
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
    'rewarded', (select count(*) from public.referrals r where r.referrer_id = p_business and r.rewarded_at is not null));
end;
$$;

-- A new business that came through a link: a business's invite, else a partner's (not paused).
-- Quietly does nothing for an unknown code, its own code, a business older than 7 days, or one
-- already recorded either way.
create or replace function public.record_referral(p_business uuid, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  c text := lower(trim(coalesce(p_code, '')));
  ref uuid;
  partner uuid;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.businesses where id = p_business and created_at > now() - interval '7 days' and not is_demo)
     or exists (select 1 from public.referrals where referred_id = p_business)
     or exists (select 1 from public.partner_referrals where business_id = p_business) then
    return false;
  end if;
  select id into ref from public.businesses where referral_code = c and not is_demo;
  if ref is not null then
    if ref = p_business then return false; end if;
    insert into public.referrals (referrer_id, referred_id) values (ref, p_business) on conflict (referred_id) do nothing;
    return found;
  end if;
  select id into partner from public.partners where code = c and paused_at is null;
  if partner is null then return false; end if;
  insert into public.partner_referrals (business_id, partner_id) values (p_business, partner) on conflict (business_id) do nothing;
  return found;
end;
$$;

-- Add or change a partner. Answers {ok, id} or {ok: false, error}.
create function public.admin_save_partner(p_id uuid, p_name text, p_phone text, p_code text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n text := trim(coalesce(p_name, ''));
  c text := lower(trim(coalesce(p_code, '')));
  v_id uuid;
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if char_length(n) not between 2 and 60 then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  if coalesce(p_phone, '') !~ '^\+234[0-9]{10}$' then return jsonb_build_object('ok', false, 'error', 'phone'); end if;
  if c !~ '^[a-z0-9]{3,20}$' then return jsonb_build_object('ok', false, 'error', 'code'); end if;
  if exists (select 1 from public.businesses where referral_code = c)
     or exists (select 1 from public.partners where code = c and id is distinct from p_id) then
    return jsonb_build_object('ok', false, 'error', 'code_taken');
  end if;
  if p_id is null then
    insert into public.partners (name, phone, code, note, created_by)
    values (n, p_phone, c, nullif(left(trim(coalesce(p_note, '')), 300), ''), auth.uid())
    returning id into v_id;
  else
    update public.partners set name = n, phone = p_phone, code = c, note = nullif(left(trim(coalesce(p_note, '')), 300), '')
    where id = p_id returning id into v_id;
    if v_id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- Pause a partner (their link stops linking new businesses; what they earned stays) or start again.
create function public.admin_pause_partner(p_id uuid, p_paused boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  update public.partners set paused_at = case when p_paused then coalesce(paused_at, now()) end where id = p_id;
end;
$$;

-- A payout Tikka sent the partner by hand.
create function public.admin_record_partner_payout(p_partner uuid, p_amount_kobo int, p_paid_on date, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.partners where id = p_partner) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if p_amount_kobo is null or p_amount_kobo not between 100 and 100000000 then return jsonb_build_object('ok', false, 'error', 'amount'); end if;
  if p_paid_on is not null and (p_paid_on > today or p_paid_on < today - 366) then return jsonb_build_object('ok', false, 'error', 'date'); end if;
  insert into public.partner_payouts (partner_id, amount_kobo, paid_on, note, created_by)
  values (p_partner, p_amount_kobo, coalesce(p_paid_on, today), nullif(left(trim(coalesce(p_note, '')), 200), ''), auth.uid());
  return jsonb_build_object('ok', true);
end;
$$;

-- Every partner with the businesses they brought and what they've earned:
-- ₦1,000 for each business that has taken a live online deposit, and 30% of each business's paid
-- Tikka Plus within 12 months of joining. Owed = earned − paid out.
create function public.admin_partners() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc)
    from (
      select p.id, p.name, p.phone, p.code, p.note, p.paused_at, p.created_at,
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

revoke all on function public.admin_save_partner(uuid, text, text, text, text), public.admin_pause_partner(uuid, boolean),
  public.admin_record_partner_payout(uuid, int, date, text), public.admin_partners() from public, anon;
grant execute on function public.admin_save_partner(uuid, text, text, text, text), public.admin_pause_partner(uuid, boolean),
  public.admin_record_partner_payout(uuid, int, date, text), public.admin_partners() to authenticated;
