-- Part-paid transfers (decided 15 Dec 2026). A customer booked soft glam, was asked for a ₦12,500
-- deposit, sent ₦5,000, then showed the owner a screenshot of ₦7,000. "I've sent it" didn't say how
-- much, Got it booked the time for the full deposit, and a second transfer had nowhere to go.
--
-- 1. The customer can say what they sent (mark_transfer_sent(p_token, p_said_kobo),
--    mark_link_sent(p_token, p_said_kobo)); the owner sees it next to what was asked.
-- 2. Every amount the owner confirms is kept (transfer_parts). A booking is confirmed only once what
--    came in reaches the deposit. Less than that keeps the time on hold as part-paid
--    (transfer_answer = 'part') for 24 hours, never later than 2 hours before the appointment (at
--    least an hour from now); the customer's pass asks for the rest and they can say they sent it
--    again. The owner can also Book them anyway (book_part_paid()).
-- 3. A part-paid hold that runs out frees the time; the owner is reminded to send the money back
--    (part_paid_transfers() 'refund', transfer_refund_done()). Tikka never refunds.
-- 4. More than the price books it at the price and reminds the owner to send back the difference.
-- 5. Payment links: a short payment records what came in and the rest stays owed on the sale, like
--    any part payment at the counter.

alter table public.bookings drop constraint if exists bookings_transfer_answer_check;
alter table public.bookings
  add constraint bookings_transfer_answer_check check (transfer_answer in ('received', 'not_received', 'part')),
  add column transfer_said_kobo int check (transfer_said_kobo between 100 and 1000000000),
  add column transfer_received_kobo int not null default 0,
  add column transfer_part_until timestamptz,
  add column transfer_missing_at timestamptz,
  add column refund_kobo int check (refund_kobo > 0),
  add column refund_done_at timestamptz;
alter table public.pay_links
  add column transfer_said_kobo int check (transfer_said_kobo between 100 and 1000000000);

-- Each amount the owner confirmed came in for a booking, in order.
create table public.transfer_parts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  kobo int not null check (kobo between 100 and 1000000000),
  said_kobo int,
  confirmed_at timestamptz not null default now(),
  confirmed_by uuid references auth.users (id) on delete set null
);
create index transfer_parts_booking on public.transfer_parts (booking_id, confirmed_at);
alter table public.transfer_parts enable row level security;
-- No direct access: owners read them through part_paid_transfers() and booking functions.

/* ------------------------------------------------------------ the customer */

-- "I've sent it" with how much (server only, rate-limited by its route). null: the amount asked.
-- On a part-paid booking it's "I've sent the rest": a new transfer for the owner to check.
create function public.mark_transfer_sent(p_token text, p_said_kobo int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  s public.booking_settings%rowtype;
  v_first boolean;
begin
  if p_said_kobo is not null and (p_said_kobo < 100 or p_said_kobo > 1000000000) then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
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
  if b.refund_done_at is not null then
    return jsonb_build_object('kind', 'cancelled');
  end if;
  if b.hold_expires_at <= now() then
    perform 1 from public.booking_settings where business_id = b.business_id for update;
    select * into s from public.booking_settings where business_id = b.business_id;
    if b.starts_at < now() or private.time_full(b.business_id, b.starts_at, b.minutes, b.id, s.capacity) then
      -- Part-paid: keep it, so the owner is reminded to send the money back.
      if b.transfer_received_kobo = 0 then
        update public.bookings set status = 'cancelled', cancelled_at = now() where id = b.id;
      end if;
      return jsonb_build_object('kind', 'taken');
    end if;
  end if;
  v_first := b.transfer_sent_at is null or coalesce(b.transfer_answer in ('not_received', 'part'), false);
  update public.bookings
  set transfer_sent_at = case when v_first then now() else transfer_sent_at end,
      transfer_answer = null, transfer_answered_at = null, transfer_answered_by = null,
      transfer_reminders = case when v_first then 0 else transfer_reminders end,
      transfer_said_kobo = p_said_kobo, transfer_missing_at = null,
      hold_expires_at = now() + interval '7 days'
  where id = b.id;
  return jsonb_build_object('kind', 'sent', 'id', b.id, 'business_id', b.business_id, 'alert', v_first);
end;
$$;

-- The old call (code deployed before this): the amount asked.
create or replace function public.mark_transfer_sent(p_token text) returns jsonb
language sql security definer set search_path = '' as $$
  select public.mark_transfer_sent(p_token, null::int);
$$;

create function public.mark_link_sent(p_token text, p_said_kobo int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  v_first boolean;
begin
  if p_said_kobo is not null and (p_said_kobo < 100 or p_said_kobo > 1000000000) then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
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
      transfer_reminders = case when v_first then 0 else transfer_reminders end,
      transfer_said_kobo = p_said_kobo
  where id = p.id;
  return jsonb_build_object('kind', 'sent', 'id', p.id, 'business_id', p.business_id, 'alert', v_first);
end;
$$;

create or replace function public.mark_link_sent(p_token text) returns jsonb
language sql security definer set search_path = '' as $$
  select public.mark_link_sent(p_token, null::int);
$$;

/* ------------------------------------------------------------ the owner */

-- How long a part-paid time waits for the rest: 24 hours, never later than 2 hours before the
-- appointment, and at least an hour from now.
create function private.part_paid_until(p_starts timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select least(now() + interval '24 hours', greatest(p_starts - interval '2 hours', now() + interval '1 hour'));
$$;

-- Books a held transfer booking with what came in (the deposit reached, or Book them anyway).
-- More than the price is kept at the price; the difference is for the owner to send back.
create function private.book_transfer(b public.bookings, p_total int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_keep int := case when coalesce(b.price_kobo, 0) > 0 then least(p_total, b.price_kobo) else p_total end;
  v_back int := p_total - v_keep;
begin
  update public.bookings
  set status = 'booked', hold_expires_at = null, cancelled_at = null,
      deposit_paid_kobo = v_keep, deposit_paid_at = now(), deposit_method = 'transfer', deposit_counts = true,
      deposit_tikka_kobo = 0, deposit_fee_kobo = 0,
      transfer_answer = 'received', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
      transfer_sent_at = coalesce(transfer_sent_at, now()), transfer_received_kobo = p_total,
      transfer_part_until = null, transfer_said_kobo = null, transfer_missing_at = null,
      refund_kobo = nullif(v_back, 0)
  where id = b.id;
  return jsonb_build_object('kind', 'received', 'id', b.id, 'token', b.view_token, 'first_name', b.first_name,
                            'kobo', p_total, 'short', p_total < coalesce(b.deposit_kobo, 0), 'back_kobo', v_back);
end;
$$;

-- Came in / Nothing came in (owner only). p_kobo: what the bank app shows for this transfer (null:
-- what's still asked). Added to what came in before; the deposit reached books it, less keeps the
-- time on hold as part-paid. Nothing came in keeps the time 2 more hours (or the part-paid wait).
create or replace function public.answer_transfer(p_booking uuid, p_received boolean, p_kobo int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  s public.booking_settings%rowtype;
  v_kobo int;
  v_total int;
  v_until timestamptz;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or b.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(b.business_id);
  if b.transfer_answer = 'received' or b.deposit_paid_at is not null then
    return jsonb_build_object('kind', 'already', 'answer', 'received');
  end if;
  if b.status <> 'held' or b.refund_done_at is not null then
    return jsonb_build_object('kind', case when b.status = 'held' then 'cancelled' else b.status end);
  end if;
  if not coalesce(p_received, false) then
    if b.transfer_received_kobo > 0 then
      update public.bookings
      set transfer_answer = 'part', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
          transfer_missing_at = now(), transfer_said_kobo = null,
          hold_expires_at = greatest(coalesce(b.transfer_part_until, now()), now() + interval '2 hours')
      where id = b.id;
    else
      update public.bookings
      set transfer_answer = 'not_received', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
          hold_expires_at = now() + interval '2 hours'
      where id = b.id;
    end if;
    return jsonb_build_object('kind', 'not_received', 'id', b.id);
  end if;
  v_kobo := coalesce(p_kobo, greatest(coalesce(b.deposit_kobo, 0) - b.transfer_received_kobo, 0));
  if v_kobo is null or v_kobo < 100 or v_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  v_total := b.transfer_received_kobo + v_kobo;
  insert into public.transfer_parts (business_id, booking_id, kobo, said_kobo, confirmed_by)
  values (b.business_id, b.id, v_kobo, b.transfer_said_kobo, auth.uid());

  -- A hold that ran out: the time may have gone. The money is in either way, so remember it and
  -- the owner is reminded to send it back.
  if b.hold_expires_at <= now() then
    perform 1 from public.booking_settings where business_id = b.business_id for update;
    select * into s from public.booking_settings where business_id = b.business_id;
    if b.starts_at < now() or private.time_full(b.business_id, b.starts_at, b.minutes, b.id, s.capacity) then
      update public.bookings set transfer_received_kobo = v_total, transfer_answer = 'part',
             transfer_answered_at = now(), transfer_answered_by = auth.uid(), transfer_said_kobo = null
      where id = b.id;
      return jsonb_build_object('kind', 'taken', 'id', b.id, 'kobo', v_total);
    end if;
  end if;

  if v_total >= coalesce(b.deposit_kobo, 0) then
    return private.book_transfer(b, v_total);
  end if;

  -- Less than the deposit: the time waits for the rest.
  v_until := case when b.transfer_received_kobo > 0 and b.transfer_part_until > now() then b.transfer_part_until
                  else private.part_paid_until(b.starts_at) end;
  update public.bookings
  set transfer_received_kobo = v_total, transfer_answer = 'part', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
      transfer_said_kobo = null, transfer_missing_at = null,
      transfer_part_until = v_until, hold_expires_at = v_until
  where id = b.id;
  return jsonb_build_object('kind', 'part', 'id', b.id, 'first_name', b.first_name, 'kobo', v_total,
                            'left_kobo', b.deposit_kobo - v_total, 'until', v_until, 'token', b.view_token);
end;
$$;

-- Book them anyway (owner only): a part-paid booking is booked with what came in; the rest is paid
-- at the appointment.
create function public.book_part_paid(p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  s public.booking_settings%rowtype;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or b.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(b.business_id);
  if b.status <> 'held' then
    return jsonb_build_object('kind', case when b.status in ('booked', 'arrived') then 'already' else b.status end);
  end if;
  if b.transfer_received_kobo <= 0 or b.refund_done_at is not null then
    return jsonb_build_object('kind', 'nothing_in');
  end if;
  if b.hold_expires_at <= now() then
    perform 1 from public.booking_settings where business_id = b.business_id for update;
    select * into s from public.booking_settings where business_id = b.business_id;
    if private.time_full(b.business_id, b.starts_at, b.minutes, b.id, s.capacity) then
      return jsonb_build_object('kind', 'taken', 'id', b.id);
    end if;
  end if;
  return private.book_transfer(b, b.transfer_received_kobo);
end;
$$;

-- "I've sent it back" (owner only): the money from a time that wasn't kept, or what was paid over
-- the price. A held one is cancelled with it.
create function public.transfer_refund_done(p_booking uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or b.pay_by is distinct from 'transfer' then
    return 'not_found';
  end if;
  perform private.owner_or_raise(b.business_id);
  if b.refund_done_at is not null then
    return 'already';
  end if;
  if b.status = 'held' and b.transfer_received_kobo > 0 then
    update public.bookings set refund_done_at = now(), status = 'cancelled', cancelled_at = now(), hold_expires_at = least(hold_expires_at, now())
    where id = b.id;
    return 'done';
  end if;
  if coalesce(b.refund_kobo, 0) > 0 then
    update public.bookings set refund_done_at = now() where id = b.id;
    return 'done';
  end if;
  return 'nothing';
end;
$$;

-- Part-paid and money to send back (owner only): 'waiting' (part-paid, waiting for the rest, not
-- a top-up the customer says they sent: that's in waiting_transfers()), and 'refund' (a part-paid
-- time that ran out or was taken, or paid over the price), each with the amounts confirmed.
create function public.part_paid_transfers(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(x order by x ->> 'state' desc, x ->> 'starts_at')
    from (
      select jsonb_build_object(
               'state', case when b.status = 'held' and b.hold_expires_at > now() and b.transfer_answer = 'part' then 'waiting' else 'refund' end,
               'id', b.id, 'first_name', b.first_name, 'phone', b.phone, 'for', b.service_name, 'starts_at', b.starts_at,
               'ref', b.code, 'token', b.view_token, 'deposit_kobo', b.deposit_kobo, 'price_kobo', b.price_kobo,
               'received_kobo', b.transfer_received_kobo,
               'refund_kobo', case when b.status = 'held' then b.transfer_received_kobo else b.refund_kobo end,
               'until', b.hold_expires_at, 'missing', b.transfer_missing_at is not null,
               'over_price', b.status <> 'held',
               'parts', coalesce((select jsonb_agg(jsonb_build_object('kobo', p.kobo, 'at', p.confirmed_at) order by p.confirmed_at)
                                  from public.transfer_parts p where p.booking_id = b.id), '[]'::jsonb)) as x
      from public.bookings b
      where b.business_id = p_business and b.pay_by = 'transfer' and b.refund_done_at is null
        and (
          (b.status = 'held' and b.transfer_received_kobo > 0
            and (b.transfer_answer = 'part' or b.hold_expires_at <= now()))
          or (b.status in ('booked', 'arrived', 'no_show') and coalesce(b.refund_kobo, 0) > 0
              and b.deposit_paid_at > now() - interval '30 days'))
        and b.created_at > now() - interval '60 days'
    ) w), '[]'::jsonb);
end;
$$;

-- Payments to check: also what came in before and what the customer says they sent, and the amount
-- still asked (kobo).
create or replace function public.waiting_transfers(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(x order by x ->> 'sent_at')
    from (
      select jsonb_build_object('kind', 'booking', 'id', b.id, 'first_name', b.first_name, 'phone', b.phone,
               'kobo', greatest(coalesce(b.deposit_kobo, 0) - b.transfer_received_kobo, 0), 'for', b.service_name,
               'starts_at', b.starts_at, 'ref', b.code, 'sent_at', b.transfer_sent_at, 'token', b.view_token,
               'said_kobo', b.transfer_said_kobo, 'received_kobo', b.transfer_received_kobo, 'deposit_kobo', b.deposit_kobo) as x
      from public.bookings b
      where b.business_id = p_business and b.pay_by = 'transfer' and b.status = 'held' and b.refund_done_at is null
        and b.transfer_sent_at is not null and b.transfer_answer is null
      union all
      select jsonb_build_object('kind', 'link', 'id', p.id, 'first_name', coalesce(p.customer_name, 'Customer'), 'phone', p.phone,
               'kobo', p.amount_kobo, 'for', p.note, 'starts_at', null, 'ref', upper(p.token),
               'sent_at', p.transfer_sent_at, 'token', p.token,
               'said_kobo', p.transfer_said_kobo, 'received_kobo', 0, 'deposit_kobo', p.amount_kobo)
      from public.pay_links p
      where p.business_id = p_business and p.pay_by = 'transfer' and p.status = 'open'
        and p.transfer_sent_at is not null and p.transfer_answer is null
    ) w), '[]'::jsonb);
end;
$$;

-- The owner's alert: what the customer says they sent, else what's still asked.
create or replace function public.transfer_alert(p_kind text, p_id uuid) returns jsonb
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
    select b.business_id, b.first_name,
           coalesce(b.transfer_said_kobo, greatest(coalesce(b.deposit_kobo, 0) - b.transfer_received_kobo, 0)) as kobo,
           b.service_name as what, b.starts_at, b.code as ref
    from public.bookings b where p_kind = 'booking' and b.id = p_id
    union all
    select p.business_id, coalesce(p.customer_name, 'Customer'), coalesce(p.transfer_said_kobo, p.amount_kobo), p.note, null::timestamptz, upper(p.token)
    from public.pay_links p where p_kind = 'link' and p.id = p_id
  ) w join public.businesses z on z.id = w.business_id;
$$;

-- Not marked as sent: part-paid ones are on their own list (part_paid_transfers()).
create or replace function public.unsent_transfers(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(x order by (x ->> 'copied_at') desc nulls last, x ->> 'created_at' desc)
    from (
      select jsonb_build_object('kind', 'booking', 'id', b.id, 'first_name', b.first_name, 'phone', b.phone,
               'kobo', b.deposit_kobo, 'for', b.service_name, 'starts_at', b.starts_at, 'ref', b.code,
               'token', b.view_token, 'created_at', b.created_at, 'copied_at', b.transfer_copied_at,
               'not_received', b.transfer_answer = 'not_received', 'expired', b.hold_expires_at <= now()) as x
      from public.bookings b
      where b.business_id = p_business and b.pay_by = 'transfer' and b.status = 'held'
        and (b.transfer_sent_at is null or b.transfer_answer = 'not_received')
        and b.transfer_received_kobo = 0
        and b.created_at > now() - interval '3 days' and b.unpaid_seen_at is null
        and b.deposit_kobo is not null
      union all
      select jsonb_build_object('kind', 'link', 'id', p.id, 'first_name', coalesce(p.customer_name, 'Customer'), 'phone', p.phone,
               'kobo', p.amount_kobo, 'for', p.note, 'starts_at', null, 'ref', upper(p.token),
               'token', p.token, 'created_at', p.created_at, 'copied_at', p.transfer_copied_at,
               'not_received', p.transfer_answer = 'not_received', 'expired', false)
      from public.pay_links p
      where p.business_id = p_business and p.pay_by = 'transfer' and p.status = 'open'
        and (p.transfer_sent_at is null or p.transfer_answer = 'not_received')
        and p.created_at > now() - interval '30 days'
    ) w), '[]'::jsonb);
end;
$$;

-- "Didn't finish paying" leaves out part-paid holds: they're on Check payments to send back.
create or replace function public.unpaid_holds(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', h.id, 'first_name', h.first_name, 'phone', h.phone, 'service', h.service_name,
        'starts_at', h.starts_at, 'deposit_kobo', h.deposit_kobo, 'price_kobo', h.price_kobo,
        'created_at', h.created_at, 'tries', h.tries, 'pay_by', h.pay_by,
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
        and b.unpaid_seen_at is null and b.transfer_received_kobo = 0
        and not exists (
          select 1 from public.bookings n
          where n.business_id = p_business and n.phone = b.phone and n.created_at > b.created_at
            and n.status in ('booked', 'arrived'))
      order by b.phone, b.created_at desc
    ) h), '[]'::jsonb);
end;
$$;

-- The pass: what came in so far, the part-paid wait, and money to come back.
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
    'account', case when b.pay_by = 'transfer' and b.status = 'held'
                     and not (b.transfer_received_kobo > 0 and b.hold_expires_at <= now()) then b.transfer_account end,
    'transfer_sent_at', b.transfer_sent_at, 'transfer_answer', b.transfer_answer,
    'transfer_said_kobo', b.transfer_said_kobo, 'transfer_received_kobo', b.transfer_received_kobo,
    'transfer_missing', b.transfer_missing_at is not null,
    'transfer_lapsed', b.status = 'held' and b.transfer_received_kobo > 0 and b.hold_expires_at <= now(),
    'card_too', b.pay_by = 'transfer' and b.status = 'held' and b.transfer_sent_at is null and b.deposit_subaccount is not null,
    'id_checked', z.id_checked)
  from public.bookings b
  join public.businesses z on z.id = b.business_id
  left join public.claims c on c.id = b.claim_id
  where b.view_token = p_token;
$$;

-- The pay page: what the customer says they sent.
create or replace function public.pay_link_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'amount_kobo', p.amount_kobo, 'note', p.note, 'customer_name', p.customer_name, 'status', p.status,
    'paid_at', p.paid_at, 'paid_kobo', p.paid_kobo, 'business_slug', b.slug, 'business_id', b.id,
    'receipt_token', case when p.status = 'paid' then (select s.receipt_token from public.sales s where s.id = p.sale_id) end,
    'pay_by', coalesce(p.pay_by, 'paystack'),
    'account', case when p.pay_by = 'transfer' and p.status = 'open' then p.transfer_account end,
    'transfer_sent_at', p.transfer_sent_at, 'transfer_answer', p.transfer_answer,
    'transfer_said_kobo', p.transfer_said_kobo,
    'id_checked', b.id_checked)
  from public.pay_links p join public.businesses b on b.id = p.business_id
  where p.token = p_token;
$$;

-- A payment link paid short: the sale keeps the link's amount, so the rest stays owed (People who
-- owe you, Take payment), the same as a part payment at the counter. Over pays the sale's total up.
create or replace function public.answer_link_transfer(p_link uuid, p_received boolean, p_kobo int default null) returns jsonb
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
    values (p.business_id, coalesce(p.customer_name, 'Customer'), left(p.note, 60), greatest(v_kobo, p.amount_kobo),
            coalesce(p.phone, (select l.phone from public.leads l where l.id = p.lead_id)))
    returning id into v_sale;
    update public.pay_links set sale_id = v_sale where id = p.id;
  end if;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (v_sale, p.business_id, v_kobo, 'pay_link');
  perform private.give_receipt(v_sale);
  return jsonb_build_object('kind', 'received', 'id', p.id, 'token', p.token, 'kobo', v_kobo,
                            'short', v_kobo < p.amount_kobo, 'left_kobo', greatest(p.amount_kobo - v_kobo, 0));
end;
$$;

/* ------------------------------------------------------------ grants */

revoke all on function private.part_paid_until(timestamptz), private.book_transfer(public.bookings, int) from public, anon, authenticated;
revoke all on function public.mark_transfer_sent(text, int), public.mark_link_sent(text, int) from public, anon, authenticated;
grant execute on function public.mark_transfer_sent(text, int), public.mark_link_sent(text, int) to service_role;
revoke all on function public.book_part_paid(uuid), public.transfer_refund_done(uuid), public.part_paid_transfers(uuid) from public, anon;
grant execute on function public.book_part_paid(uuid), public.transfer_refund_done(uuid), public.part_paid_transfers(uuid) to authenticated;
