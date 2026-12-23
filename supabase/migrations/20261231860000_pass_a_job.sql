-- Vendor circle, part 2: Pass a job (docs/VENDOR_CIRCLE.md, 23 Dec 2026, Tikka Plus for the one passing).
-- An owner who can't do a booking passes it to someone in their circle for a share they choose (0 to 50%).
-- That person sees the job and the money from their own link (/job/<token>), never the customer's name or
-- number, and says yes or no. Then the customer agrees on their booking pass; only then does the booking
-- move and the two see each other's details. The customer's price never changes. What they already paid
-- stays with the first business, which keeps its share and sends on the rest. Tikka only writes down who
-- owes whom: it never holds, splits or refunds the money.

alter table public.circle_members add column work_link text check (work_link ~ '^https://[^[:space:]<>"]{4,190}$');

create table public.job_passes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  member_id uuid not null references public.circle_members (id) on delete cascade,
  -- As they were on this job.
  name text not null,
  does text not null,
  percent int not null check (percent between 0 and 50),
  token text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  asked_at timestamptz,
  answer text check (answer in ('in', 'out')),
  answered_at timestamptz,
  -- Where the customer sees their work and, for a job at the shop, where they work. A Tikka page says both.
  work_link text check (work_link ~ '^https://[^[:space:]<>"]{4,190}$'),
  area text check (char_length(area) between 2 and 60),
  customer_asked_at timestamptz,
  customer_answer text check (customer_answer in ('yes', 'no')),
  customer_answered_at timestamptz,
  cancelled_at timestamptz,
  -- Moved: the money as it was then, and the booking on the other business's calendar if they have one.
  moved_at timestamptz,
  total_kobo int,
  paid_kobo int,
  new_booking uuid references public.bookings (id) on delete set null,
  settled_at timestamptz,
  expense_id uuid references public.expenses (id) on delete set null,
  sale_id uuid references public.sales (id) on delete set null,
  member_sale_id uuid references public.sales (id) on delete set null,
  member_expense_id uuid references public.expenses (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index job_passes_one on public.job_passes (booking_id) where cancelled_at is null;
create index job_passes_business on public.job_passes (business_id, created_at);
create index job_passes_member on public.job_passes (member_id);
create index job_passes_new_booking on public.job_passes (new_booking) where new_booking is not null;
create index job_passes_expense on public.job_passes (expense_id) where expense_id is not null;
create index job_passes_sale on public.job_passes (sale_id) where sale_id is not null;
create index job_passes_member_sale on public.job_passes (member_sale_id) where member_sale_id is not null;
create index job_passes_member_expense on public.job_passes (member_expense_id) where member_expense_id is not null;

-- Functions only: no policies.
alter table public.job_passes enable row level security;
revoke all on public.job_passes from anon, authenticated;

/* ------------------------------------------------------------ helpers */

-- new, asked, declined, accepted, customer (asked), refused, moved, cancelled, or off (the booking changed or passed).
create function private.pass_state(p public.job_passes, b public.bookings) returns text
language sql stable set search_path = '' as $$
  select case
    when p.moved_at is not null then 'moved'
    when p.cancelled_at is not null then 'cancelled'
    when b.status <> 'booked' or b.starts_at <= now() then 'off'
    when p.answer = 'out' then 'declined'
    when p.customer_answer = 'no' then 'refused'
    when p.answer = 'in' then case when p.customer_asked_at is not null then 'customer' else 'accepted' end
    when p.asked_at is not null then 'asked'
    else 'new' end;
$$;

-- total: what the job costs the customer in all; paid: what the first business has; share: what it keeps.
-- owed above 0 is for the new person, below 0 is for the first business.
create function private.pass_money(p public.job_passes, b public.bookings) returns jsonb
language sql stable set search_path = '' as $$
  with a as (
    select case when p.moved_at is not null then p.total_kobo
                else coalesce(b.price_kobo, 0) + case when b.deposit_counts is false then coalesce(b.deposit_paid_kobo, 0) else 0 end end as total,
           case when p.moved_at is not null then p.paid_kobo else coalesce(b.deposit_paid_kobo, 0) end as paid),
  m as (select total, paid, (round(total::numeric * p.percent / 10000) * 100)::int as share from a)
  select jsonb_build_object('total_kobo', total, 'paid_kobo', paid, 'share_kobo', share, 'owed_kobo', paid - share, 'left_kobo', greatest(0, total - paid)) from m;
$$;

-- A new time or price: whoever said yes said it to the old one, so both are asked again.
create function private.pass_booking_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.job_passes
  set asked_at = null, answer = null, answered_at = null, customer_asked_at = null, customer_answer = null, customer_answered_at = null
  where booking_id = new.id and moved_at is null and cancelled_at is null;
  return null;
end;
$$;
create trigger booking_pass_changed after update of starts_at, price_kobo on public.bookings
  for each row when (old.starts_at is distinct from new.starts_at or old.price_kobo is distinct from new.price_kobo)
  execute function private.pass_booking_changed();

/* ------------------------------------------------------------ the owner passing it */

create function public.my_passes(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'booking_id', b.id, 'member_id', m.id, 'name', p.name, 'does', p.does, 'phone', m.phone, 'percent', p.percent, 'token', p.token,
      'on_tikka', m.member_business is not null, 'state', private.pass_state(p, b), 'asked_at', p.asked_at, 'customer_asked_at', p.customer_asked_at,
      'moved_at', p.moved_at, 'settled_at', p.settled_at, 'first_name', b.first_name, 'customer_phone', b.phone, 'service', b.service_name,
      'starts_at', b.starts_at, 'whole_day', b.event_day, 'view_token', b.view_token) || private.pass_money(p, b) order by b.starts_at)
    from public.job_passes p join public.bookings b on b.id = p.booking_id join public.circle_members m on m.id = p.member_id
    where p.business_id = p_business and p.cancelled_at is null and p.created_at > now() - interval '400 days'), '[]'::jsonb);
end;
$$;

-- Choosing someone (or someone else: the one before is told it isn't going ahead).
create function public.start_pass(p_business uuid, p_booking uuid, p_member uuid, p_percent int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  m public.circle_members%rowtype;
  v_id uuid;
begin
  perform private.owner_or_raise(p_business);
  if not private.has_plus(p_business) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if b.id is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if b.status <> 'booked' or b.starts_at <= now() or exists (select 1 from public.sales where booking_id = b.id) then
    return jsonb_build_object('kind', 'not_booked');
  end if;
  if b.phone is null then
    return jsonb_build_object('kind', 'no_phone');
  end if;
  if coalesce(b.price_kobo, 0) <= 0 then
    return jsonb_build_object('kind', 'no_price');
  end if;
  -- Paid for with something only this business can give.
  if b.claim_id is not null then
    return jsonb_build_object('kind', 'tikka');
  end if;
  if public.booking_package(b.view_token) is not null then
    return jsonb_build_object('kind', 'package');
  end if;
  if b.quote_id is not null and exists (select 1 from public.quote_team where quote_id = b.quote_id and removed_at is null) then
    return jsonb_build_object('kind', 'has_team');
  end if;
  if p_percent is null or p_percent not between 0 and 50 then
    return jsonb_build_object('kind', 'bad_percent');
  end if;
  select * into m from public.circle_members where id = p_member and business_id = p_business and removed_at is null;
  if m.id is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if m.phone = b.phone then
    return jsonb_build_object('kind', 'same_person');
  end if;
  update public.job_passes set cancelled_at = now() where booking_id = b.id and cancelled_at is null and moved_at is null;
  insert into public.job_passes (business_id, booking_id, member_id, name, does, percent, work_link)
  values (p_business, b.id, m.id, m.name, m.does, p_percent, m.work_link) returning id into v_id;
  return jsonb_build_object('kind', 'started', 'id', v_id);
end;
$$;

create function public.mark_pass_sent(p_business uuid, p_pass uuid, p_what text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.job_passes
  set asked_at = case when p_what = 'ask' then now() else asked_at end,
      customer_asked_at = case when p_what = 'customer' and answer = 'in' then now() else customer_asked_at end
  where id = p_pass and business_id = p_business and cancelled_at is null and moved_at is null and p_what in ('ask', 'customer');
  return found;
end;
$$;

-- "I'll do it myself": the booking stays as it is.
create function public.cancel_pass(p_business uuid, p_pass uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_booking uuid;
begin
  perform private.owner_or_raise(p_business);
  select booking_id into v_booking from public.job_passes where id = p_pass and business_id = p_business;
  perform 1 from public.bookings where id = v_booking for update;
  update public.job_passes set cancelled_at = now() where id = p_pass and business_id = p_business and cancelled_at is null and moved_at is null;
  return found;
end;
$$;

-- "I've sent Ada ₦20,000" (spent, Helper) or "Ada has sent me ₦5,000" (money in). Undo takes it back.
create function public.settle_pass(p_business uuid, p_pass uuid, p_done boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.job_passes%rowtype;
  b public.bookings%rowtype;
  v_owed int;
  v_expense uuid;
  v_sale uuid;
begin
  perform private.owner_or_raise(p_business);
  select * into p from public.job_passes where id = p_pass and business_id = p_business for update;
  if p.id is null or p.moved_at is null then
    return 'not_found';
  end if;
  if not coalesce(p_done, false) then
    delete from public.expenses where id = p.expense_id and business_id = p_business;
    delete from public.sales where id = p.sale_id and business_id = p_business;
    update public.job_passes set settled_at = null, expense_id = null, sale_id = null where id = p.id;
    return 'open';
  end if;
  if p.settled_at is not null then
    return 'settled';
  end if;
  select * into b from public.bookings where id = p.booking_id;
  v_owed := (private.pass_money(p, b) ->> 'owed_kobo')::int;
  if v_owed > 0 then
    insert into public.expenses (business_id, kind, kobo, created_by) values (p_business, 'Helper', v_owed, auth.uid()) returning id into v_expense;
  elsif v_owed < 0 then
    insert into public.sales (business_id, name, item, total_kobo, created_by) values (p_business, left(p.name, 40), 'Your share of a passed job', -v_owed, auth.uid()) returning id into v_sale;
    insert into public.sale_payments (sale_id, business_id, kobo, method) values (v_sale, p_business, -v_owed, 'transfer');
  end if;
  update public.job_passes set settled_at = now(), expense_id = v_expense, sale_id = v_sale where id = p.id;
  return 'settled';
end;
$$;

/* ------------------------------------------------------------ the new person's link (server only) */

create function public.pass_job(p_token text, p_viewer uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.job_passes%rowtype;
  b public.bookings%rowtype;
  m public.circle_members%rowtype;
  st text;
  v_mine boolean;
  v_detail text;
begin
  select * into p from public.job_passes where token = p_token;
  if p.id is null then
    return null;
  end if;
  select * into b from public.bookings where id = p.booking_id;
  select * into m from public.circle_members where id = p.member_id;
  st := private.pass_state(p, b);
  v_mine := p_viewer is not null and m.member_business = p_viewer;
  -- What they typed for the first business isn't shown before they agree.
  v_detail := case when b.answers is null or st = 'moved' then b.detail
                   when right(b.detail, char_length(b.answers)) = b.answers then nullif(rtrim(left(b.detail, char_length(b.detail) - char_length(b.answers)), ' ·'), '') end;
  return jsonb_build_object(
    'id', p.id, 'slug', (select slug from public.businesses where id = p.business_id), 'name', p.name, 'percent', p.percent, 'state', st,
    'answer', p.answer, 'service', b.service_name, 'detail', v_detail, 'minutes', b.minutes, 'starts_at', b.starts_at, 'whole_day', b.event_day,
    'home', b.home_area is not null,
    'place', case when st = 'moved' then b.home_area else trim(regexp_replace(b.home_area, '^.*,', '')) end,
    'work_link', p.work_link, 'area', p.area, 'settled_at', p.settled_at,
    'connected', m.member_business is not null, 'mine', v_mine,
    'can_connect', p_viewer is not null and p_viewer <> p.business_id and m.member_business is null and st in ('new', 'asked', 'accepted', 'customer'),
    'in_money', p.member_sale_id is not null or p.member_expense_id is not null,
    'on_calendar', p.new_booking is not null,
    'ref', (select referral_code from public.businesses where id = p.business_id),
    'customer', case when st = 'moved' then jsonb_build_object('name', b.first_name, 'phone', b.phone) end,
    'clashes', case when v_mine and st <> 'moved' then (
      select count(*) from public.bookings x where x.business_id = p_viewer and x.status = 'booked' and x.starts_at < coalesce(b.busy_to, b.ends_at) and x.ends_at > coalesce(b.busy_from, b.starts_at))
      + (select count(*) from public.booking_blocks k where k.business_id = p_viewer and k.starts_at < coalesce(b.busy_to, b.ends_at) and k.ends_at > coalesce(b.busy_from, b.starts_at)) end)
    || private.pass_money(p, b);
end;
$$;

-- A yes needs somewhere the customer can see their work, unless their Tikka page shows it.
create function public.answer_pass(p_token text, p_in boolean, p_link text, p_area text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.job_passes%rowtype;
  b public.bookings%rowtype;
  v_biz uuid;
  v_link text := nullif(trim(coalesce(p_link, '')), '');
  v_area text := nullif(left(trim(coalesce(p_area, '')), 60), '');
  st text;
begin
  select * into p from public.job_passes where token = p_token;
  if p.id is null or p_in is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  select * into b from public.bookings where id = p.booking_id for update;
  select * into p from public.job_passes where id = p.id for update;
  st := private.pass_state(p, b);
  if st in ('moved', 'cancelled', 'off', 'refused') then
    return jsonb_build_object('kind', st);
  end if;
  if not p_in then
    if p.answer = 'out' then
      return jsonb_build_object('kind', 'same');
    end if;
    update public.job_passes set answer = 'out', answered_at = now(), asked_at = coalesce(asked_at, now()), customer_asked_at = null where id = p.id;
    return jsonb_build_object('kind', 'answered', 'id', p.id);
  end if;
  if p.answer = 'in' then
    return jsonb_build_object('kind', 'same');
  end if;
  select member_business into v_biz from public.circle_members where id = p.member_id;
  if v_biz is null then
    if v_link is null or v_link !~ '^https://[^[:space:]<>"]{4,190}$' then
      return jsonb_build_object('kind', 'bad_link');
    end if;
    if b.home_area is null and coalesce(char_length(v_area), 0) < 2 then
      return jsonb_build_object('kind', 'bad_area');
    end if;
    update public.circle_members set work_link = v_link where id = p.member_id;
  end if;
  update public.job_passes set answer = 'in', answered_at = now(), asked_at = coalesce(asked_at, now()),
    work_link = case when v_biz is null then v_link end, area = case when v_biz is null then v_area end where id = p.id;
  return jsonb_build_object('kind', 'answered', 'id', p.id);
end;
$$;

/* ------------------------------------------------------------ the customer, on their booking pass (server only) */

create function public.pass_offer(p_booking_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.job_passes%rowtype;
  b public.bookings%rowtype;
  m public.circle_members%rowtype;
  st text;
begin
  select * into b from public.bookings where view_token = p_booking_token;
  if b.id is null then
    return null;
  end if;
  select * into p from public.job_passes where booking_id = b.id and cancelled_at is null;
  if p.id is null then
    return null;
  end if;
  st := private.pass_state(p, b);
  if st not in ('accepted', 'customer', 'refused', 'moved') then
    return null;
  end if;
  select * into m from public.circle_members where id = p.member_id;
  return jsonb_build_object(
    'state', case when st in ('accepted', 'customer') then 'ask' else st end, 'name', p.name, 'home', b.home_area is not null,
    'work_link', p.work_link, 'area', p.area,
    'slug', (select slug from public.businesses where id = m.member_business and not suspended),
    'phone', case when st = 'moved' then m.phone end,
    'new_token', case when st = 'moved' then (select view_token from public.bookings where id = p.new_booking) end)
    || private.pass_money(p, b) - 'share_kobo'::text - 'owed_kobo'::text;
end;
$$;

-- Yes moves the booking; no leaves it with the first business.
create function public.answer_pass_offer(p_booking_token text, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.job_passes%rowtype;
  b public.bookings%rowtype;
  m public.circle_members%rowtype;
  mon jsonb;
  st text;
  v_left int;
  v_note text;
  v_code text;
  v_new uuid;
begin
  select * into b from public.bookings where view_token = p_booking_token for update;
  if b.id is null or p_yes is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  select * into p from public.job_passes where booking_id = b.id and cancelled_at is null for update;
  if p.id is null then
    return jsonb_build_object('kind', 'off');
  end if;
  st := private.pass_state(p, b);
  if st = 'moved' then
    return jsonb_build_object('kind', 'moved');
  end if;
  if st not in ('accepted', 'customer') or exists (select 1 from public.sales where booking_id = b.id) then
    return jsonb_build_object('kind', 'off');
  end if;
  if not p_yes then
    update public.job_passes set customer_answer = 'no', customer_answered_at = now() where id = p.id;
    return jsonb_build_object('kind', 'refused', 'id', p.id);
  end if;
  mon := private.pass_money(p, b);
  v_left := (mon ->> 'left_kobo')::int;
  select * into m from public.circle_members where id = p.member_id;
  if m.member_business is not null then
    select 'From ' || left(z.name, 60) || case when (mon ->> 'paid_kobo')::int > 0
             then ', ₦' || to_char((mon ->> 'paid_kobo')::int / 100, 'FM999,999,990') || ' already paid to them' else '' end
    into v_note from public.businesses z where z.id = b.business_id;
    loop
      v_code := private.booking_code();
      exit when not exists (select 1 from public.bookings where code = v_code);
    end loop;
    insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, lead_id, source, future_offers,
                                 code, view_token, price_kobo, price_kind, paid_in_full, detail, home_area, answers, event_day, busy_from, busy_to)
    values (m.member_business, b.service_name, b.minutes, b.starts_at, b.ends_at, b.first_name, b.phone,
            private.booking_lead(m.member_business, b.phone, b.first_name), 'owner', false, v_code, encode(extensions.gen_random_bytes(12), 'hex'),
            v_left, 'fixed', v_left = 0, concat_ws(' · ', nullif(left(b.detail, 197 - char_length(v_note)), ''), v_note), b.home_area, b.answers,
            b.event_day, coalesce(b.busy_from, b.starts_at), coalesce(b.busy_to, b.ends_at))
    returning id into v_new;
  end if;
  update public.job_passes set customer_answer = 'yes', customer_answered_at = now(), moved_at = now(),
    total_kobo = (mon ->> 'total_kobo')::int, paid_kobo = (mon ->> 'paid_kobo')::int, new_booking = v_new where id = p.id;
  -- It leaves the first business's calendar. What was paid stays in its Money.
  update public.pay_links set status = 'cancelled', cancelled_at = now() where business_id = b.business_id and booking_id = b.id and status = 'open';
  update public.bookings set status = 'cancelled', cancelled_at = now() where id = b.id;
  update public.quotes set cancelled_at = coalesce(cancelled_at, now()) where id = b.quote_id;
  return jsonb_build_object('kind', 'moved', 'id', p.id, 'new_booking', v_new);
end;
$$;

-- The push to the owner passing it: an answer from either of them. First names only, never a number.
create function public.pass_alert(p_pass uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business_name', z.name, 'name', p.name, 'customer', b.first_name, 'service', b.service_name, 'starts_at', b.starts_at,
    'booking_id', b.id, 'state', private.pass_state(p, b),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
      where s.business_id = p.business_id), '[]'::jsonb))
  from public.job_passes p join public.bookings b on b.id = p.booking_id join public.businesses z on z.id = p.business_id
  where p.id = p_pass;
$$;

/* ------------------------------------------------------------ the new person's own business */

create function public.pass_to_money(p_business uuid, p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.job_passes%rowtype;
  b public.bookings%rowtype;
  v_lead text;
  v_owed int;
  v_id uuid;
begin
  perform private.owner_or_raise(p_business);
  select x.* into p from public.job_passes x join public.circle_members m on m.id = x.member_id
  where x.token = p_token and m.member_business = p_business for update of x;
  if p.id is null or p.settled_at is null then
    return 'not_found';
  end if;
  if p.member_sale_id is not null or p.member_expense_id is not null then
    return 'done';
  end if;
  select * into b from public.bookings where id = p.booking_id;
  select left(name, 40) into v_lead from public.businesses where id = p.business_id;
  v_owed := (private.pass_money(p, b) ->> 'owed_kobo')::int;
  if v_owed > 0 then
    insert into public.sales (business_id, at, name, item, total_kobo, created_by) values (p_business, p.settled_at, v_lead, b.service_name, v_owed, auth.uid()) returning id into v_id;
    insert into public.sale_payments (sale_id, business_id, at, kobo, method) values (v_id, p_business, p.settled_at, v_owed, 'transfer');
    update public.job_passes set member_sale_id = v_id where id = p.id;
  elsif v_owed < 0 then
    insert into public.expenses (business_id, at, kind, kobo, created_by) values (p_business, p.settled_at, 'Other', -v_owed, auth.uid()) returning id into v_id;
    update public.job_passes set member_expense_id = v_id where id = p.id;
  end if;
  return 'done';
end;
$$;

-- "Connect my business" works from either kind of link.
create or replace function public.connect_team_job(p_business uuid, p_token text, p_on boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  m public.circle_members%rowtype;
  v_quote uuid;
begin
  perform private.owner_or_raise(p_business);
  select x.* into m from public.circle_members x
  where x.id = coalesce((select t.member_id from public.quote_team t where t.token = p_token), (select t.member_id from public.job_passes t where t.token = p_token))
  for update;
  if m.id is null or m.business_id = p_business then
    return 'not_found';
  end if;
  if m.member_business is not null and m.member_business <> p_business then
    return 'not_found';
  end if;
  if coalesce(p_on, false) then
    if exists (select 1 from public.quote_team where token = p_token and removed_at is not null)
       or exists (select 1 from public.job_passes where token = p_token and cancelled_at is not null) then
      return 'not_found';
    end if;
    update public.circle_members set member_business = p_business where id = m.id;
  else
    delete from public.booking_blocks where id in (select block_id from public.quote_team where member_id = m.id);
    update public.circle_members set member_business = null where id = m.id;
  end if;
  for v_quote in select distinct t.quote_id from public.quote_team t where t.member_id = m.id loop
    perform private.sync_team_blocks(v_quote);
  end loop;
  return 'done';
end;
$$;

/* ------------------------------------------------------------ Money: a share or a passed job's money isn't a customer */

create or replace function private.ledger_json(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  since timestamptz := now() - interval '400 days';
begin
  return jsonb_build_object(
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'at', s.at, 'name', s.name, 'item', s.item, 'total_kobo', s.total_kobo, 'booking_id', s.booking_id,
          'phone', s.phone, 'receipt_token', s.receipt_token, 'added_label', s.added_label, 'added_kobo', s.added_kobo,
          -- Packages: the sale that bought one, or a visit used from one (nothing to collect).
          'package_id', (select c.id from public.customer_packages c where c.sale_id = s.id limit 1),
          'package_use', (select u.package_id from public.package_uses u where u.sale_id = s.id),
          -- Pay for a job on someone else's team: money in, not a customer.
          'team_job', exists (select 1 from public.quote_team t where t.member_sale_id = s.id)
                      or exists (select 1 from public.job_passes t where s.id in (t.sale_id, t.member_sale_id)),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                                from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb))
        order by s.at)
      from public.sales s
      where s.business_id = p_business and s.at >= since
        and not exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id))), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'kind', e.kind, 'kobo', e.kobo,
          'pay_to', coalesce((select p.name from public.team_payouts t join public.booking_people p on p.id = t.person_id where t.expense_id = e.id limit 1), (select t.name from public.quote_team t where t.expense_id = e.id limit 1),
            (select t.name from public.job_passes t where t.expense_id = e.id limit 1),
            (select left(z.name, 30) from public.job_passes t join public.businesses z on z.id = t.business_id where t.member_expense_id = e.id limit 1))) order by e.at)
      from public.expenses e where e.business_id = p_business and e.at >= since), '[]'::jsonb),
    'regular', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at is null), '[]'::jsonb),
    -- Stopped ones still count on the days before they were stopped. Their own key, so code from before
    -- this never counts them after.
    'stopped', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at, 'until', r.ended_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at >= since), '[]'::jsonb),
    'pay_links', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'paid_at', l.paid_at, 'kobo', l.paid_kobo, 'note', l.note, 'claim_id', l.claim_id,
          'name', coalesce(l.customer_name, d.first_name), 'phone', coalesce(l.phone, d.phone)) order by l.paid_at)
      from public.pay_links l left join public.leads d on d.id = l.lead_id
      where l.business_id = p_business and l.status = 'paid' and l.sale_id is null and l.paid_at >= since and l.paystack_mode = 'live'
        and not private.link_on_booking(l.id)), '[]'::jsonb));
end;
$$;

revoke all on function private.pass_state(public.job_passes, public.bookings), private.pass_money(public.job_passes, public.bookings),
  private.pass_booking_changed() from public, anon, authenticated;
revoke all on function public.my_passes(uuid), public.start_pass(uuid, uuid, uuid, int), public.mark_pass_sent(uuid, uuid, text), public.cancel_pass(uuid, uuid), public.settle_pass(uuid, uuid, boolean), public.pass_to_money(uuid, text) from public, anon;
grant execute on function public.my_passes(uuid), public.start_pass(uuid, uuid, uuid, int), public.mark_pass_sent(uuid, uuid, text), public.cancel_pass(uuid, uuid), public.settle_pass(uuid, uuid, boolean), public.pass_to_money(uuid, text) to authenticated;
revoke all on function public.pass_job(text, uuid), public.answer_pass(text, boolean, text, text), public.pass_offer(text), public.answer_pass_offer(text, boolean), public.pass_alert(uuid) from public, anon, authenticated;
grant execute on function public.pass_job(text, uuid), public.answer_pass(text, boolean, text, text), public.pass_offer(text), public.answer_pass_offer(text, boolean), public.pass_alert(uuid) to service_role;
