-- Payment tries, paying in full, and "Didn't finish paying" (10 Dec 2026).
--
-- Mannie tried to book Maril kay's Full glam twice and sent ₦25,000 by transfer each time: the
-- full price, when Paystack expected the ₦12,875 deposit. Paystack sent both back, Tikka never knew,
-- and nobody could see why. So:
--
-- * payment_tries: every checkout Tikka starts with Paystack (deposits, payment links, Tikka Plus,
--   drops), whether Paystack accepted it, and later what Paystack says happened (paid, failed,
--   abandoned), with its own words and the customer's steps. Written only by the server
--   (log_payment_try(), save_payment_check()); Tikka admins read it (admin_payment_tries()). Kept 90 days.
-- * Pay in full: a customer booking online can pay the whole price instead of the deposit, when
--   deposits are on and the price fits the business's maximum per payment (full_pay_kobo(),
--   hold_pay_full(); server only). It counts towards the bill, so the booking is paid in full.
-- * Didn't finish paying: bookings held for a deposit that ran out unpaid in the last 3 days, one per
--   number, unless that number booked since or the owner said Done (unpaid_holds(),
--   dismiss_unpaid_hold(); owner only, since they show the number).

/* ------------------------------------------------------------ payment tries */

create table public.payment_tries (
  reference text primary key,
  business_id uuid references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('deposit', 'pay_link', 'plus', 'drop', 'other')),
  mode text not null check (mode in ('test', 'live')),
  amount_kobo bigint not null check (amount_kobo >= 0),
  email text,
  -- started: Paystack gave a payment page; start_failed: Paystack refused to start it.
  outcome text not null default 'started'
    check (outcome in ('started', 'start_failed', 'paid', 'failed', 'abandoned', 'reversed')),
  -- Paystack's own words: the error when it refused, else its gateway response.
  message text,
  channel text,
  attempts int,
  errors int,
  -- Paystack's log of the customer's steps: [{type, message, time}].
  history jsonb,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  paid_at timestamptz
);
create index payment_tries_recent on public.payment_tries (created_at desc);
create index payment_tries_business on public.payment_tries (business_id, created_at desc);
create index payment_tries_open on public.payment_tries (created_at) where outcome in ('started', 'abandoned');
alter table public.payment_tries enable row level security;
revoke all on public.payment_tries from public, anon, authenticated;
-- No policies: only through the functions below.

-- Which business and kind a reference belongs to: bk_<pass>_…, pl_<link>_…, else a payment row.
create function private.payment_owner(p_reference text, out business_id uuid, out kind text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_reference like 'bk\_%' then
    select b.business_id, 'deposit' into business_id, kind from public.bookings b where b.view_token = split_part(p_reference, '_', 2);
  elsif p_reference like 'pl\_%' then
    select l.business_id, 'pay_link' into business_id, kind from public.pay_links l where l.token = split_part(p_reference, '_', 2);
  else
    select p.business_id, case when p.kind = 'plus' then 'plus' else 'drop' end into business_id, kind
    from public.payments p where p.paystack_reference = p_reference;
  end if;
  kind := coalesce(kind, 'other');
end;
$$;
revoke all on function private.payment_owner(text) from public, anon, authenticated;

-- The server started a checkout: Paystack gave a page (p_ok) or refused, with its message.
create function public.log_payment_try(p_reference text, p_mode text, p_amount_kobo bigint, p_email text, p_ok boolean, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o record;
begin
  if coalesce(p_reference, '') = '' or p_mode not in ('test', 'live') then
    return;
  end if;
  select * into o from private.payment_owner(p_reference);
  insert into public.payment_tries (reference, business_id, kind, mode, amount_kobo, email, outcome, message, checked_at)
  values (left(p_reference, 100), o.business_id, o.kind, p_mode, greatest(coalesce(p_amount_kobo, 0), 0), left(nullif(trim(p_email), ''), 120),
          case when p_ok then 'started' else 'start_failed' end, left(nullif(trim(p_message), ''), 300),
          case when p_ok then null else now() end)
  on conflict (reference) do nothing;
end;
$$;

-- Tries to ask Paystack about: started (or abandoned within 3 hours, in case they come back and pay)
-- at least 20 minutes ago, not asked in the last 30 minutes, of this key's mode. Also clears tries
-- older than 90 days.
create function public.payment_tries_to_check(p_mode text, p_limit int default 20) returns setof text
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.payment_tries where created_at < now() - interval '90 days';
  return query
    select t.reference from public.payment_tries t
    where t.mode = p_mode
      and t.created_at < now() - interval '20 minutes'
      and (t.outcome = 'started' and t.created_at > now() - interval '3 days'
           or t.outcome = 'abandoned' and t.created_at > now() - interval '3 hours')
      and (t.checked_at is null or t.checked_at < now() - interval '30 minutes')
    order by t.created_at
    limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

-- What Paystack says about a try (from verify, or the webhook on success).
create function public.save_payment_check(p_reference text, p_status text, p_message text, p_channel text,
                                          p_attempts int, p_errors int, p_history jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_outcome text := case p_status
    when 'success' then 'paid'
    when 'failed' then 'failed'
    when 'reversed' then 'reversed'
    when 'abandoned' then 'abandoned'
    else null end;
begin
  update public.payment_tries t set
    outcome = coalesce(v_outcome, t.outcome),
    message = coalesce(left(nullif(trim(p_message), ''), 300), t.message),
    channel = coalesce(left(nullif(trim(p_channel), ''), 30), t.channel),
    attempts = coalesce(p_attempts, t.attempts),
    errors = coalesce(p_errors, t.errors),
    history = case when jsonb_typeof(p_history) = 'array' then p_history else t.history end,
    checked_at = now(),
    paid_at = case when v_outcome = 'paid' then coalesce(t.paid_at, now()) else t.paid_at end
  where t.reference = p_reference and t.outcome <> 'paid';
end;
$$;

revoke all on function public.log_payment_try(text, text, bigint, text, boolean, text) from public, anon, authenticated;
revoke all on function public.payment_tries_to_check(text, int) from public, anon, authenticated;
revoke all on function public.save_payment_check(text, text, text, text, int, int, jsonb) from public, anon, authenticated;
grant execute on function public.log_payment_try(text, text, bigint, text, boolean, text) to service_role;
grant execute on function public.payment_tries_to_check(text, int) to service_role;
grant execute on function public.save_payment_check(text, text, text, text, int, int, jsonb) to service_role;

-- Tikka admin: the latest tries, everyone's or one business's. Emails are shortened (ad***@gmail.com).
create function public.admin_payment_tries(p_business uuid default null, p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row order by (row ->> 'created_at') desc) from (
      select jsonb_build_object(
        'reference', t.reference, 'kind', t.kind, 'mode', t.mode, 'amount_kobo', t.amount_kobo,
        'outcome', t.outcome, 'message', t.message, 'channel', t.channel,
        'attempts', t.attempts, 'errors', t.errors, 'history', t.history,
        'created_at', t.created_at, 'checked_at', t.checked_at, 'paid_at', t.paid_at,
        'email', case when t.email is null then null
                      else left(split_part(t.email, '@', 1), 2) || '***@' || split_part(t.email, '@', 2) end,
        'business_name', z.name, 'business_slug', z.slug,
        -- The booking's service and price, for a deposit: what they were paying for.
        'service', (select b.service_name from public.bookings b where t.kind = 'deposit' and b.view_token = split_part(t.reference, '_', 2)),
        'price_kobo', (select b.price_kobo from public.bookings b where t.kind = 'deposit' and b.view_token = split_part(t.reference, '_', 2))
      ) as row
      from public.payment_tries t
      left join public.businesses z on z.id = t.business_id
      where t.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 90))
        and (p_business is null or t.business_id = p_business)
      order by t.created_at desc
      limit 200
    ) x), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_payment_tries(uuid, int) from public, anon;
grant execute on function public.admin_payment_tries(uuid, int) to authenticated;

/* ------------------------------------------------------------ pay in full */

-- How much a customer may pay in full online for this business: the total when deposits are on
-- here (an account of this mode, payments ready, a deposit above 0) and it fits the maximum per
-- payment; else 0.
create function public.full_pay_kobo(p_business uuid, p_service uuid, p_total bigint, p_mode text) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare
  svc public.business_services%rowtype;
  max_k bigint;
begin
  select * into svc from public.business_services where id = p_service and business_id = p_business;
  if svc.id is null or coalesce(p_total, 0) < 100000 then
    return 0;
  end if;
  if private.deposit_on(p_business, svc, p_total, coalesce(p_mode, '')) <= 0 then
    return 0;
  end if;
  select max_kobo into max_k from public.business_payments where business_id = p_business;
  if max_k is not null and p_total > max_k then
    return 0;
  end if;
  return p_total;
end;
$$;

-- Straight after book_time_v2() holds a time for a deposit: the customer chose to pay it all.
-- Only a fresh page hold that hasn't been paid, and only up to full_pay_kobo().
create function public.hold_pay_full(p_token text, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_full bigint;
begin
  select * into b from public.bookings where view_token = p_token for update;
  if b.id is null or b.status <> 'held' or b.deposit_paid_at is not null or b.source <> 'page' then
    return jsonb_build_object('kind', 'no');
  end if;
  v_full := public.full_pay_kobo(b.business_id, b.service_id, b.price_kobo, p_mode);
  if v_full <= coalesce(b.deposit_kobo, 0) then
    return jsonb_build_object('kind', case when v_full > 0 then 'full' else 'no' end, 'deposit_kobo', b.deposit_kobo);
  end if;
  update public.bookings set deposit_kobo = v_full::int, deposit_counts = true where id = b.id;
  return jsonb_build_object('kind', 'full', 'deposit_kobo', v_full);
end;
$$;

revoke all on function public.full_pay_kobo(uuid, uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.hold_pay_full(text, text) from public, anon, authenticated;
grant execute on function public.full_pay_kobo(uuid, uuid, bigint, text) to service_role;
grant execute on function public.hold_pay_full(text, text) to service_role;

/* ------------------------------------------------------------ didn't finish paying */

alter table public.bookings add column unpaid_seen_at timestamptz;

-- Held for a deposit, ran out unpaid, in the last 3 days: the latest per number, unless that number
-- has a booking made since (booked or arrived) or the owner said Done. Owner only.
create function public.unpaid_holds(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', h.id, 'first_name', h.first_name, 'phone', h.phone, 'service', h.service_name,
        'starts_at', h.starts_at, 'deposit_kobo', h.deposit_kobo, 'price_kobo', h.price_kobo,
        'created_at', h.created_at, 'tries', h.tries,
        'paid_kobo', coalesce((
          select t.amount_kobo from public.payment_tries t
          where t.reference like 'bk\_' || h.view_token || '\_%' order by t.created_at desc limit 1), null))
      order by h.created_at desc)
    from (
      select distinct on (b.phone) b.*,
             count(*) over (partition by b.phone) as tries
      from public.bookings b
      where b.business_id = p_business and b.status = 'held' and b.source = 'page'
        and b.hold_expires_at < now() and b.created_at > now() - interval '3 days'
        and b.unpaid_seen_at is null
        and not exists (
          select 1 from public.bookings n
          where n.business_id = p_business and n.phone = b.phone and n.created_at > b.created_at
            and n.status in ('booked', 'arrived'))
      order by b.phone, b.created_at desc
    ) h), '[]'::jsonb);
end;
$$;

-- "Done": hide that number's unpaid holds here.
create function public.dismiss_unpaid_hold(p_business uuid, p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text;
begin
  perform private.owner_or_raise(p_business);
  select phone into v_phone from public.bookings where id = p_booking and business_id = p_business;
  if v_phone is null then
    return;
  end if;
  update public.bookings set unpaid_seen_at = now()
  where business_id = p_business and phone = v_phone and status = 'held' and unpaid_seen_at is null;
end;
$$;

revoke all on function public.unpaid_holds(uuid) from public, anon;
revoke all on function public.dismiss_unpaid_hold(uuid, uuid) from public, anon;
grant execute on function public.unpaid_holds(uuid) to authenticated;
grant execute on function public.dismiss_unpaid_hold(uuid, uuid) to authenticated;
