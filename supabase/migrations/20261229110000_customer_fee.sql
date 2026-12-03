-- The customer pays Tikka's fee (decided 3 Dec 2026, cleared by Tikka's lawyer the same day): on every
-- payment a customer makes online through Tikka (payment links and booking deposits) the customer pays
-- 5% on top, never more than ₦3,000 per payment, and the business receives exactly its own amount.
-- Paystack's fee comes out of Tikka's 5% (the split's `bearer` is Tikka's account), so the business
-- keeps 100%. Replaces "1% from the business, never more than ₦8,000 a month" for payments it covers.
--
-- * public.customer_fee_switch: one row; on_from is when Tikka admin switched it on (null = off).
--   A payment link or booking created before on_from keeps the old 1% (the customer was already shown
--   that amount); one created at or after it carries the fee. Switching off sends everything back to
--   the old 1% at once. admin_set_customer_fee() (admins only), customer_fee_state() (server only).
-- * private.customer_fee_kobo(): 5% rounded to the naira, at most ₦3,000 (lib/fees.ts says the same).
-- * pay_link_checkout() and booking_checkout() charge amount + fee, with Tikka's split = the fee, and
--   keep the fee on the row (pay_links.customer_fee_kobo, bookings.deposit_customer_fee_kobo);
--   complete_pay_link() and complete_booking_deposit() then expect exactly amount + fee from Paystack
--   and record the business's amount as paid and the fee as Tikka's.
-- * private.tikka_taken() leaves fees customers paid out of the business's ₦8,000 month.

create table public.customer_fee_switch (
  id boolean primary key default true check (id),
  on_from timestamptz,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz
);
alter table public.customer_fee_switch enable row level security;
insert into public.customer_fee_switch (id) values (true);

alter table public.pay_links add column customer_fee_kobo int check (customer_fee_kobo >= 0);
alter table public.bookings add column deposit_customer_fee_kobo int check (deposit_customer_fee_kobo >= 0);

create function private.customer_fee_kobo(p_kobo int) returns int
language sql immutable set search_path = '' as $$
  select least(round(greatest(coalesce(p_kobo, 0), 0) * 0.05 / 100.0)::int * 100, 300000);
$$;

-- Does a payment link or booking created at p_created carry the customer's fee?
create function private.customer_fee_applies(p_created timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.on_from is not null and p_created >= s.on_from from public.customer_fee_switch s), false);
$$;

-- Fees customers paid aren't the business's, so they don't count towards its ₦8,000 month.
create or replace function private.tikka_taken(p_business uuid, p_mode text) returns bigint
language sql stable security definer set search_path = '' as $$
  with m as (select date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos' as start)
  select coalesce((select sum(p.tikka_kobo) from public.pay_links p, m
                   where p.business_id = p_business and p.status = 'paid' and p.paystack_mode = p_mode and p.paid_at >= m.start
                     and p.customer_fee_kobo is null), 0)
       + coalesce((select sum(b.deposit_tikka_kobo) from public.bookings b, m
                   where b.business_id = p_business and b.deposit_paid_at >= m.start and b.deposit_mode = p_mode
                     and b.deposit_customer_fee_kobo is null), 0);
$$;

-- Paying a link: with the fee, the customer pays amount + fee and Tikka's split is the fee.
create or replace function public.pay_link_checkout(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  b public.businesses%rowtype;
  share int;
  fee int;
begin
  select * into p from public.pay_links where token = p_token;
  if not found then
    return null;
  end if;
  select * into b from public.businesses where id = p.business_id;
  if private.customer_fee_applies(p.created_at) then
    fee := private.customer_fee_kobo(p.amount_kobo);
    share := fee;
  else
    fee := null;
    share := private.tikka_share_for(p.business_id, p.amount_kobo, p.paystack_mode);
  end if;
  if p.status = 'open' then
    update public.pay_links set planned_tikka_kobo = share, customer_fee_kobo = fee where id = p.id;
  end if;
  return jsonb_build_object(
    'id', p.id, 'amount_kobo', p.amount_kobo, 'tikka_kobo', share, 'status', p.status,
    'customer_fee_kobo', coalesce(fee, 0), 'total_kobo', p.amount_kobo + coalesce(fee, 0),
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
  fee int;
begin
  select * into b from public.bookings where view_token = p_token;
  if not found then
    return null;
  end if;
  select * into z from public.businesses where id = b.business_id;
  if private.customer_fee_applies(b.created_at) then
    fee := private.customer_fee_kobo(coalesce(b.deposit_kobo, 0));
    share := fee;
  else
    fee := null;
    share := private.tikka_share_for(b.business_id, coalesce(b.deposit_kobo, 0), coalesce(b.deposit_mode, ''));
  end if;
  if b.status = 'held' then
    update public.bookings set deposit_planned_tikka_kobo = share, deposit_customer_fee_kobo = fee where id = b.id;
  end if;
  return jsonb_build_object(
    'id', b.id, 'status', b.status, 'deposit_kobo', b.deposit_kobo, 'tikka_kobo', share,
    'customer_fee_kobo', coalesce(fee, 0), 'total_kobo', coalesce(b.deposit_kobo, 0) + coalesce(fee, 0),
    'subaccount', b.deposit_subaccount, 'mode', b.deposit_mode, 'email', b.deposit_email,
    'hold_live', b.status = 'held' and b.hold_expires_at > now(), 'business_name', z.name,
    'payments_ok', private.payments_problem(b.business_id) is null);
end;
$$;

-- Recording a paid link: Paystack's amount must be the link's amount plus the fee its checkout charged.
-- The sale, the receipt and the owner's numbers get the business's amount; Tikka's share is the fee.
create or replace function public.complete_pay_link(p_reference text, p_amount_kobo int, p_fee_kobo int, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  v_token text := substring(p_reference from '^pl_([a-z0-9]{10})_');
  v_sale uuid;
  v_fee int;
begin
  select * into p from public.pay_links where token = v_token for update;
  if not found then
    return jsonb_build_object('kind', 'unknown');
  end if;
  if p.status = 'paid' then
    return jsonb_build_object('kind', 'already_paid');
  end if;
  v_fee := coalesce(p.customer_fee_kobo, 0);
  if p_amount_kobo <> p.amount_kobo + v_fee then
    return jsonb_build_object('kind', 'wrong_amount');
  end if;
  -- Paid even if the owner cancelled meanwhile: the customer's money moved, so it's recorded.
  update public.pay_links
  set status = 'paid', reference = p_reference, paid_kobo = p.amount_kobo, fee_kobo = p_fee_kobo,
      tikka_kobo = case when p.customer_fee_kobo is not null then p.customer_fee_kobo else private.tikka_share(p.amount_kobo) end,
      payer_email = left(nullif(trim(coalesce(p_email, '')), ''), 120), paid_at = now()
  where id = p.id;

  v_sale := p.sale_id;
  if v_sale is null or not exists (select 1 from public.sales where id = v_sale) then
    insert into public.sales (business_id, name, item, total_kobo, phone)
    values (p.business_id, coalesce(p.customer_name, 'Customer'), left(p.note, 60), p.amount_kobo,
            coalesce(p.phone, (select l.phone from public.leads l where l.id = p.lead_id)))
    returning id into v_sale;
    update public.pay_links set sale_id = v_sale where id = p.id;
  end if;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (v_sale, p.business_id, p.amount_kobo, 'pay_link');
  perform private.give_receipt(v_sale);
  return jsonb_build_object('kind', 'paid', 'business_id', p.business_id, 'id', p.id);
end;
$$;

-- Recording a paid deposit: the same rule.
create or replace function public.complete_booking_deposit(p_reference text, p_amount_kobo int, p_fee_kobo int, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_token text := substring(p_reference from '^bk_([0-9a-f]{24})_');
begin
  select * into b from public.bookings where view_token = v_token for update;
  if not found then
    return jsonb_build_object('kind', 'unknown');
  end if;
  if b.deposit_paid_at is not null then
    return jsonb_build_object('kind', 'already_paid', 'id', b.id);
  end if;
  if b.deposit_kobo is null or p_amount_kobo <> b.deposit_kobo + coalesce(b.deposit_customer_fee_kobo, 0) then
    return jsonb_build_object('kind', 'wrong_amount');
  end if;
  update public.bookings
  set status = case when status in ('held', 'cancelled') then 'booked' else status end, cancelled_at = null,
      deposit_paid_kobo = b.deposit_kobo, deposit_fee_kobo = p_fee_kobo,
      deposit_tikka_kobo = case when b.deposit_customer_fee_kobo is not null then b.deposit_customer_fee_kobo else private.tikka_share(b.deposit_kobo) end,
      deposit_reference = p_reference, deposit_paid_at = now(), deposit_email = coalesce(left(nullif(trim(coalesce(p_email, '')), ''), 120), deposit_email)
  where id = b.id;
  return jsonb_build_object('kind', 'paid', 'id', b.id);
end;
$$;

-- What the pages need: is the fee on now, and what would it be on an amount (server only).
create function public.customer_fee_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', s.on_from is not null, 'on_from', s.on_from, 'changed_at', s.changed_at)
  from public.customer_fee_switch s;
$$;

-- The fee a customer would pay now on a link or deposit, for the page before Pay (server only).
create function public.customer_fee_for(p_kind text, p_token text) returns int
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'pay_link' then (select case when private.customer_fee_applies(p.created_at) then private.customer_fee_kobo(p.amount_kobo) else 0 end
                          from public.pay_links p where p.token = p_token)
    when 'booking' then (select case when private.customer_fee_applies(b.created_at) then private.customer_fee_kobo(coalesce(b.deposit_kobo, 0)) else 0 end
                         from public.bookings b where b.view_token = p_token)
  end;
$$;

-- Tikka admin switches it on (from now) or off.
create function public.admin_set_customer_fee(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  update public.customer_fee_switch
  set on_from = case when p_on then coalesce(on_from, now()) end, changed_by = auth.uid(), changed_at = now();
  return public.customer_fee_state();
end;
$$;

revoke all on function private.customer_fee_kobo(int), private.customer_fee_applies(timestamptz) from public, anon, authenticated;
revoke all on function public.pay_link_checkout(text), public.booking_checkout(text) from public, anon, authenticated;
grant execute on function public.pay_link_checkout(text), public.booking_checkout(text) to service_role;
revoke all on function public.complete_pay_link(text, int, int, text), public.complete_booking_deposit(text, int, int, text) from public, anon, authenticated;
grant execute on function public.complete_pay_link(text, int, int, text), public.complete_booking_deposit(text, int, int, text) to service_role;
revoke all on function public.customer_fee_state(), public.customer_fee_for(text, text) from public, anon, authenticated;
grant execute on function public.customer_fee_state(), public.customer_fee_for(text, text) to service_role;
revoke all on function public.admin_set_customer_fee(boolean) from public, anon;
grant execute on function public.admin_set_customer_fee(boolean) to authenticated;
