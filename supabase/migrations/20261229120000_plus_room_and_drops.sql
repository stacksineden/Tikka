-- Tikka Plus, round two (decided 3 Dec 2026).
--
-- 1. Room for photos: every month of Plus gives room for 60 new uploads on top of what's already on
--    the page, up to 300 photos and videos in all (8 videos). Removing a photo doesn't give an upload
--    back: uploads are counted in portfolio_adds, which only ever grows. Founding members, season packs
--    and paid drops keep their room for 60 in all, as before. When Plus ends nothing is hidden or
--    deleted; uploads go back to the free limit (20).
-- 2. Drops: single drops and season packs are on sale only to founding members (at their founding
--    prices, as the terms promise). Everyone else runs drops with Tikka Plus: the month's drop is
--    included (drop_vouchers.source = 'plus'), and another drop in the same month costs
--    plus_prices.extra_drop_kobo (₦5,000). The free first drop stays for everyone; drops a business
--    already has (packs, earned, gifted, paid) still work. Without Plus or a drop to use, publishing
--    answers {kind: 'plus'}: get Plus to run it.

-- ------------------------------------------------------------- room for photos

create table public.portfolio_adds (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('photo', 'video')),
  at timestamptz not null default now()
);
create index portfolio_adds_business_at on public.portfolio_adds (business_id, at);
alter table public.portfolio_adds enable row level security;

-- What's on pages now counts as uploaded when it was added (the last 30 days matter).
insert into public.portfolio_adds (business_id, kind, at)
select business_id, kind, created_at from public.business_portfolio where created_at > now() - interval '31 days';

create function private.note_portfolio_add() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.portfolio_adds (business_id, kind) values (new.business_id, new.kind);
  return new;
end;
$$;
create trigger note_portfolio_add after insert on public.business_portfolio
for each row execute function private.note_portfolio_add();

-- When this month of Plus started (Plus is bought 30 days at a time, so months count back from its
-- end). Null without Plus.
create function private.plus_month_start(p_business uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select b.plus_until - interval '30 days' * ceil(extract(epoch from (b.plus_until - now())) / (30 * 86400))
  from public.businesses b where b.id = p_business and b.plus_until > now();
$$;

-- Room for 60 in all that isn't Plus: a founding member, a season pack or paid drop waiting, or a paid
-- drop from publishing until 7 days after it ends (private.portfolio_window() without Plus).
create function private.open_without_plus(p_business uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce((select founding_member from public.business_private where business_id = p_business), false) then
    return true;
  end if;
  if exists (
    select 1 from public.drop_vouchers v
    where v.business_id = p_business and v.source in ('pack', 'paid') and v.used_by_drop_id is null
      and (v.expires_at is null or v.expires_at > now())
  ) then
    return true;
  end if;
  return coalesce((
    select max(d.ends_at) + interval '7 days' > now()
    from public.drops d left join public.drop_vouchers v on v.id = d.voucher_id
    where d.business_id = p_business and d.status in ('published', 'ended_early')
      and (d.paid_with = 'payment' or (d.paid_with = 'voucher' and v.source not in ('signup', 'plus')))), false);
end;
$$;

-- The room right now: {items, videos, added, per_month, max, plus}. `items` is the most the page can
-- hold at this moment (with Plus: what's there plus what's left of this month's 60, never above 300).
create function private.portfolio_room(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  n int;
  base int := case when private.open_without_plus(p_business) then 60 else 20 end;
  start timestamptz := private.plus_month_start(p_business);
  added int := 0;
begin
  select count(*) into n from public.business_portfolio where business_id = p_business;
  if start is null then
    return jsonb_build_object('items', base, 'videos', case when base = 60 then 8 else 3 end, 'plus', false);
  end if;
  select count(*) into added from public.portfolio_adds where business_id = p_business and at >= start;
  return jsonb_build_object(
    'items', least(300, greatest(base, n + greatest(0, 60 - added))),
    'videos', 8, 'plus', true, 'added', added, 'per_month', 60, 'max', 300,
    'month_ends', start + interval '30 days');
end;
$$;

create or replace function private.portfolio_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  room jsonb;
  n int;
  v int;
begin
  perform 1 from public.businesses where id = new.business_id for update;
  room := private.portfolio_room(new.business_id);
  select count(*), count(*) filter (where kind = 'video') into n, v from public.business_portfolio where business_id = new.business_id;
  if n >= (room ->> 'items')::int then
    if (room ->> 'plus')::boolean and n < 300 then
      raise exception 'Up to 60 new photos and videos each month of Plus' using errcode = 'check_violation';
    end if;
    raise exception 'Up to % photos and videos on your page', least(n, (room ->> 'items')::int) using errcode = 'check_violation';
  end if;
  if new.kind = 'video' and v >= (room ->> 'videos')::int then
    raise exception 'Up to % videos', (room ->> 'videos')::int using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create or replace function public.portfolio_plan(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  w record;
begin
  if not (private.is_member(p_business) or private.is_admin()) then
    raise exception 'Not your business' using errcode = 'insufficient_privilege';
  end if;
  select * into w from private.portfolio_window(p_business);
  return jsonb_build_object('open', w.is_open, 'reason', w.reason, 'until', w.until, 'collections', 8)
    || private.portfolio_room(p_business);
end;
$$;

-- ------------------------------------------------------------- drops with Plus

alter table public.plus_prices add column extra_drop_kobo int not null default 500000 check (extra_drop_kobo > 0);

-- As before, with Plus: a drop-without-paying first (the free first drop, the month's Plus drop, a
-- pack, earned, gifted); then founding members pay their founding price; Plus members pay the extra
-- drop price; anyone else is told to get Plus.
create or replace function private.quote(p_business uuid, p_total int) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v public.drop_vouchers;
  t public.drop_tiers%rowtype;
  founding boolean := coalesce((select founding_member from public.business_private where business_id = p_business), false);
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
  if founding then
    return jsonb_build_object('kind', 'paid', 'tier', t.id, 'amount_kobo', t.founding_price_kobo);
  end if;
  if plus then
    return jsonb_build_object('kind', 'paid', 'tier', t.id, 'amount_kobo', pr.extra_drop_kobo, 'plus_extra', true);
  end if;
  return jsonb_build_object('kind', 'plus', 'tier', t.id, 'plus_kobo', pr.price_kobo);
end;
$$;

-- publish_drop as before (20261023180000_publishing.sql), answering {kind: 'plus'} when the drop
-- needs Plus.
create or replace function public.publish_drop(p_drop uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.drops%rowtype;
  problem text;
  q jsonb;
  pay public.payments;
  rewards_total int;
begin
  select * into d from public.drops where id = p_drop for update;
  if not found or not private.is_owner(d.business_id) then
    raise exception 'Only the owner can publish' using errcode = 'insufficient_privilege';
  end if;
  if d.status <> 'draft' then
    return jsonb_build_object('kind', 'problem', 'problem', 'already_published');
  end if;
  -- One publish at a time per business, so two tabs can't both pass the window check.
  perform 1 from public.businesses where id = d.business_id for update;

  select coalesce(sum(quantity), 0) into rewards_total from public.rewards where drop_id = d.id;
  if rewards_total <> d.total_cards then
    return jsonb_build_object('kind', 'problem', 'problem', 'rewards_dont_add_up');
  end if;
  problem := private.window_problem(d);
  if problem is not null then
    return jsonb_build_object('kind', 'problem', 'problem', problem);
  end if;

  q := private.quote(d.business_id, d.total_cards);
  if q ->> 'kind' in ('contact', 'plus') then
    return q;
  end if;
  if q ->> 'kind' = 'voucher' then
    update public.drop_vouchers set used_by_drop_id = d.id, used_at = now() where id = (q ->> 'voucher_id')::uuid;
    perform private.go_live(d.id, q ->> 'tier', 'voucher', (q ->> 'voucher_id')::uuid);
    return jsonb_build_object('kind', 'published', 'source', q ->> 'source', 'tier', q ->> 'tier');
  end if;

  -- Paid: reuse this drop's open payment if the price hasn't changed.
  select * into pay from public.payments
  where drop_id = d.id and kind = 'drop' and status = 'pending' and amount_kobo = (q ->> 'amount_kobo')::int and to_tier = q ->> 'tier'
  order by created_at desc limit 1;
  if pay.id is null then
    update public.payments set status = 'abandoned' where drop_id = d.id and kind = 'drop' and status = 'pending';
    pay := private.new_payment(d.business_id, 'drop', (q ->> 'amount_kobo')::int, d.id, null, null, q ->> 'tier', null);
  end if;
  update public.drops set payment_status = 'pending', tier_id = q ->> 'tier' where id = d.id;
  return jsonb_build_object('kind', 'payment', 'payment_id', pay.id, 'reference', pay.paystack_reference,
    'amount_kobo', pay.amount_kobo, 'tier', q ->> 'tier');
end;
$$;

-- Season packs: founding members only, at their price.
create or replace function public.buy_pack(p_business uuid, p_pack text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pk public.drop_packs%rowtype;
  pay public.payments;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can buy drops' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce((select founding_member from public.business_private where business_id = p_business), false) then
    raise exception 'Season packs are for founding members' using errcode = 'insufficient_privilege';
  end if;
  select * into pk from public.drop_packs where id = p_pack and active;
  if not found then
    raise exception 'No such pack' using errcode = 'no_data_found';
  end if;
  pay := private.new_payment(p_business, 'pack', coalesce(pk.founding_price_kobo, pk.price_kobo), null, pk.id, null, pk.tier_id, null);
  return jsonb_build_object('payment_id', pay.id, 'reference', pay.paystack_reference, 'amount_kobo', pay.amount_kobo);
end;
$$;

-- The Plus price and the extra drop price, from /admin → Prices. The 1-argument call still works.
create function public.admin_save_plus_prices(p_price_kobo int, p_extra_drop_kobo int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  update public.plus_prices set price_kobo = p_price_kobo, extra_drop_kobo = p_extra_drop_kobo where id = 'monthly';
end;
$$;

revoke all on function private.note_portfolio_add(), private.plus_month_start(uuid), private.open_without_plus(uuid),
  private.portfolio_room(uuid) from public, anon, authenticated;
revoke all on function public.admin_save_plus_prices(int, int) from public, anon;
grant execute on function public.admin_save_plus_prices(int, int) to authenticated;
