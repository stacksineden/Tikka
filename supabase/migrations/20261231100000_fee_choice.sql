-- The fee, December 2026 (docs/PLAN_DEC_2026.md, decision 5): 3% of each payment link and online
-- deposit, rounded to the naira, at least ₦200, at most ₦2,500. Paystack's fee always comes out of it
-- (the split's `bearer` is Tikka's account). The owner chooses who pays it:
--   'customer': the customer pays the price + the fee; the business receives the price.
--   'business': the customer pays the price; the business receives the price − the fee.
-- Until the owner chooses, the business pays (nothing to set up; the customer never meets a surprise).
-- Replaces the 5% customer fee (20261229110000) and the old 1% for links and bookings made from when
-- Tikka admin switches it on (customer_fee_switch.choice_from), once the lawyer clears the terms.
--
-- * public.business_fee_choice: the owner's choice (set_fee_payer(), get_fee_payer(), owner only).
--   Kept in one place so a per-service choice can be added later without touching payments.
-- * pay_links.fee_payer, bookings.deposit_fee_payer: stamped when the row is made (a trigger), so a
--   link or booking keeps the rule the customer was shown. Null = made before: the old rules apply.
-- * pay_link_checkout() / booking_checkout() return `bearer` too; complete_pay_link() /
--   complete_booking_deposit() record Tikka's share as the fee for the new rows.
-- * get_pay_links() / get_deposits() return owner_fee_kobo: what came out of the business's money
--   (0 when the customer paid the fee), so Money's "To your bank" is right for every kind.

alter table public.customer_fee_switch add column choice_from timestamptz;

create table public.business_fee_choice (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  fee_payer text not null check (fee_payer in ('customer', 'business')),
  chosen_by uuid references auth.users (id) on delete set null,
  chosen_at timestamptz not null default now()
);
alter table public.business_fee_choice enable row level security;

alter table public.pay_links add column fee_payer text check (fee_payer in ('customer', 'business'));
alter table public.bookings add column deposit_fee_payer text check (deposit_fee_payer in ('customer', 'business'));

-- 3% to the naira, at least ₦200, never more than ₦2,500 (lib/fees.ts tikkaFeeKobo() says the same).
create function private.tikka_fee_kobo(p_kobo int) returns int
language sql immutable set search_path = '' as $$
  select case when coalesce(p_kobo, 0) <= 0 then 0
    else least(greatest(round(p_kobo * 0.03 / 100.0)::int * 100, 20000), 250000) end;
$$;

-- Who pays on a row made now: null before the switch, else the owner's choice (the business by default).
create function private.fee_payer_now(p_business uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when (select s.choice_from is not null and now() >= s.choice_from from public.customer_fee_switch s)
    then coalesce((select c.fee_payer from public.business_fee_choice c where c.business_id = p_business), 'business') end;
$$;

create function private.stamp_fee_payer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'pay_links' then
    new.fee_payer := coalesce(new.fee_payer, private.fee_payer_now(new.business_id));
  else
    new.deposit_fee_payer := coalesce(new.deposit_fee_payer, private.fee_payer_now(new.business_id));
  end if;
  return new;
end;
$$;
create trigger pay_links_fee_payer before insert on public.pay_links for each row execute function private.stamp_fee_payer();
create trigger bookings_fee_payer before insert on public.bookings for each row execute function private.stamp_fee_payer();

-- The fee on a row and what the customer pays on top: (fee, on top, bearer).
-- New rows: 3%, on top only when the customer pays it; Tikka bears Paystack's fee.
-- Older rows: the 5% customer fee if it applied, else the old 1% (the business bears Paystack's fee).
create function private.row_fee(p_business uuid, p_kobo int, p_mode text, p_created timestamptz, p_payer text,
                                out fee int, out on_top int, out bearer text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_payer is not null then
    fee := private.tikka_fee_kobo(p_kobo);
    on_top := case when p_payer = 'customer' then fee else 0 end;
    bearer := 'account';
  elsif private.customer_fee_applies(p_created) then
    fee := private.customer_fee_kobo(p_kobo);
    on_top := fee;
    bearer := 'account';
  else
    fee := private.tikka_share_for(p_business, p_kobo, p_mode);
    on_top := 0;
    bearer := 'subaccount';
  end if;
end;
$$;

create or replace function public.pay_link_checkout(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  b public.businesses%rowtype;
  f record;
begin
  select * into p from public.pay_links where token = p_token;
  if not found then
    return null;
  end if;
  select * into b from public.businesses where id = p.business_id;
  select * into f from private.row_fee(p.business_id, p.amount_kobo, p.paystack_mode, p.created_at, p.fee_payer);
  if p.status = 'open' then
    -- customer_fee_kobo holds what the customer pays on top (complete_pay_link() expects it).
    update public.pay_links set planned_tikka_kobo = f.fee,
      customer_fee_kobo = case when p.fee_payer is not null or f.on_top > 0 then f.on_top end
    where id = p.id;
  end if;
  return jsonb_build_object(
    'id', p.id, 'amount_kobo', p.amount_kobo, 'tikka_kobo', f.fee, 'status', p.status,
    'customer_fee_kobo', f.on_top, 'total_kobo', p.amount_kobo + f.on_top, 'bearer', f.bearer,
    'fee_payer', p.fee_payer, 'owner_gets_kobo', p.amount_kobo - case when p.fee_payer = 'business' then f.fee else 0 end,
    'subaccount', p.subaccount_code, 'mode', p.paystack_mode, 'business_name', b.name, 'suspended', b.suspended,
    'enabled', coalesce((select enabled from public.business_payments where business_id = b.id), false),
    'payments_ok', private.payments_problem(b.id) is null);
end;
$$;

create or replace function public.booking_checkout(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  z public.businesses%rowtype;
  f record;
begin
  select * into b from public.bookings where view_token = p_token;
  if not found then
    return null;
  end if;
  select * into z from public.businesses where id = b.business_id;
  select * into f from private.row_fee(b.business_id, coalesce(b.deposit_kobo, 0), coalesce(b.deposit_mode, ''), b.created_at, b.deposit_fee_payer);
  if b.status = 'held' then
    update public.bookings set deposit_planned_tikka_kobo = f.fee,
      deposit_customer_fee_kobo = case when b.deposit_fee_payer is not null or f.on_top > 0 then f.on_top end
    where id = b.id;
  end if;
  return jsonb_build_object(
    'id', b.id, 'status', b.status, 'deposit_kobo', b.deposit_kobo, 'tikka_kobo', f.fee,
    'customer_fee_kobo', f.on_top, 'total_kobo', coalesce(b.deposit_kobo, 0) + f.on_top, 'bearer', f.bearer,
    'fee_payer', b.deposit_fee_payer,
    'subaccount', b.deposit_subaccount, 'mode', b.deposit_mode, 'email', b.deposit_email,
    'hold_live', b.status = 'held' and b.hold_expires_at > now(), 'business_name', z.name,
    'payments_ok', private.payments_problem(b.business_id) is null);
end;
$$;

-- Recording a paid link: Paystack's amount must be the link's amount plus what the customer paid on
-- top. Tikka's share: the fee for new rows, the customer's fee for 5% rows, else the old 1%.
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
  update public.pay_links
  set status = 'paid', reference = p_reference, paid_kobo = p.amount_kobo, fee_kobo = p_fee_kobo,
      tikka_kobo = case when p.fee_payer is not null then private.tikka_fee_kobo(p.amount_kobo)
                        when p.customer_fee_kobo is not null then p.customer_fee_kobo
                        else private.tikka_share(p.amount_kobo) end,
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
      deposit_tikka_kobo = case when b.deposit_fee_payer is not null then private.tikka_fee_kobo(b.deposit_kobo)
                                when b.deposit_customer_fee_kobo is not null then b.deposit_customer_fee_kobo
                                else private.tikka_share(b.deposit_kobo) end,
      deposit_reference = p_reference, deposit_paid_at = now(), deposit_email = coalesce(left(nullif(trim(coalesce(p_email, '')), ''), 120), deposit_email)
  where id = b.id;
  return jsonb_build_object('kind', 'paid', 'id', b.id);
end;
$$;

-- The fee a customer pays on top of a link or held booking, for the page before Pay (server only).
create or replace function public.customer_fee_for(p_kind text, p_token text) returns int
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'pay_link' then (select f.on_top from public.pay_links p,
                          lateral private.row_fee(p.business_id, p.amount_kobo, p.paystack_mode, p.created_at, p.fee_payer) f
                          where p.token = p_token)
    when 'booking' then (select f.on_top from public.bookings b,
                         lateral private.row_fee(b.business_id, coalesce(b.deposit_kobo, 0), coalesce(b.deposit_mode, ''), b.created_at, b.deposit_fee_payer) f
                         where b.view_token = p_token)
  end;
$$;

-- What the booking sheet adds on top of a deposit before the booking exists (server only):
-- the 3% when the switch is on and this business's customers pay it, else the 5% if that's on, else 0.
create function public.deposit_fee_preview(p_business uuid, p_deposit_kobo int) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when private.fee_payer_now(p_business) = 'customer' then private.tikka_fee_kobo(p_deposit_kobo)
    when private.fee_payer_now(p_business) is not null then 0
    when private.customer_fee_applies(now()) then private.customer_fee_kobo(p_deposit_kobo)
    else 0 end;
$$;

-- The owner's choice. Who pays now: 'customer' or 'business'; chosen: whether they ever picked.
create function public.get_fee_payer(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.business_fee_choice%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner' using errcode = 'insufficient_privilege';
  end if;
  select * into c from public.business_fee_choice where business_id = p_business;
  return jsonb_build_object('fee_payer', coalesce(c.fee_payer, 'business'), 'chosen', found,
    'live', (select s.choice_from is not null and now() >= s.choice_from from public.customer_fee_switch s));
end;
$$;

create function public.set_fee_payer(p_business uuid, p_payer text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner' using errcode = 'insufficient_privilege';
  end if;
  if p_payer not in ('customer', 'business') then
    raise exception 'Pick who pays' using errcode = 'check_violation';
  end if;
  insert into public.business_fee_choice (business_id, fee_payer, chosen_by) values (p_business, p_payer, auth.uid())
  on conflict (business_id) do update set fee_payer = excluded.fee_payer, chosen_by = excluded.chosen_by, chosen_at = now();
  return public.get_fee_payer(p_business);
end;
$$;

-- Tikka admin switches the 3% choice on (from now) or off; customer_fee_state() reports it too.
create function public.admin_set_fee_choice(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  update public.customer_fee_switch
  set choice_from = case when p_on then coalesce(choice_from, now()) end, changed_by = auth.uid(), changed_at = now()
  where id;
  return public.customer_fee_state();
end;
$$;

create or replace function public.customer_fee_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', s.on_from is not null, 'on_from', s.on_from, 'changed_at', s.changed_at,
    'choice_on', s.choice_from is not null, 'choice_from', s.choice_from)
  from public.customer_fee_switch s;
$$;

-- Money: what came out of the business's own money on each payment.
create function private.owner_fee(p_payer text, p_customer_fee int, p_paystack int, p_tikka int) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_payer = 'customer' then 0
    when p_payer = 'business' then coalesce(p_tikka, 0)
    when p_customer_fee is not null then 0
    else coalesce(p_paystack, 0) + coalesce(p_tikka, 0) end;
$$;

create or replace function public.get_pay_links(p_business uuid, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees money' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', p.id, 'token', p.token, 'amount_kobo', p.amount_kobo, 'note', p.note, 'customer_name', p.customer_name,
        'status', p.status, 'paid_kobo', p.paid_kobo, 'fee_kobo', p.fee_kobo, 'tikka_kobo', p.tikka_kobo,
        'owner_fee_kobo', case when p.status = 'paid' then private.owner_fee(p.fee_payer, p.customer_fee_kobo, p.fee_kobo, p.tikka_kobo) end,
        'fee_payer', p.fee_payer,
        'paid_at', p.paid_at, 'created_at', p.created_at, 'claim_id', p.claim_id,
        'phone', coalesce(p.phone, (select l.phone from public.leads l where l.id = p.lead_id)), 'mode', p.paystack_mode,
        'sale_id', p.sale_id, 'receipt_token', (select s.receipt_token from public.sales s where s.id = p.sale_id))
      order by p.created_at desc)
    from (select * from public.pay_links where business_id = p_business order by created_at desc limit least(greatest(p_limit, 1), 500)) p), '[]'::jsonb);
end;
$$;

create or replace function public.get_deposits(p_business uuid, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees money' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', b.id, 'first_name', b.first_name, 'service', b.service_name, 'starts_at', b.starts_at, 'status', b.status,
        'paid_kobo', b.deposit_paid_kobo, 'fee_kobo', b.deposit_fee_kobo, 'tikka_kobo', b.deposit_tikka_kobo,
        'owner_fee_kobo', private.owner_fee(b.deposit_fee_payer, b.deposit_customer_fee_kobo, b.deposit_fee_kobo, b.deposit_tikka_kobo),
        'paid_at', b.deposit_paid_at, 'mode', b.deposit_mode) order by b.deposit_paid_at desc)
    from (select * from public.bookings where business_id = p_business and deposit_paid_at is not null
          order by deposit_paid_at desc limit least(greatest(p_limit, 1), 500)) b), '[]'::jsonb);
end;
$$;

revoke all on function private.tikka_fee_kobo(int), private.fee_payer_now(uuid), private.stamp_fee_payer(),
  private.row_fee(uuid, int, text, timestamptz, text), private.owner_fee(text, int, int, int) from public, anon, authenticated;
revoke all on function public.pay_link_checkout(text), public.booking_checkout(text) from public, anon, authenticated;
grant execute on function public.pay_link_checkout(text), public.booking_checkout(text) to service_role;
revoke all on function public.complete_pay_link(text, int, int, text), public.complete_booking_deposit(text, int, int, text) from public, anon, authenticated;
grant execute on function public.complete_pay_link(text, int, int, text), public.complete_booking_deposit(text, int, int, text) to service_role;
revoke all on function public.customer_fee_state(), public.customer_fee_for(text, text), public.deposit_fee_preview(uuid, int) from public, anon, authenticated;
grant execute on function public.customer_fee_state(), public.customer_fee_for(text, text), public.deposit_fee_preview(uuid, int) to service_role;
revoke all on function public.get_fee_payer(uuid), public.set_fee_payer(uuid, text), public.admin_set_fee_choice(boolean) from public, anon;
grant execute on function public.get_fee_payer(uuid), public.set_fee_payer(uuid, text), public.admin_set_fee_choice(boolean) to authenticated;
revoke all on function public.get_pay_links(uuid, int), public.get_deposits(uuid, int) from public, anon;
grant execute on function public.get_pay_links(uuid, int), public.get_deposits(uuid, int) to authenticated;
