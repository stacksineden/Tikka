-- Pay the business directly (docs/DIRECT_TRANSFERS.md, decided 14 Dec 2026). Deposits and payment
-- links can be paid by bank transfer straight to the business's own account: Tikka shows the
-- account (after the ID is approved and Tikka admin has checked the account), the customer taps
-- "I've sent it", and the owner confirms with Got it / Not received. Tikka takes 0% and never touches
-- the money. Paystack stays for cards, for owners who switch them on.
--
-- Nothing changes for anyone until Tikka admin turns on app_switches.direct_transfers (the terms and
-- privacy text need the lawyer first). Until then pay_route() answers as before: Paystack, when the
-- business has a subaccount of the site's mode.

/* ------------------------------------------------------------ switches and accounts */

alter table public.app_switches add column direct_transfers boolean not null default false;

create function public.admin_set_direct_transfers(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  update public.app_switches set direct_transfers = coalesce(p_on, false), changed_by = auth.uid(), changed_at = now();
end;
$$;

create function public.direct_transfers_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select direct_transfers from public.app_switches limit 1), false);
$$;

-- The full account number (customers must see it to pay), when the bank last confirmed its name,
-- and when Tikka admin last checked it. A new or changed number waits for that check (D3).
alter table public.business_payouts
  add column account_number text check (account_number ~ '^[0-9]{10}$'),
  add column number_set_at timestamptz,
  add column account_checked_at timestamptz,
  add column account_checked_by uuid references auth.users (id) on delete set null,
  alter column subaccount_code drop not null,
  alter column paystack_mode drop not null;

-- How a business is paid: by transfer (the default for new businesses), by card (Paystack), or both.
-- Businesses already set up keep cards until their account number is filled in (D5).
alter table public.business_payments
  add column method text not null default 'transfer' check (method in ('transfer', 'card', 'both'));
update public.business_payments set method = 'card';

-- How a deposit is paid, given what the business offers. Card only with a subaccount of the site's
-- Paystack mode; transfer only with the switch on, a full number and Tikka's check since it was set.
create function private.pay_route(p_business uuid, p_mode text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.payments_problem(p_business) is not null then null
    when public.direct_transfers_on() and coalesce(p.method, 'transfer') in ('transfer', 'both')
         and o.account_number is not null and o.account_checked_at is not null
         and o.account_checked_at >= coalesce(o.number_set_at, o.account_checked_at) then 'transfer'
    when o.subaccount_code is not null and o.paystack_mode = p_mode
         and (not public.direct_transfers_on() or coalesce(p.method, 'transfer') in ('card', 'both')) then 'paystack'
  end
  from (select p_business as id) x
  left join public.business_payouts o on o.business_id = x.id
  left join public.business_payments p on p.business_id = x.id;
$$;

-- Card as well, for "Pay by card instead" on a transfer booking.
create function private.card_too(p_business uuid, p_mode text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_payouts o
    join public.business_payments p on p.business_id = o.business_id
    where o.business_id = p_business and o.subaccount_code is not null and o.paystack_mode = p_mode and p.method = 'both');
$$;

-- What a customer is shown: the bank, the number and the name the bank gave.
create function private.transfer_account(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('bank_name', o.bank_name, 'account_number', o.account_number, 'account_name', o.account_name)
  from public.business_payouts o where o.business_id = p_business and o.account_number is not null;
$$;

/* ------------------------------------------------------------ the deposit gate */

-- deposit_on(): the same rules, but "payments ready" is now "there's a way to pay" (pay_route).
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
    d := ceil(p_total * 50 / 100.0 / 50000) * 50000;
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

create or replace function private.deposit_on_for(p_business uuid, p_service public.business_services, p_total bigint, p_mode text, p_phone text)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  d int := private.deposit_on(p_business, p_service, p_total, p_mode);
  max_k int;
begin
  if p_total < 100000 or not private.pays_in_full(p_business, p_phone) then
    return d;
  end if;
  if private.pay_route(p_business, p_mode) is null then
    return d;
  end if;
  select max_kobo into max_k from public.business_payments where business_id = p_business;
  return greatest(d, least(p_total, coalesce(max_k, p_total), 2000000000))::int;
end;
$$;

/* ------------------------------------------------------------ bookings */

alter table public.bookings
  add column pay_by text check (pay_by in ('paystack', 'transfer')),
  add column transfer_account jsonb,
  add column transfer_sent_at timestamptz,
  add column transfer_answer text check (transfer_answer in ('received', 'not_received')),
  add column transfer_answered_at timestamptz,
  add column transfer_answered_by uuid references auth.users (id) on delete set null,
  add column transfer_reminders int not null default 0;
create index bookings_transfer_waiting on public.bookings (business_id, transfer_sent_at)
  where pay_by = 'transfer' and status = 'held' and transfer_sent_at is not null and transfer_answer is null;

-- Held for a transfer: 30 minutes to send (D2).
create function private.transfer_hold() returns interval language sql immutable as $$ select interval '30 minutes' $$;

create or replace function public.book_time_v2(
  p_business uuid, p_service uuid, p_start timestamptz, p_first_name text, p_phone text,
  p_choice jsonb, p_address text, p_area text, p_answers text,
  p_future boolean, p_visitor text, p_mode text, p_email text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  biz public.businesses%rowtype;
  svc public.business_services%rowtype;
  v_name text := left(trim(coalesce(p_first_name, '')), 30);
  v_home boolean;
  v_area text;
  v_answers text := nullif(left(trim(coalesce(p_answers, '')), 300), '');
  price jsonb;
  v_minutes int;
  v_gap int;
  v_end timestamptz;
  v_from timestamptz;
  v_to timestamptz;
  problem text;
  dep int;
  plain int;
  v_full boolean := false;
  v_route text;
  v_card boolean := false;
  bk public.bookings%rowtype;
  o public.business_payouts%rowtype;
  v_code text;
  v_detail text;
begin
  if v_name = '' then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  select * into biz from public.businesses where id = p_business;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if biz.suspended then
    return jsonb_build_object('kind', 'off');
  end if;
  -- One booking at a time per business, so the last place can't go twice.
  perform 1 from public.booking_settings where business_id = p_business for update;
  select * into svc from public.business_services where id = p_service and business_id = p_business;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;

  v_home := biz.work_place = 'home' or (biz.work_place = 'both' and coalesce((p_choice ->> 'home')::boolean, false));
  v_area := nullif(left(concat_ws(', ', nullif(trim(coalesce(p_address, '')), ''), nullif(trim(coalesce(p_area, '')), '')), 120), '');
  if v_home and v_area is null then
    return jsonb_build_object('kind', 'bad_address');
  end if;
  if svc.questions is not null and v_answers is null then
    return jsonb_build_object('kind', 'bad_answers');
  end if;

  price := private.price_choice(svc, coalesce(p_choice, '{}'::jsonb), case when v_home then biz.travel_fee_kobo else 0 end, v_home);
  v_minutes := (price ->> 'minutes')::int;
  v_gap := case when svc.event_day then 0 else coalesce(private.gap_after(p_business, svc, v_home), 0) end;

  problem := private.choice_problem(p_business, p_start, v_minutes, v_gap, svc.event_day, null);
  if problem is not null then
    return jsonb_build_object('kind', problem);
  end if;
  if (select count(*) from public.bookings
      where business_id = p_business and phone = p_phone and status = 'booked' and starts_at > now()) >= 3 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  -- Missed bookings here before (no-show protection): the deposit is the full price.
  plain := private.deposit_on(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''));
  dep := private.deposit_on_for(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''), p_phone);
  v_full := dep > plain;
  v_route := case when dep > 0 then private.pay_route(p_business, coalesce(p_mode, '')) end;
  v_card := v_route = 'transfer' and private.card_too(p_business, coalesce(p_mode, ''));
  -- Paystack sends its receipt by email; a transfer needs none.
  if v_route = 'paystack' and coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    return jsonb_build_object('kind', 'bad_email');
  end if;

  v_end := p_start + make_interval(mins => v_minutes);
  if svc.event_day then
    v_from := ((p_start at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
    v_to := v_from + interval '1 day';
    v_end := least(v_end, v_to);
  else
    v_from := p_start;
    v_to := v_end + make_interval(mins => v_gap);
  end if;
  v_detail := nullif(left(concat_ws(' · ', price ->> 'detail', v_answers), 200), '');

  loop
    v_code := private.booking_code();
    exit when not exists (select 1 from public.bookings where code = v_code);
  end loop;
  insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, lead_id,
                               source, future_offers, code, view_token, visitor_id, created_by,
                               price_kobo, price_kind, detail, home_area, choice, answers, event_day, gap_minutes, busy_from, busy_to)
  values (p_business, svc.id, svc.name, greatest(15, (extract(epoch from (v_end - p_start)) / 60)::int), p_start, v_end, v_name, p_phone,
          private.booking_lead(p_business, p_phone, v_name), 'page', coalesce(p_future, false), v_code,
          encode(extensions.gen_random_bytes(12), 'hex'), p_visitor, auth.uid(),
          (price ->> 'total_kobo')::int, 'fixed', v_detail, case when v_home then v_area end,
          jsonb_strip_nulls(price - 'total_kobo' - 'minutes' - 'detail'), v_answers, svc.event_day, nullif(v_gap, 0), v_from, v_to)
  returning * into bk;

  if dep = 0 then
    return jsonb_build_object('kind', 'booked', 'token', bk.view_token, 'code', bk.code, 'id', bk.id, 'total_kobo', bk.price_kobo);
  end if;
  select * into o from public.business_payouts where business_id = p_business;
  update public.bookings
  set status = 'held',
      hold_expires_at = now() + case when v_route = 'transfer' then private.transfer_hold() else interval '10 minutes' end,
      terms_shown_at = now(), deposit_kobo = dep,
      -- Event days always count the deposit towards the bill (lib/booking-price.ts).
      deposit_counts = svc.event_day or v_full or coalesce((select deposit_counts from public.booking_settings where business_id = p_business), true),
      deposit_email = nullif(left(trim(coalesce(p_email, '')), 120), ''),
      deposit_subaccount = case when v_route = 'paystack' or v_card then o.subaccount_code end,
      deposit_mode = case when v_route = 'paystack' or v_card then o.paystack_mode end,
      pay_by = v_route,
      transfer_account = case when v_route = 'transfer' then private.transfer_account(p_business) end
  where id = bk.id;
  return jsonb_build_object('kind', 'pay', 'token', bk.view_token, 'id', bk.id, 'code', bk.code, 'deposit_kobo', dep,
                            'total_kobo', bk.price_kobo, 'full', v_full, 'pay_by', v_route, 'card_too', v_card,
                            'account', case when v_route = 'transfer' then private.transfer_account(p_business) end);
end;
$$;

-- "Pay by card instead" on a transfer booking (server only): it becomes a Paystack booking with
-- the usual 10 minutes, as long as the business takes cards too and the customer hasn't sent yet.
create function public.switch_to_card(p_token text, p_email text, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
begin
  select * into b from public.bookings where view_token = p_token for update;
  if b.id is null or b.status <> 'held' or b.pay_by <> 'transfer' or b.transfer_sent_at is not null then
    return jsonb_build_object('kind', 'no');
  end if;
  if not private.card_too(b.business_id, coalesce(p_mode, '')) or b.deposit_subaccount is null then
    return jsonb_build_object('kind', 'no_cards');
  end if;
  if coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    return jsonb_build_object('kind', 'bad_email');
  end if;
  update public.bookings
  set pay_by = 'paystack', deposit_email = left(trim(p_email), 120), hold_expires_at = greatest(hold_expires_at, now() + interval '10 minutes')
  where id = b.id;
  return jsonb_build_object('kind', 'card');
end;
$$;

-- "I've sent it" (server only, rate-limited by its route). Keeps the time until the owner answers
-- (at most 7 days, D2). A hold that ran out comes back if the time is still free. Answers what the
-- owner's alert needs.
create function public.mark_transfer_sent(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  s public.booking_settings%rowtype;
  v_first boolean;
begin
  select * into b from public.bookings where view_token = p_token for update;
  if b.id is null or b.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if b.transfer_answer = 'received' or b.status in ('booked', 'arrived', 'no_show') then
    return jsonb_build_object('kind', 'confirmed');
  end if;
  if b.status <> 'held' then
    return jsonb_build_object('kind', b.status);
  end if;
  if b.hold_expires_at <= now() then
    perform 1 from public.booking_settings where business_id = b.business_id for update;
    select * into s from public.booking_settings where business_id = b.business_id;
    if b.starts_at < now() or private.time_full(b.business_id, b.starts_at, b.minutes, b.id, s.capacity) then
      update public.bookings set status = 'cancelled', cancelled_at = now() where id = b.id;
      return jsonb_build_object('kind', 'taken');
    end if;
  end if;
  v_first := b.transfer_sent_at is null or coalesce(b.transfer_answer = 'not_received', false);
  update public.bookings
  set transfer_sent_at = case when v_first then now() else transfer_sent_at end,
      transfer_answer = null, transfer_answered_at = null, transfer_answered_by = null,
      transfer_reminders = case when v_first then 0 else transfer_reminders end,
      hold_expires_at = now() + interval '7 days'
  where id = b.id;
  return jsonb_build_object('kind', 'sent', 'id', b.id, 'business_id', b.business_id, 'alert', v_first);
end;
$$;

-- Got it / Not received (owner only). Got it books it with the deposit by transfer, today (or the
-- amount they really sent); Not received keeps the time 2 more hours (D2). Answering twice gives the
-- first answer. A hold that ran out is booked only if the time is still free.
create function public.answer_transfer(p_booking uuid, p_received boolean, p_kobo int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  s public.booking_settings%rowtype;
  v_kobo int;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or b.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(b.business_id);
  if b.transfer_answer = 'received' or b.deposit_paid_at is not null then
    return jsonb_build_object('kind', 'already', 'answer', 'received');
  end if;
  if b.status <> 'held' then
    return jsonb_build_object('kind', b.status);
  end if;
  if not coalesce(p_received, false) then
    update public.bookings
    set transfer_answer = 'not_received', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
        hold_expires_at = now() + interval '2 hours'
    where id = b.id;
    return jsonb_build_object('kind', 'not_received', 'id', b.id);
  end if;
  v_kobo := coalesce(p_kobo, b.deposit_kobo);
  if v_kobo is null or v_kobo < 100 or v_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  if b.hold_expires_at <= now() then
    perform 1 from public.booking_settings where business_id = b.business_id for update;
    select * into s from public.booking_settings where business_id = b.business_id;
    if private.time_full(b.business_id, b.starts_at, b.minutes, b.id, s.capacity) then
      return jsonb_build_object('kind', 'taken', 'id', b.id);
    end if;
  end if;
  update public.bookings
  set status = 'booked', hold_expires_at = null, cancelled_at = null,
      deposit_paid_kobo = v_kobo, deposit_paid_at = now(), deposit_method = 'transfer', deposit_counts = true,
      deposit_tikka_kobo = 0, deposit_fee_kobo = 0,
      transfer_answer = 'received', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
      transfer_sent_at = coalesce(transfer_sent_at, now())
  where id = b.id;
  return jsonb_build_object('kind', 'received', 'id', b.id, 'token', b.view_token, 'first_name', b.first_name,
                            'kobo', v_kobo, 'short', v_kobo < coalesce(b.deposit_kobo, 0));
end;
$$;

/* ------------------------------------------------------------ payment links */

alter table public.pay_links
  add column pay_by text check (pay_by in ('paystack', 'transfer')),
  add column transfer_account jsonb,
  add column transfer_sent_at timestamptz,
  add column transfer_answer text check (transfer_answer in ('received', 'not_received')),
  add column transfer_answered_at timestamptz,
  add column transfer_answered_by uuid references auth.users (id) on delete set null,
  add column transfer_reminders int not null default 0,
  alter column subaccount_code drop not null,
  alter column paystack_mode drop not null;
update public.pay_links set pay_by = 'paystack';

create or replace function public.create_pay_link(p_business uuid, p_amount_kobo int, p_note text, p_name text, p_claim uuid, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  problem text := private.payments_problem(p_business);
  v_route text := private.pay_route(p_business, coalesce(p_mode, ''));
  o public.business_payouts%rowtype;
  max_k int;
  v_claim uuid;
  v_lead uuid;
  v_first text;
  v_token text;
  v_note text := left(trim(coalesce(p_note, '')), 80);
  v_name text := nullif(left(trim(coalesce(p_name, '')), 30), '');
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner makes pay links' using errcode = 'insufficient_privilege';
  end if;
  if problem is not null then
    return jsonb_build_object('kind', problem);
  end if;
  select * into o from public.business_payouts where business_id = p_business;
  if not found then
    return jsonb_build_object('kind', 'no_account');
  end if;
  if v_route is null then
    -- An account that isn't ready: waiting for Tikka's check, or made with the other Paystack mode.
    return jsonb_build_object('kind', case when o.account_number is not null and public.direct_transfers_on() then 'account_check' else 'account_again' end);
  end if;
  select max_kobo into max_k from public.business_payments where business_id = p_business;
  if p_amount_kobo is null or p_amount_kobo < 10000 then
    return jsonb_build_object('kind', 'too_small');
  end if;
  if p_amount_kobo > max_k then
    return jsonb_build_object('kind', 'too_big', 'max_kobo', max_k);
  end if;
  if char_length(v_note) < 2 then
    return jsonb_build_object('kind', 'bad_note');
  end if;
  if p_claim is not null then
    select cl.id, cl.first_name, cl.lead_id into v_claim, v_first, v_lead
    from public.claims cl join public.drops d on d.id = cl.drop_id
    where cl.id = p_claim and d.business_id = p_business;
    if v_claim is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
    v_name := v_first;
  end if;
  loop
    v_token := (select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(private.crypto_random() * 31)::int, 1), '') from generate_series(1, 10));
    exit when not exists (select 1 from public.pay_links where token = v_token);
  end loop;
  insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, claim_id, lead_id,
                                subaccount_code, paystack_mode, created_by, pay_by, transfer_account)
  values (p_business, v_token, p_amount_kobo, v_note, v_name, v_claim, v_lead,
          case when v_route = 'paystack' then o.subaccount_code end, case when v_route = 'paystack' then o.paystack_mode end,
          auth.uid(), v_route, case when v_route = 'transfer' then private.transfer_account(p_business) end);
  return jsonb_build_object('kind', 'created', 'token', v_token, 'pay_by', v_route);
end;
$$;

-- The pay page (public): what it's for, how much, to whom, whether it's paid, and for a transfer
-- link the account while it's still open.
create or replace function public.pay_link_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'amount_kobo', p.amount_kobo, 'note', p.note, 'customer_name', p.customer_name, 'status', p.status,
    'paid_at', p.paid_at, 'paid_kobo', p.paid_kobo, 'business_slug', b.slug, 'business_id', b.id,
    'receipt_token', case when p.status = 'paid' then (select s.receipt_token from public.sales s where s.id = p.sale_id) end,
    'pay_by', coalesce(p.pay_by, 'paystack'),
    'account', case when p.pay_by = 'transfer' and p.status = 'open' then p.transfer_account end,
    'transfer_sent_at', p.transfer_sent_at, 'transfer_answer', p.transfer_answer,
    'id_checked', b.id_checked)
  from public.pay_links p join public.businesses b on b.id = p.business_id
  where p.token = p_token;
$$;

-- "I've sent it" on a payment link (server only, rate-limited by its route).
create function public.mark_link_sent(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  v_first boolean;
begin
  select * into p from public.pay_links where token = p_token for update;
  if p.id is null or p.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if p.status <> 'open' then
    return jsonb_build_object('kind', p.status);
  end if;
  v_first := p.transfer_sent_at is null or coalesce(p.transfer_answer = 'not_received', false);
  update public.pay_links
  set transfer_sent_at = case when v_first then now() else transfer_sent_at end,
      transfer_answer = null, transfer_answered_at = null, transfer_answered_by = null,
      transfer_reminders = case when v_first then 0 else transfer_reminders end
  where id = p.id;
  return jsonb_build_object('kind', 'sent', 'id', p.id, 'business_id', p.business_id, 'alert', v_first);
end;
$$;

-- Got it / Not received on a payment link (owner only). Got it marks it paid as Paystack's return
-- would (a sale, its payment, the receipt), with ₦0 to Tikka. p_kobo: what they really sent.
create function public.answer_link_transfer(p_link uuid, p_received boolean, p_kobo int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  v_sale uuid;
  v_kobo int;
begin
  select * into p from public.pay_links where id = p_link for update;
  if p.id is null or p.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(p.business_id);
  if p.status = 'paid' then
    return jsonb_build_object('kind', 'already', 'answer', 'received');
  end if;
  if p.status <> 'open' then
    return jsonb_build_object('kind', p.status);
  end if;
  if not coalesce(p_received, false) then
    update public.pay_links set transfer_answer = 'not_received', transfer_answered_at = now(), transfer_answered_by = auth.uid()
    where id = p.id;
    return jsonb_build_object('kind', 'not_received', 'id', p.id);
  end if;
  v_kobo := coalesce(p_kobo, p.amount_kobo);
  if v_kobo < 100 or v_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  update public.pay_links
  set status = 'paid', reference = 'tr_' || p.token, paid_kobo = v_kobo, fee_kobo = 0, tikka_kobo = 0, paid_at = now(),
      transfer_answer = 'received', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
      transfer_sent_at = coalesce(transfer_sent_at, now())
  where id = p.id;
  v_sale := p.sale_id;
  if v_sale is null or not exists (select 1 from public.sales where id = v_sale) then
    insert into public.sales (business_id, name, item, total_kobo, phone)
    values (p.business_id, coalesce(p.customer_name, 'Customer'), left(p.note, 60), v_kobo,
            coalesce(p.phone, (select l.phone from public.leads l where l.id = p.lead_id)))
    returning id into v_sale;
    update public.pay_links set sale_id = v_sale where id = p.id;
  end if;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (v_sale, p.business_id, v_kobo, 'pay_link');
  perform private.give_receipt(v_sale);
  return jsonb_build_object('kind', 'received', 'id', p.id, 'token', p.token, 'kobo', v_kobo);
end;
$$;

/* ------------------------------------------------------------ the owner's list and reminders */

-- Payments to check (owner only): transfers customers say they sent, not answered yet, oldest first.
create function public.waiting_transfers(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(x order by x ->> 'sent_at')
    from (
      select jsonb_build_object('kind', 'booking', 'id', b.id, 'first_name', b.first_name, 'phone', b.phone,
               'kobo', b.deposit_kobo, 'for', b.service_name, 'starts_at', b.starts_at, 'ref', b.code,
               'sent_at', b.transfer_sent_at, 'token', b.view_token) as x
      from public.bookings b
      where b.business_id = p_business and b.pay_by = 'transfer' and b.status = 'held'
        and b.transfer_sent_at is not null and b.transfer_answer is null
      union all
      select jsonb_build_object('kind', 'link', 'id', p.id, 'first_name', coalesce(p.customer_name, 'Customer'), 'phone', p.phone,
               'kobo', p.amount_kobo, 'for', p.note, 'starts_at', null, 'ref', upper(p.token),
               'sent_at', p.transfer_sent_at, 'token', p.token)
      from public.pay_links p
      where p.business_id = p_business and p.pay_by = 'transfer' and p.status = 'open'
        and p.transfer_sent_at is not null and p.transfer_answer is null
    ) w), '[]'::jsonb);
end;
$$;

-- The owner's alert when a customer taps "I've sent it" (server only): never the number.
create function public.transfer_alert(p_kind text, p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business_id', z.id, 'business_name', z.name, 'first_name', w.first_name, 'kobo', w.kobo, 'for', w.what,
    'starts_at', w.starts_at, 'ref', w.ref,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
      where s.business_id = z.id), '[]'::jsonb))
  from (
    select b.business_id, b.first_name, b.deposit_kobo as kobo, b.service_name as what, b.starts_at, b.code as ref
    from public.bookings b where p_kind = 'booking' and b.id = p_id
    union all
    select p.business_id, coalesce(p.customer_name, 'Customer'), p.amount_kobo, p.note, null::timestamptz, upper(p.token)
    from public.pay_links p where p_kind = 'link' and p.id = p_id
  ) w join public.businesses z on z.id = w.business_id;
$$;

-- Reminders (server only, from the outbound cron): unanswered transfers due another push after 30
-- minutes, 3 hours, then the next morning (about 16 hours after). Marking sent bumps the count.
create function public.transfers_to_remind() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', w.kind, 'id', w.id)), '[]'::jsonb)
  from (
    select 'booking' as kind, b.id, b.transfer_sent_at as sent, b.transfer_reminders as n
    from public.bookings b
    where b.pay_by = 'transfer' and b.status = 'held' and b.transfer_sent_at is not null and b.transfer_answer is null
    union all
    select 'link', p.id, p.transfer_sent_at, p.transfer_reminders
    from public.pay_links p
    where p.pay_by = 'transfer' and p.status = 'open' and p.transfer_sent_at is not null and p.transfer_answer is null
  ) w
  where w.n < 3
    and w.sent <= now() - case w.n when 0 then interval '30 minutes' when 1 then interval '3 hours' else interval '16 hours' end;
$$;

create function public.transfer_reminded(p_kind text, p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.bookings set transfer_reminders = transfer_reminders + 1 where p_kind = 'booking' and id = p_id;
  update public.pay_links set transfer_reminders = transfer_reminders + 1 where p_kind = 'link' and id = p_id;
$$;

/* ------------------------------------------------------------ the pass */

create or replace function public.booking_pass(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', b.code, 'service', b.service_name, 'minutes', b.minutes, 'starts_at', b.starts_at, 'status', b.status,
    'first_name', b.first_name, 'moved', b.moved_at is not null, 'business_slug', z.slug, 'business_id', z.id,
    'tikka_token', c.view_token,
    'tikka_reward', case when c.id is null then null
      else coalesce((select r.title from public.cards k join public.rewards r on r.id = k.reward_id where k.id = c.card_id),
                    (select d.bounce_back ->> 'title' from public.drops d where d.id = c.drop_id)) end,
    'tikka_used', c.redeemed_at is not null,
    'deposit_kobo', b.deposit_kobo, 'deposit_paid_kobo', b.deposit_paid_kobo, 'deposit_counts', b.deposit_counts,
    'deposit_method', b.deposit_method,
    'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'hold_live', b.status = 'held' and b.hold_expires_at > now(),
    'detail', b.detail, 'home', b.home_area is not null, 'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
    'source', b.source, 'paid_in_full', b.paid_in_full,
    'pay_by', b.pay_by, 'hold_until', case when b.status = 'held' then b.hold_expires_at end,
    'account', case when b.pay_by = 'transfer' and b.status = 'held' then b.transfer_account end,
    'transfer_sent_at', b.transfer_sent_at, 'transfer_answer', b.transfer_answer,
    'card_too', b.pay_by = 'transfer' and b.status = 'held' and b.transfer_sent_at is null and b.deposit_subaccount is not null,
    'id_checked', z.id_checked)
  from public.bookings b
  join public.businesses z on z.id = b.business_id
  left join public.claims c on c.id = b.claim_id
  where b.view_token = p_token;
$$;

-- Finish paying on an unpaid hold: a transfer hold gets its 30 minutes again.
create or replace function public.rehold_booking(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  s public.booking_settings%rowtype;
begin
  select * into b from public.bookings where view_token = p_token;
  if not found or b.status <> 'held' then
    return jsonb_build_object('kind', coalesce(b.status, 'not_found'));
  end if;
  if b.hold_expires_at > now() then
    return jsonb_build_object('kind', 'held');
  end if;
  perform 1 from public.booking_settings where business_id = b.business_id for update;
  select * into s from public.booking_settings where business_id = b.business_id;
  if b.starts_at < now() + make_interval(mins => s.notice_minutes) or private.time_full(b.business_id, b.starts_at, b.minutes, b.id, s.capacity) then
    update public.bookings set status = 'cancelled', cancelled_at = now() where id = b.id;
    return jsonb_build_object('kind', 'taken');
  end if;
  update public.bookings
  set hold_expires_at = now() + case when b.pay_by = 'transfer' then private.transfer_hold() else interval '10 minutes' end
  where id = b.id;
  return jsonb_build_object('kind', 'held');
end;
$$;

/* ------------------------------------------------------------ saving the account */

-- The bank account with its full number (server only, the owner checked by the caller's id, as
-- save_payout() does). A new or different number needs Tikka's check again (D3); the subaccount is
-- optional.
create function public.save_payout_account(
  p_business uuid, p_user uuid, p_bank_code text, p_bank_name text, p_account_number text, p_account_name text,
  p_subaccount text, p_mode text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  problem text := private.payments_problem(p_business);
  old public.business_payouts%rowtype;
  v_changed boolean;
begin
  if not exists (select 1 from public.business_members where business_id = p_business and user_id = p_user and role = 'owner') then
    raise exception 'Only the owner sets up getting paid' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_account_number, '') !~ '^[0-9]{10}$' then
    return jsonb_build_object('kind', 'bad_number');
  end if;
  if problem is not null and problem not in ('not_enabled', 'not_verified', 'needs_id') then
    return jsonb_build_object('kind', problem);
  end if;
  select * into old from public.business_payouts where business_id = p_business for update;
  v_changed := old.business_id is null or old.account_number is distinct from p_account_number;
  insert into public.business_payouts (business_id, bank_code, bank_name, account_last4, account_name, subaccount_code,
                                       confirmed_by, paystack_mode, account_number, number_set_at)
  values (p_business, p_bank_code, p_bank_name, right(p_account_number, 4), p_account_name, nullif(p_subaccount, ''), p_user,
          case when nullif(p_subaccount, '') is not null then p_mode end, p_account_number, now())
  on conflict (business_id) do update
    set bank_code = excluded.bank_code, bank_name = excluded.bank_name, account_last4 = excluded.account_last4,
        account_name = excluded.account_name,
        subaccount_code = coalesce(excluded.subaccount_code, case when v_changed then null else business_payouts.subaccount_code end),
        paystack_mode = coalesce(excluded.paystack_mode, case when v_changed then null else business_payouts.paystack_mode end),
        confirmed_by = excluded.confirmed_by, confirmed_at = now(), account_number = excluded.account_number,
        number_set_at = case when v_changed then now() else business_payouts.number_set_at end;
  return jsonb_build_object('kind', 'saved', 'replaced', old.subaccount_code, 'changed', v_changed,
    'needs_check', v_changed and exists (select 1 from public.business_kyc where business_id = p_business and status = 'approved'));
end;
$$;

-- Take cards too (owner only): transfer, or transfer and card (D1).
create function public.set_pay_method(p_business uuid, p_method text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_method not in ('transfer', 'both') then
    return 'bad_method';
  end if;
  update public.business_payments set method = p_method, updated_at = now() where business_id = p_business;
  if not found then
    insert into public.business_payments (business_id, enabled, method) values (p_business, false, p_method);
  end if;
  return 'saved';
end;
$$;

-- What Get paid needs to show the account (owner only): the masked number, whether it's checked,
-- and how the business is paid.
create function public.transfer_state(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.business_payouts%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into o from public.business_payouts where business_id = p_business;
  return jsonb_build_object(
    'on', public.direct_transfers_on(),
    'method', coalesce((select method from public.business_payments where business_id = p_business), 'transfer'),
    'has_number', o.account_number is not null,
    'bank_name', o.bank_name, 'last4', o.account_last4, 'account_name', o.account_name,
    'checked', o.account_number is not null and o.account_checked_at is not null and o.account_checked_at >= coalesce(o.number_set_at, o.account_checked_at),
    'route', private.pay_route(p_business, coalesce(o.paystack_mode, '')),
    'waiting', (select count(*) from public.bookings b where b.business_id = p_business and b.pay_by = 'transfer' and b.status = 'held'
                  and b.transfer_sent_at is not null and b.transfer_answer is null)
             + (select count(*) from public.pay_links p where p.business_id = p_business and p.pay_by = 'transfer' and p.status = 'open'
                  and p.transfer_sent_at is not null and p.transfer_answer is null));
end;
$$;

/* ------------------------------------------------------------ Tikka admin's check */

-- Approving the ID checks the account on file too (admin sees the ID name against the bank's).
create or replace function public.admin_review_kyc(p_business uuid, p_approve boolean, p_note text, p_max_kobo int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  if not exists (select 1 from public.business_kyc where business_id = p_business) then
    return jsonb_build_object('kind', 'nothing_to_review');
  end if;
  if p_approve then
    if p_max_kobo is null or p_max_kobo < 100000 or p_max_kobo > 100000000 then
      return jsonb_build_object('kind', 'bad_limit');
    end if;
    update public.business_kyc set status = 'approved', review_note = null, reviewed_by = auth.uid(), reviewed_at = now()
    where business_id = p_business;
    update public.businesses set verified = true where id = p_business;
    insert into public.business_payments (business_id, enabled, max_kobo, updated_by, kyc_grace_until, method)
    values (p_business, true, p_max_kobo, auth.uid(), null,
            case when exists (select 1 from public.business_payouts where business_id = p_business and account_number is null and subaccount_code is not null)
                 then 'card' else 'transfer' end)
    on conflict (business_id) do update
      set enabled = true, max_kobo = excluded.max_kobo, updated_at = now(), updated_by = auth.uid(), kyc_grace_until = null;
    update public.business_payouts set account_checked_at = now(), account_checked_by = auth.uid()
    where business_id = p_business and account_number is not null;
    return jsonb_build_object('kind', 'approved', 'deposits_live', private.mark_deposits_live(p_business));
  end if;
  if p_note is null or trim(p_note) = '' or char_length(trim(p_note)) > 200 then
    return jsonb_build_object('kind', 'needs_note');
  end if;
  update public.business_kyc set status = 'again', review_note = trim(p_note), reviewed_by = auth.uid(), reviewed_at = now()
  where business_id = p_business;
  return jsonb_build_object('kind', 'asked_again');
end;
$$;

-- Accounts added or changed after the ID was approved, waiting for Tikka's look (admin only).
create function public.admin_accounts_to_check() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.is_admin() then coalesce(jsonb_agg(jsonb_build_object(
      'business_id', z.id, 'name', z.name, 'slug', z.slug, 'bank_name', o.bank_name, 'account_number', o.account_number,
      'account_name', o.account_name, 'id_name', k.id_name, 'set_at', o.number_set_at, 'checked_before', o.account_checked_at is not null)
      order by o.number_set_at), '[]'::jsonb) end
  from public.business_payouts o
  join public.businesses z on z.id = o.business_id
  join public.business_kyc k on k.business_id = o.business_id and k.status = 'approved'
  where o.account_number is not null
    and (o.account_checked_at is null or o.account_checked_at < o.number_set_at);
$$;

create function public.admin_check_account(p_business uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  update public.business_payouts set account_checked_at = now(), account_checked_by = auth.uid()
  where business_id = p_business and account_number is not null;
  if not found then
    return 'not_found';
  end if;
  perform private.mark_deposits_live(p_business);
  return 'checked';
end;
$$;

-- The account-number fill from Paystack (scripts/backfill-account-numbers.ts, after the founder
-- sees the list; server only): the number Paystack holds for the subaccount, checked, and the
-- business moved to transfers with cards kept (D5).
create function public.backfill_account_number(p_business uuid, p_account_number text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_account_number, '') !~ '^[0-9]{10}$' then
    return 'bad_number';
  end if;
  update public.business_payouts
  set account_number = p_account_number, number_set_at = now(), account_checked_at = now()
  where business_id = p_business and account_number is null and account_last4 = right(p_account_number, 4);
  if not found then
    return 'skipped';
  end if;
  update public.business_payments set method = 'both' where business_id = p_business and method = 'card';
  return 'filled';
end;
$$;

-- The old call (last 4 digits only, code deployed before this): a different account forgets the
-- full number, so customers are never shown a number that isn't the account on file.
create or replace function public.save_payout(
  p_business uuid, p_user uuid, p_bank_code text, p_bank_name text, p_last4 text, p_account_name text, p_subaccount text, p_mode text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  problem text := private.payments_problem(p_business);
  old text;
begin
  if not exists (select 1 from public.business_members where business_id = p_business and user_id = p_user and role = 'owner') then
    raise exception 'Only the owner sets up getting paid' using errcode = 'insufficient_privilege';
  end if;
  if problem is not null and not (
    problem in ('not_enabled', 'not_verified', 'needs_id')
    and exists (select 1 from public.business_kyc where business_id = p_business and status in ('submitted', 'approved'))
  ) then
    return jsonb_build_object('kind', problem);
  end if;
  select subaccount_code into old from public.business_payouts where business_id = p_business for update;
  insert into public.business_payouts (business_id, bank_code, bank_name, account_last4, account_name, subaccount_code, confirmed_by, paystack_mode)
  values (p_business, p_bank_code, p_bank_name, p_last4, p_account_name, p_subaccount, p_user, p_mode)
  on conflict (business_id) do update
    set bank_code = excluded.bank_code, bank_name = excluded.bank_name, account_last4 = excluded.account_last4,
        account_name = excluded.account_name, subaccount_code = excluded.subaccount_code,
        confirmed_by = excluded.confirmed_by, confirmed_at = now(), paystack_mode = excluded.paystack_mode,
        account_number = case when business_payouts.bank_code = excluded.bank_code and business_payouts.account_last4 = excluded.account_last4
                               then business_payouts.account_number end;
  return jsonb_build_object('kind', 'saved', 'replaced', old);
end;
$$;

-- Get paid, Money and the payment-link sheets: whether customers can pay by transfer now, and how
-- the business is paid, next to what payout_state() always said.
create or replace function public.payout_state(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.business_payouts%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sets up getting paid' using errcode = 'insufficient_privilege';
  end if;
  select * into o from public.business_payouts where business_id = p_business;
  return jsonb_build_object(
    'problem', private.payments_problem(p_business),
    'max_kobo', coalesce((select max_kobo from public.business_payments where business_id = p_business), 2000000),
    'payout', (select jsonb_build_object('bank_name', o.bank_name, 'last4', o.account_last4, 'account_name', o.account_name,
                                          'confirmed_at', o.confirmed_at, 'mode', o.paystack_mode)
               where o.business_id is not null),
    'kyc', (select jsonb_build_object('status', k.status, 'note', k.review_note, 'id_type', k.id_type,
                                       'registered', k.registered, 'submitted_at', k.submitted_at)
            from public.business_kyc k where k.business_id = p_business),
    'grace_until', (select kyc_grace_until from public.business_payments where business_id = p_business and kyc_grace_until > now()),
    'transfer', jsonb_build_object(
      'on', public.direct_transfers_on(),
      'method', coalesce((select method from public.business_payments where business_id = p_business), 'transfer'),
      'has_number', o.account_number is not null,
      'checked', o.account_number is not null and o.account_checked_at is not null and o.account_checked_at >= coalesce(o.number_set_at, o.account_checked_at),
      'ready', private.pay_route(p_business, 'live') = 'transfer'));
end;
$$;

-- The booking sheet's price (server only): also how the deposit is paid, so the sheet asks for an
-- email only for cards and shows no service fee on a transfer.
create or replace function public.price_booking(p_business uuid, p_service uuid, p_choice jsonb, p_mode text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  biz public.businesses%rowtype;
  svc public.business_services%rowtype;
  v_home boolean;
  price jsonb;
  plain int;
  dep int;
begin
  select * into biz from public.businesses where id = p_business and not suspended;
  select * into svc from public.business_services where id = p_service and business_id = p_business;
  if biz.id is null or svc.id is null then
    return null;
  end if;
  v_home := biz.work_place = 'home' or (biz.work_place = 'both' and coalesce((p_choice ->> 'home')::boolean, false));
  price := private.price_choice(svc, coalesce(p_choice, '{}'::jsonb), case when v_home then biz.travel_fee_kobo else 0 end, v_home);
  plain := private.deposit_on(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''));
  dep := private.deposit_on_for(p_business, svc, (price ->> 'total_kobo')::bigint, coalesce(p_mode, ''), p_phone);
  return jsonb_build_object(
    'total_kobo', price -> 'total_kobo', 'minutes', price -> 'minutes', 'detail', price -> 'detail', 'home', v_home,
    'qty', price -> 'qty', 'unit_kobo', price -> 'unit_kobo',
    'deposit_kobo', dep,
    'full', dep > plain,
    'deposit_counts', svc.event_day or dep > plain or coalesce((select deposit_counts from public.booking_settings where business_id = p_business), true),
    'gap_minutes', case when svc.event_day then 0 else coalesce(private.gap_after(p_business, svc, v_home), 0) end,
    'pay_by', private.pay_route(p_business, coalesce(p_mode, '')),
    'card_too', private.card_too(p_business, coalesce(p_mode, '')));
end;
$$;

-- Partners' ₦1,000 bonus: a business's first deposit counts when it was paid by transfer and the owner
-- confirmed it, the same as a live Paystack deposit (docs/DIRECT_TRANSFERS.md §9).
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
          where k.business_id = b.id and k.deposit_paid_at is not null and (k.deposit_mode = 'live' or k.pay_by = 'transfer')) d on true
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
        where k.business_id = b.id and k.deposit_paid_at is not null and (k.deposit_mode = 'live' or k.pay_by = 'transfer')) d on true
      left join lateral (
        select sum(y.amount_kobo) as kobo from public.payments y
        where y.business_id = b.id and y.kind = 'plus' and y.status = 'paid'
          and y.paid_at < r.created_at + interval '12 months') pl on true
      where r.partner_id = p.id
    ) x);
end;
$$;

/* ------------------------------------------------------------ grants */

revoke all on function private.pay_route(uuid, text), private.card_too(uuid, text), private.transfer_account(uuid),
  private.transfer_hold() from public, anon, authenticated;
revoke all on function public.save_payout_account(uuid, uuid, text, text, text, text, text, text),
  public.switch_to_card(text, text, text), public.mark_transfer_sent(text), public.mark_link_sent(text),
  public.transfer_alert(text, uuid), public.transfers_to_remind(), public.transfer_reminded(text, uuid),
  public.backfill_account_number(uuid, text) from public, anon, authenticated;
grant execute on function public.save_payout_account(uuid, uuid, text, text, text, text, text, text),
  public.switch_to_card(text, text, text), public.mark_transfer_sent(text), public.mark_link_sent(text),
  public.transfer_alert(text, uuid), public.transfers_to_remind(), public.transfer_reminded(text, uuid),
  public.backfill_account_number(uuid, text) to service_role;
revoke all on function public.answer_transfer(uuid, boolean, int), public.answer_link_transfer(uuid, boolean, int),
  public.waiting_transfers(uuid), public.set_pay_method(uuid, text), public.transfer_state(uuid),
  public.admin_set_direct_transfers(boolean), public.admin_accounts_to_check(), public.admin_check_account(uuid)
  from public, anon;
grant execute on function public.answer_transfer(uuid, boolean, int), public.answer_link_transfer(uuid, boolean, int),
  public.waiting_transfers(uuid), public.set_pay_method(uuid, text), public.transfer_state(uuid),
  public.admin_set_direct_transfers(boolean), public.admin_accounts_to_check(), public.admin_check_account(uuid)
  to authenticated;
grant execute on function public.direct_transfers_on() to anon, authenticated, service_role;
