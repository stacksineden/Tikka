-- Prepaid packages, part 1 (Tikka Plus phase 3, docs/PACKAGES.md, approved 23 Dec 2026): a customer
-- pays once for several visits ("5 gel nails for ₦65,000, use within 6 months").
--
-- * service_packages: what the owner sells. Kept by the service's name, not its id, because
--   save_services() deletes and re-adds every service on each page save.
-- * customer_packages: one sold to a customer (a WhatsApp number). The price, visits and months are
--   copied, so changing a package never changes one already sold. It starts the day it's paid.
-- * package_uses: one row per visit used. A used visit gives its booking a bill with nothing to
--   collect (or only the extras), so Today, Calendar and Money need nothing new; removing that bill
--   (Undo, or cancelling the booking) gives the visit back.
--
-- It's sold through an ordinary payment link (transfer or card, Check payments, receipts) or recorded
-- by hand. The money is that one sale, counted once, on the day it's paid. Tikka never holds it.
-- Making and selling needs Tikka Plus; what's sold keeps working without it.

insert into public.reserved_slugs (slug) values ('pk') on conflict do nothing;

create table public.service_packages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  service_name text not null check (char_length(service_name) between 1 and 60),
  option_label text check (char_length(option_label) between 1 and 60),
  visits int not null check (visits between 2 and 10),
  price_kobo int not null check (price_kobo between 10000 and 1000000000),
  months int not null check (months in (1, 3, 6, 12)),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index service_packages_business on public.service_packages (business_id) where removed_at is null;

create table public.customer_packages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  offer_id uuid references public.service_packages (id) on delete set null,
  token text not null unique check (token ~ '^[a-z0-9]{12}$'),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  name text not null check (char_length(name) between 1 and 30),
  service_name text not null,
  option_label text,
  visits int not null check (visits between 2 and 10),
  price_kobo int not null,
  -- One visit's usual price when it was sold: what each used visit covers.
  each_kobo int not null check (each_kobo >= 0),
  months int not null,
  pay_link_id uuid unique references public.pay_links (id) on delete set null,
  sale_id uuid references public.sales (id) on delete set null,
  -- Paid: it starts then, and works to the end of last_day (WAT).
  started_at timestamptz,
  last_day date,
  extended_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create index customer_packages_business on public.customer_packages (business_id, created_at desc);
create index customer_packages_phone on public.customer_packages (phone);
create index customer_packages_sale on public.customer_packages (sale_id) where sale_id is not null;

create table public.package_uses (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.customer_packages (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  booking_id uuid unique references public.bookings (id) on delete cascade,
  -- The visit's bill (nothing to collect, or the extras). Removing the bill gives the visit back.
  sale_id uuid unique references public.sales (id) on delete cascade,
  -- They didn't come and the owner counted it.
  missed boolean not null default false,
  used_on date not null,
  created_at timestamptz not null default now()
);
create index package_uses_package on public.package_uses (package_id);

alter table public.service_packages enable row level security;
alter table public.customer_packages enable row level security;
alter table public.package_uses enable row level security;
revoke all on public.service_packages, public.customer_packages, public.package_uses from anon, authenticated;

-- ------------------------------------------------------------ helpers

create function private.has_plus(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses where id = p_business and plus_until > now());
$$;

-- One visit's price today, by the service's name (and its option). Null when it can't be a package:
-- gone, no price, priced by quote, per hour, per item or per person, or booked as a whole day.
create function private.package_each(p_business uuid, p_service text, p_option text) returns int
language sql stable security definer set search_path = '' as $$
  select case
      when jsonb_array_length(coalesce(s.options, '[]'::jsonb)) > 0 then
        (select (o ->> 'price_kobo')::int from jsonb_array_elements(s.options) o where lower(o ->> 'label') = lower(p_option) limit 1)
      when p_option is null then s.price_kobo
    end
  from public.business_services s
  where s.business_id = p_business and lower(s.name) = lower(p_service)
    and s.price_kind = 'fixed' and not s.quote and not s.event_day and not s.per_person and s.unit is null
  order by s.position limit 1;
$$;

create function private.package_title(p_visits int, p_service text, p_option text) returns text
language sql immutable set search_path = '' as $$
  select left(p_visits || ' visits: ' || p_service || coalesce(' (' || p_option || ')', ''), 60);
$$;

create function private.start_package(p_id uuid, p_at timestamptz, p_sale uuid) returns void
language sql security definer set search_path = '' as $$
  update public.customer_packages
  set started_at = coalesce(started_at, p_at),
      last_day = coalesce(last_day, ((p_at at time zone 'Africa/Lagos')::date + make_interval(months => months))::date),
      sale_id = coalesce(sale_id, p_sale), cancelled_at = null
  where id = p_id;
$$;

-- Its payment link is paid (Paystack, or the owner's Got it): the package starts.
create function private.package_from_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.start_package(c.id, coalesce(new.paid_at, now()), new.sale_id)
  from public.customer_packages c where c.pay_link_id = new.id;
  return null;
end;
$$;
create trigger pay_link_starts_package after update of status, sale_id on public.pay_links
  for each row when (new.status = 'paid') execute function private.package_from_link();

revoke all on function private.has_plus(uuid), private.package_each(uuid, text, text), private.package_title(int, text, text),
  private.start_package(uuid, timestamptz, uuid), private.package_from_link() from public, anon, authenticated;

-- ------------------------------------------------------------ the owner's packages

-- Add (p_id null) or change one. {kind: saved, id} | needs_plus | no_service | bad_visits | bad_months |
-- too_small | not_cheaper (total_kobo) | too_big (max_kobo) | too_many | not_found.
create function public.save_package(p_business uuid, p_id uuid, p_service text, p_option text, p_visits int, p_price_kobo int, p_months int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_option text := nullif(btrim(coalesce(p_option, '')), '');
  v_service text := btrim(coalesce(p_service, ''));
  v_each int;
  v_max int;
  v_id uuid;
begin
  perform private.owner_or_raise(p_business);
  if not private.has_plus(p_business) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  v_each := private.package_each(p_business, v_service, v_option);
  if v_each is null or v_each <= 0 then
    return jsonb_build_object('kind', 'no_service');
  end if;
  if p_visits is null or p_visits not between 2 and 10 then
    return jsonb_build_object('kind', 'bad_visits');
  end if;
  if p_months is null or p_months not in (1, 3, 6, 12) then
    return jsonb_build_object('kind', 'bad_months');
  end if;
  if p_price_kobo is null or p_price_kobo < 10000 then
    return jsonb_build_object('kind', 'too_small');
  end if;
  if p_price_kobo > v_each::bigint * p_visits then
    return jsonb_build_object('kind', 'not_cheaper', 'total_kobo', v_each::bigint * p_visits);
  end if;
  select max_kobo into v_max from public.business_payments where business_id = p_business and enabled;
  if p_price_kobo > v_max then
    return jsonb_build_object('kind', 'too_big', 'max_kobo', v_max);
  end if;
  if p_id is null then
    perform 1 from public.businesses where id = p_business for update;
    if (select count(*) from public.service_packages where business_id = p_business and removed_at is null) >= 20 then
      return jsonb_build_object('kind', 'too_many');
    end if;
    insert into public.service_packages (business_id, service_name, option_label, visits, price_kobo, months)
    values (p_business, v_service, v_option, p_visits, p_price_kobo, p_months) returning id into v_id;
  else
    update public.service_packages
    set service_name = v_service, option_label = v_option, visits = p_visits, price_kobo = p_price_kobo, months = p_months
    where id = p_id and business_id = p_business and removed_at is null returning id into v_id;
    if v_id is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
  end if;
  return jsonb_build_object('kind', 'saved', 'id', v_id);
end;
$$;

-- Stop selling it. The ones sold keep working.
create function public.remove_package(p_business uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.service_packages set removed_at = now() where id = p_id and business_id = p_business and removed_at is null;
  return found;
end;
$$;

-- Everything the owner's screens need: what they sell, and what's sold with each visit used.
create function public.my_packages(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return jsonb_build_object(
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'service', o.service_name, 'option', o.option_label, 'visits', o.visits,
          'price_kobo', o.price_kobo, 'months', o.months, 'each_kobo', private.package_each(o.business_id, o.service_name, o.option_label)) order by o.created_at)
      from public.service_packages o where o.business_id = p_business and o.removed_at is null), '[]'::jsonb),
    'sold', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'token', c.token, 'phone', c.phone, 'name', c.name, 'service', c.service_name,
          'option', c.option_label, 'visits', c.visits, 'price_kobo', c.price_kobo, 'each_kobo', c.each_kobo, 'months', c.months,
          'created_at', c.created_at, 'started_at', c.started_at, 'last_day', c.last_day, 'by_hand', c.pay_link_id is null,
          'cancelled', c.started_at is null and (c.cancelled_at is not null or coalesce(l.status, 'cancelled') = 'cancelled'),
          'says_paid', c.started_at is null and l.status = 'open' and l.transfer_sent_at is not null and l.transfer_answer is distinct from 'not_received',
          'uses', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'day', u.used_on, 'missed', u.missed, 'booking_id', u.booking_id) order by u.used_on, u.created_at)
                            from public.package_uses u where u.package_id = c.id), '[]'::jsonb)) order by c.created_at desc)
      from public.customer_packages c left join public.pay_links l on l.id = c.pay_link_id
      where c.business_id = p_business and c.created_at > now() - interval '3 years'), '[]'::jsonb));
end;
$$;

-- ------------------------------------------------------------ selling one

-- p_how 'link' makes the payment link; 'cash', 'transfer' or 'card' records it as paid now. The same
-- package waiting for the same number is given back, never sold twice; recording it by hand closes its
-- link. {kind: sold, id, token, paid} | needs_plus | needs_id | too_big | not_found | no_service | bad_name | bad_phone
-- | and whatever create_pay_link() answers.
create function public.sell_package(p_offer uuid, p_name text, p_phone text, p_how text, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.service_packages%rowtype;
  c public.customer_packages%rowtype;
  l public.pay_links%rowtype;
  v_name text := left(btrim(coalesce(p_name, '')), 30);
  v_each int;
  v_max int;
  v_sale uuid;
  v_token text;
  r jsonb;
begin
  -- One sale of it at a time, so two taps can't sell it twice.
  select * into o from public.service_packages where id = p_offer and removed_at is null for update;
  if o.id is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(o.business_id);
  if p_how is null or p_how not in ('link', 'cash', 'transfer', 'card') then
    raise exception 'Paid by link, cash, transfer or card' using errcode = 'check_violation';
  end if;
  if not private.has_plus(o.business_id) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  if not private.kyc_ok(o.business_id) then
    return jsonb_build_object('kind', 'needs_id');
  end if;
  if char_length(v_name) < 2 then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  v_each := private.package_each(o.business_id, o.service_name, o.option_label);
  if v_each is null then
    return jsonb_build_object('kind', 'no_service');
  end if;
  select max_kobo into v_max from public.business_payments where business_id = o.business_id;
  if o.price_kobo > v_max then
    return jsonb_build_object('kind', 'too_big', 'max_kobo', v_max);
  end if;

  select x.* into c from public.customer_packages x join public.pay_links k on k.id = x.pay_link_id
  where x.offer_id = o.id and x.phone = p_phone and x.started_at is null and x.cancelled_at is null and k.status = 'open'
  order by x.created_at desc limit 1 for update of x;
  if c.id is not null then
    if p_how = 'link' and c.price_kobo = o.price_kobo and c.visits = o.visits and c.months = o.months
       and c.service_name = o.service_name and c.option_label is not distinct from o.option_label then
      return jsonb_build_object('kind', 'sold', 'id', c.id, 'token', c.token, 'paid', false, 'existing', true);
    end if;
    -- They may have paid it a moment ago: look again with the link held.
    select * into l from public.pay_links where id = c.pay_link_id for update;
    if l.status = 'paid' then
      return jsonb_build_object('kind', 'sold', 'id', c.id, 'token', c.token, 'paid', true, 'existing', true);
    end if;
    if l.transfer_sent_at is not null and l.transfer_answer is distinct from 'not_received' then
      -- They say they sent it: answered on Check payments, so it's never counted twice.
      return jsonb_build_object('kind', 'check_payment');
    end if;
    update public.pay_links set status = 'cancelled', cancelled_at = now() where id = l.id;
    update public.customer_packages set cancelled_at = now() where id = c.id;
  end if;

  loop
    v_token := (select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(private.crypto_random() * 31)::int, 1), '') from generate_series(1, 12));
    exit when not exists (select 1 from public.customer_packages where token = v_token);
  end loop;
  if p_how = 'link' then
    r := public.create_pay_link(o.business_id, o.price_kobo, private.package_title(o.visits, o.service_name, o.option_label), v_name, null::uuid, p_mode, null::uuid, p_phone);
    if r ->> 'kind' is distinct from 'created' then
      return r;
    end if;
    select * into l from public.pay_links where token = r ->> 'token';
  end if;
  insert into public.customer_packages (business_id, offer_id, token, phone, name, service_name, option_label, visits, price_kobo, each_kobo, months, pay_link_id)
  values (o.business_id, o.id, v_token, p_phone, v_name, o.service_name, o.option_label, o.visits, o.price_kobo, v_each, o.months,
          case when p_how = 'link' then l.id end)
  returning * into c;
  if p_how <> 'link' then
    v_sale := public.record_sale(o.business_id, v_name, private.package_title(o.visits, o.service_name, o.option_label), o.price_kobo, o.price_kobo, p_how, null::uuid, p_phone);
    perform private.start_package(c.id, now(), v_sale);
  end if;
  return jsonb_build_object('kind', 'sold', 'id', c.id, 'token', c.token, 'paid', p_how <> 'link');
end;
$$;

-- Take back one that isn't paid (its link stops), or one recorded by hand by mistake with no visit used
-- (its sale goes too). {kind: cancelled | paid_online | used | not_found | check_payment}
create function public.cancel_sold_package(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.customer_packages%rowtype;
  l public.pay_links%rowtype;
begin
  select * into c from public.customer_packages where id = p_id for update;
  if c.id is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(c.business_id);
  if c.started_at is not null then
    if c.pay_link_id is not null then
      return jsonb_build_object('kind', 'paid_online');
    end if;
    if exists (select 1 from public.package_uses where package_id = c.id) then
      return jsonb_build_object('kind', 'used');
    end if;
    delete from public.customer_packages where id = c.id;
    delete from public.sales where id = c.sale_id;
    return jsonb_build_object('kind', 'cancelled');
  end if;
  select * into l from public.pay_links where id = c.pay_link_id for update;
  if l.status = 'paid' then
    return jsonb_build_object('kind', 'paid_online');
  end if;
  if l.status = 'open' and l.transfer_sent_at is not null and l.transfer_answer is distinct from 'not_received' then
    return jsonb_build_object('kind', 'check_payment');
  end if;
  update public.pay_links set status = 'cancelled', cancelled_at = now() where id = l.id and status = 'open';
  update public.customer_packages set cancelled_at = now() where id = c.id;
  return jsonb_build_object('kind', 'cancelled');
end;
$$;

-- "Give more time": the owner picks a new last day, later than the old one, today to a year ahead.
create function public.extend_package(p_id uuid, p_day date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c public.customer_packages%rowtype;
  v_today date := (now() at time zone 'Africa/Lagos')::date;
begin
  select * into c from public.customer_packages where id = p_id for update;
  if c.id is null then
    return 'not_found';
  end if;
  perform private.owner_or_raise(c.business_id);
  if c.started_at is null then
    return 'not_paid';
  end if;
  if (select count(*) from public.package_uses where package_id = c.id) >= c.visits then
    return 'used_up';
  end if;
  if p_day is null or p_day <= c.last_day or p_day < v_today or p_day > v_today + 366 then
    return 'bad_day';
  end if;
  update public.customer_packages set last_day = p_day, extended_at = now() where id = c.id;
  return 'saved';
end;
$$;

-- ------------------------------------------------------------ using a visit

-- One visit from a package. With a booking: theirs, for that service, not settled yet; it's marked
-- Arrived and its bill is only what the visit doesn't cover (added on the day). A visit covers that
-- service's price, whichever is higher of when it was sold and today, so a price rise never reaches
-- someone who already paid. Without a booking: their open booking today if there is one, else a visit
-- on its own, once a day. p_missed counts a no-show.
-- {kind: used, left, due_kobo, sale_id} | not_found | not_paid | used_up | ended | other_person | other_service
-- | settled | already | too_early | not_missed | used_today
create function public.use_package_visit(p_id uuid, p_booking uuid default null, p_missed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.customer_packages%rowtype;
  b public.bookings%rowtype;
  v_booking uuid := p_booking;
  v_today date := (now() at time zone 'Africa/Lagos')::date;
  v_day date := v_today;
  v_used int;
  v_due int := 0;
  v_sale uuid;
  v_item text;
begin
  select * into c from public.customer_packages where id = p_id for update;
  if c.id is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(c.business_id);
  if c.started_at is null then
    return jsonb_build_object('kind', 'not_paid');
  end if;
  if v_booking is null then
    if p_missed then
      return jsonb_build_object('kind', 'not_missed');
    end if;
    if exists (select 1 from public.package_uses where package_id = c.id and used_on = v_today) then
      return jsonb_build_object('kind', 'used_today');
    end if;
    select k.id into v_booking from public.bookings k
    where k.business_id = c.business_id and k.phone = c.phone and lower(k.service_name) = lower(c.service_name)
      and k.status in ('booked', 'arrived') and (k.starts_at at time zone 'Africa/Lagos')::date = v_today
      and k.starts_at <= now() + interval '1 hour'
      and not exists (select 1 from public.sales s where s.booking_id = k.id)
    order by k.starts_at limit 1;
  end if;
  if v_booking is not null then
    select * into b from public.bookings where id = v_booking and business_id = c.business_id for update;
    if b.id is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
    if b.phone is distinct from c.phone then
      return jsonb_build_object('kind', 'other_person');
    end if;
    if lower(b.service_name) <> lower(c.service_name) then
      return jsonb_build_object('kind', 'other_service');
    end if;
    if p_missed and b.status <> 'no_show' then
      return jsonb_build_object('kind', 'not_missed');
    end if;
    if not p_missed and b.status not in ('booked', 'arrived') then
      return jsonb_build_object('kind', 'not_found');
    end if;
    if not p_missed and b.starts_at > now() + interval '1 hour' then
      return jsonb_build_object('kind', 'too_early');
    end if;
    if exists (select 1 from public.sales where booking_id = b.id) then
      return jsonb_build_object('kind', 'settled');
    end if;
    -- Counted as missed, and they came after all: that one goes, this one takes its place.
    if not p_missed then
      delete from public.package_uses where booking_id = b.id and missed;
    end if;
    if exists (select 1 from public.package_uses where booking_id = b.id) then
      return jsonb_build_object('kind', 'already');
    end if;
    v_day := (b.starts_at at time zone 'Africa/Lagos')::date;
  end if;
  select count(*) into v_used from public.package_uses where package_id = c.id;
  if v_used >= c.visits then
    return jsonb_build_object('kind', 'used_up');
  end if;
  if v_day > c.last_day then
    return jsonb_build_object('kind', 'ended', 'last_day', c.last_day);
  end if;

  if not p_missed then
    v_item := c.service_name || coalesce(', ' || lower(c.option_label), '');
    if b.id is not null then
      v_due := greatest(0, coalesce(b.price_kobo, 0)
                 - greatest(c.each_kobo, coalesce(private.package_each(c.business_id, c.service_name, c.option_label), 0))
                 - case when b.deposit_counts is false then 0 else coalesce(b.deposit_paid_kobo, 0) end);
      v_item := b.service_name || coalesce(', ' || lower(nullif(b.detail, '')), '');
      if b.status = 'booked' then
        perform public.mark_booking(c.business_id, b.id, 'arrived');
      end if;
    end if;
    insert into public.sales (business_id, name, item, total_kobo, booking_id, phone, created_by)
    values (c.business_id, coalesce(b.first_name, c.name), left(v_item, 60), v_due, b.id, c.phone, auth.uid())
    returning id into v_sale;
  end if;
  insert into public.package_uses (package_id, business_id, booking_id, sale_id, missed, used_on)
  values (c.id, c.business_id, b.id, v_sale, p_missed, v_day);
  return jsonb_build_object('kind', 'used', 'left', c.visits - v_used - 1, 'visits', c.visits, 'due_kobo', v_due, 'sale_id', v_sale);
end;
$$;

-- "Give this visit back" (a wrong tap): the visit's bill goes too, unless extras were paid on it.
create function public.undo_package_visit(p_use uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  u public.package_uses%rowtype;
begin
  select * into u from public.package_uses where id = p_use;
  if u.id is null then
    return false;
  end if;
  perform private.owner_or_raise(u.business_id);
  perform 1 from public.customer_packages where id = u.package_id for update;
  delete from public.package_uses where id = u.id;
  if not found then
    return false;
  end if;
  if u.sale_id is not null and not exists (select 1 from public.sale_payments where sale_id = u.sale_id) then
    update public.pay_links set status = 'cancelled', cancelled_at = now() where sale_id = u.sale_id and status = 'open';
    delete from public.sales s where s.id = u.sale_id
      and not exists (select 1 from public.pay_links l where l.sale_id = s.id and l.status = 'paid');
  end if;
  return true;
end;
$$;

-- ------------------------------------------------------------ the customer's page (/pk/[token])

-- Server only; never the number.
create function public.package_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('business_slug', b.slug, 'name', c.name, 'service', c.service_name, 'option', c.option_label,
    'visits', c.visits, 'price_kobo', c.price_kobo, 'each_kobo', c.each_kobo, 'months', c.months,
    'started_at', c.started_at,
    -- Before it's paid: the last day if they pay today.
    'last_day', coalesce(c.last_day, ((now() at time zone 'Africa/Lagos')::date + make_interval(months => c.months))::date),
    'status', case when c.started_at is not null then 'paid' when c.cancelled_at is not null or coalesce(l.status, 'cancelled') = 'cancelled' then 'cancelled' else 'waiting' end,
    'pay_token', case when c.started_at is null and l.status = 'open' then l.token end,
    'pay_by', l.pay_by,
    'sent', l.transfer_sent_at is not null and l.transfer_answer is distinct from 'not_received',
    'receipt_token', (select s.receipt_token from public.sales s where s.id = c.sale_id),
    'uses', coalesce((select jsonb_agg(jsonb_build_object('day', u.used_on, 'missed', u.missed) order by u.used_on, u.created_at)
                      from public.package_uses u where u.package_id = c.id), '[]'::jsonb))
  from public.customer_packages c join public.businesses b on b.id = c.business_id
  left join public.pay_links l on l.id = c.pay_link_id
  where c.token = p_token and not b.suspended;
$$;

revoke all on function public.save_package(uuid, uuid, text, text, int, int, int), public.remove_package(uuid, uuid), public.my_packages(uuid),
  public.sell_package(uuid, text, text, text, text), public.cancel_sold_package(uuid), public.extend_package(uuid, date),
  public.use_package_visit(uuid, uuid, boolean), public.undo_package_visit(uuid) from public, anon;
grant execute on function public.save_package(uuid, uuid, text, text, int, int, int), public.remove_package(uuid, uuid), public.my_packages(uuid),
  public.sell_package(uuid, text, text, text, text), public.cancel_sold_package(uuid), public.extend_package(uuid, date),
  public.use_package_visit(uuid, uuid, boolean), public.undo_package_visit(uuid) to authenticated;
revoke all on function public.package_page(text) from public, anon, authenticated;
grant execute on function public.package_page(text) to service_role;

-- ------------------------------------------------------------ what other screens read

create or replace function private.link_deposit_ok(p_booking public.bookings, p_link public.pay_links) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_link.business_id = p_booking.business_id
     and p_link.status = 'paid' and p_link.paid_kobo is not null
     -- A package's payment is for its own visits, never a booking's deposit.
     and not exists (select 1 from public.customer_packages c where c.pay_link_id = p_link.id)
     and (p_link.paystack_mode = 'live' or p_link.pay_by = 'transfer')
     and (p_link.booking_id is null or p_link.booking_id = p_booking.id)
     and not exists (select 1 from public.bookings k where k.deposit_pay_link = p_link.id)
     and not exists (select 1 from public.booking_payments x where x.pay_link = p_link.id)
     and p_booking.phone is not null
     and coalesce(p_link.phone, (select s.phone from public.sales s where s.id = p_link.sale_id),
                  (select d.phone from public.leads d where d.id = p_link.lead_id)) = p_booking.phone
     and (p_link.sale_id is null or (
           (select s.booking_id from public.sales s where s.id = p_link.sale_id) is null
       and (select count(*) from public.sale_payments x where x.sale_id = p_link.sale_id) <= 1));
$$;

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
          'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                                from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb))
        order by s.at)
      from public.sales s
      where s.business_id = p_business and s.at >= since
        and not exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id))), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'kind', e.kind, 'kobo', e.kobo) order by e.at)
      from public.expenses e where e.business_id = p_business and e.at >= since), '[]'::jsonb),
    'regular', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at is null), '[]'::jsonb),
    'pay_links', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'paid_at', l.paid_at, 'kobo', l.paid_kobo, 'note', l.note, 'claim_id', l.claim_id,
          'name', coalesce(l.customer_name, d.first_name), 'phone', coalesce(l.phone, d.phone)) order by l.paid_at)
      from public.pay_links l left join public.leads d on d.id = l.lead_id
      where l.business_id = p_business and l.status = 'paid' and l.sale_id is null and l.paid_at >= since and l.paystack_mode = 'live'
        and not private.link_on_booking(l.id)), '[]'::jsonb));
end;
$$;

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
    'id_checked', b.id_checked,
    -- A part of a booking's plan: back to the pass once it's paid.
    'booking_token', case when p.part then (select k.view_token from public.bookings k where k.id = p.booking_id) end,
    -- A package: back to it once it's paid.
    'package_token', (select c.token from public.customer_packages c where c.pay_link_id = p.id))
  from public.pay_links p join public.businesses b on b.id = p.business_id
  where p.token = p_token;
$$;

create or replace function public.admin_person_lookup(p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.admin_only();
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Use the number in international format, like +2348031234567' using errcode = 'check_violation';
  end if;
  result := jsonb_build_object(
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
          'business_name', b.name, 'drop_title', d.title, 'kind', c.kind, 'first_name', c.first_name,
          'reward', coalesce(r.title, d.bounce_back ->> 'title'), 'claimed_at', c.claimed_at, 'redeemed_at', c.redeemed_at,
          'reviewed', exists (select 1 from public.reviews v where v.claim_id = c.id))
        order by c.claimed_at desc)
      from public.claims c join public.drops d on d.id = c.drop_id join public.businesses b on b.id = d.business_id
      left join public.cards k on k.id = c.card_id left join public.rewards r on r.id = k.reward_id
      where c.phone = p_phone), '[]'),
    'businesses_with_lead', coalesce((
      select jsonb_agg(b.name order by b.name) from public.leads l join public.businesses b on b.id = l.business_id where l.phone = p_phone), '[]'),
    'notify', coalesce((
      select jsonb_agg(jsonb_build_object('business_name', b.name, 'drop_title', d.title, 'status', s.status))
      from public.notify_subscriptions s join public.businesses b on b.id = s.business_id left join public.drops d on d.id = s.drop_id
      where s.phone = p_phone), '[]'),
    'opted_out', exists (select 1 from public.opt_outs where phone = p_phone),
    'messages', (select count(*) from public.wa_messages where phone = p_phone) + (select count(*) from public.outbound_messages where phone = p_phone),
    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object('business_name', z.name, 'service', k.service_name, 'starts_at', k.starts_at, 'status', k.status,
                                          'deposit_paid_kobo', k.deposit_paid_kobo, 'email', k.deposit_email is not null) order by k.starts_at desc)
      from public.bookings k join public.businesses z on z.id = k.business_id where k.phone = p_phone), '[]'),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('business_name', z.name, 'note', p.note, 'amount_kobo', p.amount_kobo, 'status', p.status,
                                          'email', p.payer_email is not null) order by p.created_at desc)
      from public.pay_links p join public.businesses z on z.id = p.business_id left join public.leads l on l.id = p.lead_id
      where l.phone = p_phone or p.phone = p_phone), '[]'),
    'waitlist', coalesce((
      select jsonb_agg(jsonb_build_object('business_name', z.name, 'service', w.service_name, 'day', w.day) order by w.day desc)
      from public.booking_waitlist w join public.businesses z on z.id = w.business_id where w.phone = p_phone), '[]'),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object('business_name', z.name, 'item', s.item, 'total_kobo', s.total_kobo, 'at', s.at) order by s.at desc)
      from public.sales s join public.businesses z on z.id = s.business_id where s.phone = p_phone), '[]'),
    'client_notes', coalesce((
      select jsonb_agg(jsonb_build_object('business_name', z.name, 'notes', n.notes is not null, 'birthday', n.birthday is not null))
      from public.client_notes n join public.businesses z on z.id = n.business_id where n.phone = p_phone), '[]'),
    'booking_starts', coalesce((
      select jsonb_agg(jsonb_build_object('business_name', z.name, 'service', s.service_name, 'starts_at', s.starts_at) order by s.started_at desc)
      from public.booking_starts s join public.businesses z on z.id = s.business_id where s.phone = p_phone), '[]'),
    'packages', coalesce((
      select jsonb_agg(jsonb_build_object('business', z.name, 'service', c.service_name, 'visits', c.visits, 'at', c.created_at) order by c.created_at desc)
      from public.customer_packages c join public.businesses z on z.id = c.business_id where c.phone = p_phone), '[]')
  );
  insert into public.privacy_requests (kind, phone_hint, counts, done_by)
  values ('lookup', private.phone_hint(p_phone),
          jsonb_build_object('claims', jsonb_array_length(result -> 'claims'), 'leads', jsonb_array_length(result -> 'businesses_with_lead'),
                             'notify', jsonb_array_length(result -> 'notify'), 'messages', result -> 'messages',
                             'bookings', jsonb_array_length(result -> 'bookings'), 'payments', jsonb_array_length(result -> 'payments'),
                             'waitlist', jsonb_array_length(result -> 'waitlist'),
                             'sales', jsonb_array_length(result -> 'sales'),
                             'client_notes', jsonb_array_length(result -> 'client_notes'),
                             'booking_starts', jsonb_array_length(result -> 'booking_starts'),
                             'packages', jsonb_array_length(result -> 'packages')),
          auth.uid());
  return result;
end;
$$;

create or replace function public.admin_forget_person(p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_claims int;
  n_reviews int;
  n_leads int;
  n_intents int;
  n_notify int;
  n_optouts int;
  n_messages int;
  n_queue int;
  n_events int := 0;
  n_waitlist int;
  n_sales int;
  n_notes int;
  n_bookings int;
  n_forgiven int;
  n_loyalty int;
  n_past int;
  n_starts int;
  n_packages int;
  cl record;
  counts jsonb;
begin
  perform private.admin_only();
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Use the number in international format, like +2348031234567' using errcode = 'check_violation';
  end if;

  -- First names in the live feed: one event per moment they claimed, came in or reviewed (the
  -- closest one, so a namesake who claimed at the same time keeps theirs).
  for cl in
    select x.drop_id, x.first_name, 'claim_completed'::text as type, x.claimed_at as at from public.claims x where x.phone = p_phone and x.kind = 'drop'
    union all
    select x.drop_id, x.first_name, 'redeemed', x.redeemed_at from public.claims x where x.phone = p_phone and x.redeemed_at is not null
    union all
    select x.drop_id, x.first_name, 'reviewed', v.created_at from public.claims x join public.reviews v on v.claim_id = x.id where x.phone = p_phone
  loop
    update public.events set first_name = null
    where id = (
      select e.id from public.events e
      where e.drop_id = cl.drop_id and e.type = cl.type and e.first_name = cl.first_name
        and abs(extract(epoch from e.created_at - cl.at)) < 120
      order by abs(extract(epoch from e.created_at - cl.at)), e.id
      limit 1);
    if found then
      n_events := n_events + 1;
    end if;
  end loop;

  select count(*) into n_claims from public.claims where phone = p_phone;
  -- Reviews from their Tikkas and from their bookings (1 Dec 2026: booking reviews are counted too).
  select count(*) into n_reviews from public.reviews v
    where v.claim_id in (select id from public.claims where phone = p_phone)
       or v.booking_id in (select id from public.bookings where phone = p_phone);
  delete from public.reports r using public.reviews v
    where r.target_type = 'review' and r.target_id = v.id
      and (v.claim_id in (select id from public.claims where phone = p_phone)
           or v.booking_id in (select id from public.bookings where phone = p_phone));
  select count(*) into n_bookings from public.bookings where phone = p_phone;
  -- Claims go with their lead (and reviews with their claim).
  delete from public.claims where phone = p_phone;
  with d as (delete from public.leads where phone = p_phone returning 1) select count(*) into n_leads from d;
  -- Bookings go with their lead; any left without one (some the owner added) go too, with their reviews.
  delete from public.bookings where phone = p_phone;
  with d as (delete from public.no_show_forgiven where phone = p_phone returning 1) select count(*) into n_forgiven from d;
  with d as (delete from public.claim_intents where phone = p_phone returning 1) select count(*) into n_intents from d;
  with d as (delete from public.notify_subscriptions where phone = p_phone returning 1) select count(*) into n_notify from d;
  with d as (delete from public.opt_outs where phone = p_phone returning 1) select count(*) into n_optouts from d;
  with d as (delete from public.wa_messages where phone = p_phone returning 1) select count(*) into n_messages from d;
  with d as (delete from public.outbound_messages where phone = p_phone returning 1) select count(*) into n_queue from d;
  delete from public.wa_contacts where phone = p_phone;
  with d as (delete from public.booking_waitlist where phone = p_phone returning 1) select count(*) into n_waitlist from d;
  -- Their loyalty card, rewards used, and friends they brought or were brought by (6 Dec 2026).
  with d as (delete from public.loyalty_cards where phone = p_phone returning 1) select count(*) into n_loyalty from d;
  delete from public.loyalty_uses where phone = p_phone;
  delete from public.loyalty_referrals where referrer_phone = p_phone or friend_phone = p_phone;
  -- Sales keep their amounts (the owner's money stays right) but lose the name and number.
  with d as (update public.sales set name = 'Customer', phone = null where phone = p_phone returning 1) select count(*) into n_sales from d;
  -- Notes, the saved name and "added by you" (10 Dec 2026), and past visits the owner added.
  with d as (delete from public.client_notes where phone = p_phone returning 1) select count(*) into n_notes from d;
  with d as (delete from public.past_visits where phone = p_phone returning 1) select count(*) into n_past from d;
  -- Who the owner messaged on Follow up, and when (13 Dec 2026).
  delete from public.follow_up_marks where phone = p_phone;
  -- Their Bring a friend link (13 Dec 2026).
  delete from public.friend_links where phone = p_phone;
  -- Quotes sent to them (19 Dec 2026).
  delete from public.quotes where phone = p_phone;
  delete from public.quote_requests where phone = p_phone;
  -- Bookings they started and didn't finish (23 Dec 2026).
  with d as (delete from public.booking_starts where phone = p_phone returning 1) select count(*) into n_starts from d;
  -- Packages they bought, with the visits used from them (23 Dec 2026). The sale keeps its amount.
  with d as (delete from public.customer_packages where phone = p_phone returning 1) select count(*) into n_packages from d;
  -- Pay links made for their number keep the amounts but lose the name and number.
  update public.pay_links set phone = null, customer_name = null, payer_email = null where phone = p_phone;

  counts := jsonb_build_object('claims', n_claims, 'reviews', n_reviews, 'leads', n_leads, 'claim_attempts', n_intents,
    'notify', n_notify, 'opt_outs', n_optouts, 'messages', n_messages + n_queue, 'feed_names', n_events,
    'waitlist', n_waitlist, 'sales', n_sales, 'client_notes', n_notes, 'bookings', n_bookings, 'forgiven', n_forgiven,
    'loyalty_cards', n_loyalty, 'past_visits', n_past, 'booking_starts', n_starts, 'packages', n_packages);
  insert into public.privacy_requests (kind, phone_hint, counts, done_by) values ('deleted', private.phone_hint(p_phone), counts, auth.uid());
  return counts;
end;
$$;
