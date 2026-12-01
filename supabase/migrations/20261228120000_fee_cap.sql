-- Tikka's 1% stops at ₦8,000 a month per business (1 Dec 2026). Across payment links and booking
-- deposits paid online, in the site's Paystack mode, in the calendar month (West Africa Time). Once
-- a business's fees reach the cap, Tikka takes nothing more until the 1st.
--
-- * private.fee_cap_kobo(): ₦8,000 (lib/fees.ts FEE_CAP_NAIRA says the same for the screens).
-- * private.tikka_taken(): what Tikka kept from the business this month in that mode.
-- * private.tikka_share_for(): the smaller of 1% (private.tikka_share(), at least ₦1) and what's
--   left under the cap; 0 once it's reached.
-- * pay_link_checkout() and booking_checkout() now work it out (so Paystack's split charges it) and
--   keep it on the row (pay_links.planned_tikka_kobo, bookings.deposit_planned_tikka_kobo); when the
--   payment completes, a trigger records exactly that, never more than 1%. Two checkouts open at the
--   same moment near the cap can go over it by one payment's share at most.

alter table public.pay_links add column planned_tikka_kobo int;
alter table public.bookings add column deposit_planned_tikka_kobo int;

create function private.fee_cap_kobo() returns int
language sql immutable set search_path = '' as $$
  select 800000;
$$;

create function private.tikka_taken(p_business uuid, p_mode text) returns bigint
language sql stable security definer set search_path = '' as $$
  with m as (select date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' as start)
  select coalesce((select sum(p.tikka_kobo) from public.pay_links p, m
                   where p.business_id = p_business and p.status = 'paid' and p.paystack_mode = p_mode and p.paid_at >= m.start), 0)
       + coalesce((select sum(b.deposit_tikka_kobo) from public.bookings b, m
                   where b.business_id = p_business and b.deposit_paid_at >= m.start and b.deposit_mode = p_mode), 0);
$$;

create function private.tikka_share_for(p_business uuid, p_kobo int, p_mode text) returns int
language sql stable security definer set search_path = '' as $$
  select least(private.tikka_share(p_kobo), greatest(private.fee_cap_kobo() - private.tikka_taken(p_business, p_mode), 0))::int;
$$;

-- Paying a link: the capped share, kept on the link for when it's paid.
create or replace function public.pay_link_checkout(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  b public.businesses%rowtype;
  share int;
begin
  select * into p from public.pay_links where token = p_token;
  if not found then
    return null;
  end if;
  select * into b from public.businesses where id = p.business_id;
  share := private.tikka_share_for(p.business_id, p.amount_kobo, p.paystack_mode);
  if p.status = 'open' then
    update public.pay_links set planned_tikka_kobo = share where id = p.id;
  end if;
  return jsonb_build_object(
    'id', p.id, 'amount_kobo', p.amount_kobo, 'tikka_kobo', share, 'status', p.status,
    'subaccount', p.subaccount_code, 'mode', p.paystack_mode, 'business_name', b.name, 'suspended', b.suspended,
    'enabled', coalesce((select enabled from public.business_payments where business_id = b.id), false),
    'payments_ok', private.payments_problem(b.id) is null);
end;
$$;

-- Paying a booking's deposit: the same.
create or replace function public.booking_checkout(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  z public.businesses%rowtype;
  share int;
begin
  select * into b from public.bookings where view_token = p_token;
  if not found then
    return null;
  end if;
  select * into z from public.businesses where id = b.business_id;
  share := private.tikka_share_for(b.business_id, coalesce(b.deposit_kobo, 0), coalesce(b.deposit_mode, ''));
  if b.status = 'held' then
    update public.bookings set deposit_planned_tikka_kobo = share where id = b.id;
  end if;
  return jsonb_build_object(
    'id', b.id, 'status', b.status, 'deposit_kobo', b.deposit_kobo, 'tikka_kobo', share,
    'subaccount', b.deposit_subaccount, 'mode', b.deposit_mode, 'email', b.deposit_email,
    'hold_live', b.status = 'held' and b.hold_expires_at > now(), 'business_name', z.name,
    'payments_ok', private.payments_problem(b.business_id) is null);
end;
$$;

-- When a payment completes, record the share the checkout charged (never more than 1%).
create function private.record_planned_share() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'pay_links' then
    if new.status = 'paid' and old.status is distinct from 'paid' and new.planned_tikka_kobo is not null and new.tikka_kobo is not null then
      new.tikka_kobo := least(new.planned_tikka_kobo, new.tikka_kobo);
    end if;
  elsif new.deposit_paid_at is not null and old.deposit_paid_at is null and new.deposit_planned_tikka_kobo is not null and new.deposit_tikka_kobo is not null then
    new.deposit_tikka_kobo := least(new.deposit_planned_tikka_kobo, new.deposit_tikka_kobo);
  end if;
  return new;
end;
$$;
create trigger pay_links_planned_share before update of status on public.pay_links
  for each row execute function private.record_planned_share();
create trigger bookings_planned_share before update of deposit_paid_at on public.bookings
  for each row execute function private.record_planned_share();

-- The owner's Get paid and Money: Tikka's fees this month and the cap (owner only).
create function public.fee_cap_state(p_business uuid, p_mode text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return jsonb_build_object('cap_kobo', private.fee_cap_kobo(), 'taken_kobo', private.tikka_taken(p_business, coalesce(p_mode, '')));
end;
$$;

revoke all on function private.fee_cap_kobo(), private.tikka_taken(uuid, text), private.tikka_share_for(uuid, int, text),
  private.record_planned_share() from public, anon, authenticated;
revoke all on function public.pay_link_checkout(text), public.booking_checkout(text) from public, anon, authenticated;
grant execute on function public.pay_link_checkout(text), public.booking_checkout(text) to service_role;
revoke all on function public.fee_cap_state(uuid, text) from public, anon;
grant execute on function public.fee_cap_state(uuid, text) to authenticated;
