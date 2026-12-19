-- The owner's wedding deposit (19 Dec 2026). A service booked as a whole day (a wedding or event)
-- took a fixed 50% to hold the date; many bridal artists take more, or the full price before the
-- day. The owner now picks it: 30%, 50%, 70% or the full price (20 to 100), 50 by default, so
-- nothing changes for anyone until they choose. A service's own deposit rule still wins, and the
-- usual floor (₦1,000), the price and the business's maximum still cap it.
--
-- 1. booking_settings.event_deposit_percent.
-- 2. private.deposit_on(): event days use it (as in 20261231380000_direct_transfers.sql otherwise).
-- 3. get_booking_setup(): deposit.event_percent (as in 20261123100000_deposits.sql otherwise).
-- 4. set_event_deposit(): owner only.

alter table public.booking_settings
  add column event_deposit_percent int not null default 50 check (event_deposit_percent between 20 and 100);

create or replace function private.deposit_on(p_business uuid, p_service public.business_services, p_total bigint, p_mode text)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
  d bigint := 0;
  max_k int;
begin
  if private.pay_route(p_business, p_mode) is null then
    return 0;
  end if;
  select * into s from public.booking_settings where business_id = p_business;
  if s.business_id is null then
    return 0;
  end if;
  if p_service.deposit_mode = 'none' then
    return 0;
  elsif p_service.deposit_mode = 'fixed' then
    d := coalesce(p_service.deposit_kobo, 0);
  elsif p_service.deposit_mode = 'full' then
    d := p_total;
  elsif p_service.event_day and p_total > 0 then
    d := ceil(p_total * coalesce(s.event_deposit_percent, 50) / 100.0 / 50000) * 50000;
  elsif s.deposit_mode = 'percent' then
    d := case when p_total > 0 then ceil(p_total * s.deposit_percent / 100.0 / 50000) * 50000 else coalesce(s.deposit_fixed_kobo, 0) end;
  elsif s.deposit_mode = 'fixed' then
    d := coalesce(s.deposit_fixed_kobo, 0);
  end if;
  if d <= 0 or (p_total > 0 and p_total < 100000) then
    return 0;
  end if;
  d := greatest(d, 100000);
  if p_total > 0 then
    d := least(d, p_total);
  end if;
  select max_kobo into max_k from public.business_payments where business_id = p_business;
  return least(d, coalesce(max_k, d))::int;
end;
$$;

create or replace function public.get_booking_setup(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
begin
  if not private.is_member(p_business) then
    raise exception 'Only the business''s team sees its booking setup' using errcode = 'insufficient_privilege';
  end if;
  select * into s from public.booking_settings where business_id = p_business;
  return jsonb_build_object(
    'set_up', s.business_id is not null,
    'enabled', coalesce(s.enabled, false), 'capacity', coalesce(s.capacity, 1),
    'notice_minutes', coalesce(s.notice_minutes, 120), 'ahead_days', coalesce(s.ahead_days, 92),
    'deposit', jsonb_build_object('mode', coalesce(s.deposit_mode, 'off'), 'percent', s.deposit_percent,
                                  'fixed_kobo', s.deposit_fixed_kobo, 'counts', coalesce(s.deposit_counts, true),
                                  'event_percent', coalesce(s.event_deposit_percent, 50)),
    'service_deposits', coalesce((
      select jsonb_object_agg(v.id, jsonb_build_object('mode', v.deposit_mode, 'kobo', v.deposit_kobo))
      from public.business_services v where v.business_id = p_business and v.deposit_mode is not null), '{}'::jsonb),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'starts_at', k.starts_at, 'ends_at', k.ends_at, 'note', k.note) order by k.starts_at)
      from public.booking_blocks k where k.business_id = p_business and k.ends_at > now() - interval '1 day'), '[]'::jsonb));
end;
$$;

create or replace function public.set_event_deposit(p_business uuid, p_percent int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sets the deposit' using errcode = 'insufficient_privilege';
  end if;
  if p_percent is null or p_percent < 20 or p_percent > 100 then
    return jsonb_build_object('kind', 'bad_percent');
  end if;
  insert into public.booking_settings (business_id, event_deposit_percent) values (p_business, p_percent)
  on conflict (business_id) do update set event_deposit_percent = excluded.event_deposit_percent, updated_at = now();
  return jsonb_build_object('kind', 'saved', 'percent', p_percent);
end;
$$;

revoke all on function public.set_event_deposit(uuid, int) from public, anon;
grant execute on function public.set_event_deposit(uuid, int) to authenticated;
