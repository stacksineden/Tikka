-- Drops come only with Tikka Plus (docs/PLAN_DEC_2026.md, Step 4, decided 5 Dec 2026):
--
-- * No free first drop for new businesses: the 'signup' voucher create_business() inserts is dropped
--   unless Tikka admin switches it back on (app_switches.first_drop_free, admin_set_first_drop_free()).
--   Unused free drops of existing businesses are removed by hand (scripts/remove-free-drops.sql),
--   only after the founder has seen the list.
-- * No single drops or season packs for anyone, founding members included (lawyer to see the change):
--   quote() no longer gives founding members a drop price; buy_pack() refuses everyone. A Plus
--   member's extra drop that month (plus_prices.extra_drop_kobo) stays. Drops and packs already paid
--   for keep working (their vouchers still count).

create table public.app_switches (
  id boolean primary key default true check (id),
  first_drop_free boolean not null default false,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz
);
alter table public.app_switches enable row level security;
insert into public.app_switches (id) values (true);

create function private.skip_signup_voucher() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.source = 'signup' and not coalesce((select s.first_drop_free from public.app_switches s), false) then
    return null;
  end if;
  return new;
end;
$$;
create trigger drop_vouchers_signup before insert on public.drop_vouchers for each row execute function private.skip_signup_voucher();
revoke all on function private.skip_signup_voucher() from public, anon, authenticated;

create function public.admin_set_first_drop_free(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  update public.app_switches set first_drop_free = p_on, changed_by = auth.uid(), changed_at = now() where id;
  return (select jsonb_build_object('first_drop_free', s.first_drop_free, 'changed_at', s.changed_at) from public.app_switches s);
end;
$$;
revoke all on function public.admin_set_first_drop_free(boolean) from public, anon;
grant execute on function public.admin_set_first_drop_free(boolean) to authenticated;

create function public.app_switch_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('first_drop_free', s.first_drop_free, 'changed_at', s.changed_at) from public.app_switches s;
$$;
revoke all on function public.app_switch_state() from public, anon, authenticated;
grant execute on function public.app_switch_state() to service_role;

-- The price of a drop: a voucher (Plus, a pack already bought, the guarantee, a gift), else Plus's extra
-- drop for members, else "get Plus". Founding members are no longer different.
create or replace function private.quote(p_business uuid, p_total int) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v public.drop_vouchers;
  t public.drop_tiers%rowtype;
  plus boolean := coalesce((select plus_until > now() from public.businesses where id = p_business), false);
  pr public.plus_prices%rowtype;
  largest int := (select max(max_cards) from public.drop_tiers where active and price_kobo > 0);
begin
  if p_total > largest then
    return jsonb_build_object('kind', 'contact', 'max', largest);
  end if;
  v := private.pick_voucher(p_business, p_total);
  if v.id is not null then
    return jsonb_build_object('kind', 'voucher', 'tier', v.tier_id, 'voucher_id', v.id, 'source', v.source);
  end if;
  select * into t from public.drop_tiers where active and price_kobo > 0 and max_cards >= p_total order by max_cards limit 1;
  select * into pr from public.plus_prices where id = 'monthly';
  if plus then
    return jsonb_build_object('kind', 'paid', 'tier', t.id, 'amount_kobo', pr.extra_drop_kobo, 'plus_extra', true);
  end if;
  return jsonb_build_object('kind', 'plus', 'tier', t.id, 'plus_kobo', pr.price_kobo);
end;
$$;

create or replace function public.buy_pack(p_business uuid, p_pack text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can buy drops' using errcode = 'insufficient_privilege';
  end if;
  raise exception 'Season packs aren''t sold any more: drops come with Tikka Plus' using errcode = 'insufficient_privilege';
end;
$$;

-- Tikka admin gifts a month of Plus (partners and ambassadors bring businesses in): the days added
-- from today or from when Plus ends, and that month's drop, ending with it. Logged on plus_gifts.
create table public.plus_gifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  days int not null check (days between 1 and 366),
  note text check (char_length(note) <= 200),
  given_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.plus_gifts enable row level security;

create function public.admin_gift_plus(p_business uuid, p_days int default 30, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz;
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if p_days is null or p_days not between 1 and 366 then
    raise exception 'Between 1 and 366 days' using errcode = 'check_violation';
  end if;
  update public.businesses
  set plus_until = greatest(coalesce(plus_until, now()), now()) + make_interval(days => p_days)
  where id = p_business and not is_demo
  returning plus_until into v_until;
  if v_until is null then
    raise exception 'Business not found' using errcode = 'no_data_found';
  end if;
  insert into public.drop_vouchers (business_id, tier_id, source, expires_at)
  values (p_business, (private.paid_tier()).id, 'plus', v_until);
  insert into public.plus_gifts (business_id, days, note, given_by) values (p_business, p_days, left(nullif(trim(coalesce(p_note, '')), ''), 200), auth.uid());
  return jsonb_build_object('until', v_until);
end;
$$;
revoke all on function public.admin_gift_plus(uuid, int, text) from public, anon;
grant execute on function public.admin_gift_plus(uuid, int, text) to authenticated;
