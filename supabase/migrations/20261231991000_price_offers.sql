-- "Working with a budget?" (27 Dec 2026): the last price an owner would take, and a client's own price.
--
-- * service_last_prices: per service (by name: services are saved afresh on every page save) and option.
--   Only the owner reads it; it never reaches the business page.
-- * price_offers: a client types her budget. At or above the last price it's a yes straight away; below
--   it, or with no last price, she leaves her name and number and the owner answers. One try per service
--   per visitor for 14 days, so the last price can't be guessed at. An agreed price lasts 2 more days.
-- * private.price_choice() takes the agreed price from choice.offer (put there by the server only), so the
--   deposit, no-show protection, extras and travel all follow it. The booking keeps price_offer_id.
-- On for every business (the founder, 27 Dec 2026: an owner who can't answer a budget loses the sale); the
-- last price only decides whether Tikka says yes for them. No switch anywhere.

create table public.service_last_prices (
  business_id uuid not null references public.businesses (id) on delete cascade,
  service text not null check (service = lower(service) and char_length(service) between 1 and 80),
  option_label text not null default '' check (option_label = lower(option_label) and char_length(option_label) <= 60),
  kobo int not null check (kobo between 50000 and 2000000000),
  primary key (business_id, service, option_label)
);
create table public.price_offers (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  business_id uuid not null references public.businesses (id) on delete cascade,
  service_name text not null,
  option_label text not null default '',
  list_kobo int not null,
  asked_kobo int not null check (asked_kobo >= 50000),
  agreed_kobo int check (agreed_kobo >= 50000),
  -- Tikka said yes for the owner (at or above the last price).
  auto boolean not null default false,
  visitor_id text,
  first_name text check (char_length(first_name) between 2 and 30),
  phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  day date,
  -- new: below the last price, no number yet, so the owner doesn't see it.
  status text not null default 'new' check (status in ('new', 'waiting', 'agreed', 'declined')),
  -- The last WAT day the agreed price can be booked.
  until date,
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index price_offers_business on public.price_offers (business_id, created_at desc);
create index price_offers_phone on public.price_offers (phone);
alter table public.bookings add column price_offer_id uuid references public.price_offers (id) on delete set null;
create index bookings_price_offer on public.bookings (price_offer_id) where price_offer_id is not null;
alter table public.service_last_prices enable row level security;
alter table public.price_offers enable row level security;
revoke all on public.service_last_prices, public.price_offers from anon, authenticated;

-- What it costs now; null when a budget can't be given for it (quotes, asks, per hour, per item, per person).
create function private.offer_list_kobo(s public.business_services, p_option text) returns int
language sql immutable set search_path = '' as $$
  select case
    when s.quote or s.price_kind = 'ask' or s.unit is not null or s.per_person then null
    when jsonb_array_length(coalesce(s.options, '[]'::jsonb)) > 0 then
      (select (o ->> 'price_kobo')::int from jsonb_array_elements(s.options) o
       where lower(o ->> 'label') = lower(p_option) or jsonb_array_length(s.options) = 1 limit 1)
    else nullif(s.price_kobo, 0) end;
$$;

-- The agreed price is taken: a booking that still counts (or is still being paid) was made with it.
create function private.offer_booking(p_offer uuid) returns text
language sql stable security definer set search_path = '' as $$
  select k.view_token from public.bookings k
  where k.price_offer_id = p_offer and k.status <> 'cancelled'
    and (k.status <> 'held' or k.hold_expires_at > now())
  order by k.created_at desc limit 1;
$$;

alter function private.price_choice(public.business_services, jsonb, int, boolean) rename to price_choice_listed;
create function private.price_choice(p_service public.business_services, p_choice jsonb, p_travel_kobo int, p_home boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb := private.price_choice_listed(p_service, p_choice, p_travel_kobo, p_home);
  o public.price_offers%rowtype;
  v_list int;
begin
  if nullif(p_choice ->> 'offer', '') is null then
    return r;
  end if;
  select * into o from public.price_offers
  where token = p_choice ->> 'offer' and business_id = p_service.business_id and lower(service_name) = lower(p_service.name);
  if o.id is null or o.status <> 'agreed' or o.until < (now() at time zone 'Africa/Lagos')::date
     or private.offer_booking(o.id) is not null
     or (o.option_label <> '' and lower(p_service.options -> (r ->> 'option')::int ->> 'label') is distinct from lower(o.option_label)) then
    raise exception 'offer_ended' using errcode = 'P0001';
  end if;
  v_list := private.offer_list_kobo(p_service, o.option_label);
  if v_list is null then
    raise exception 'offer_ended' using errcode = 'P0001';
  end if;
  -- Extras and travel stay on top. A price that came down below the agreed one wins.
  return r || jsonb_build_object(
    'total_kobo', (r ->> 'total_kobo')::bigint - v_list + least(v_list, o.agreed_kobo),
    'detail', concat_ws(', ', r ->> 'detail', 'agreed price'),
    'offer', o.token);
end;
$$;

-- The booking remembers its offer; the token itself isn't kept on it.
create function private.booking_takes_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.choice ? 'offer' then
    new.price_offer_id := (select id from public.price_offers where token = new.choice ->> 'offer' and business_id = new.business_id);
    new.choice := new.choice - 'offer';
  end if;
  return new;
end;
$$;
create trigger booking_takes_offer before insert on public.bookings for each row execute function private.booking_takes_offer();

-- ------------------------------------------------------------ the client (server only)

create function public.price_offers_open(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses b where b.id = p_business and not b.suspended and not b.is_demo);
$$;

-- Her budget. {kind: 'yes', token, kobo, until} | {kind: 'ask', token} | 'enough' | 'told' | 'low' | 'not_found'.
create function public.offer_price(p_business uuid, p_service text, p_option text, p_kobo int, p_visitor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  svc public.business_services%rowtype;
  v_option text := left(trim(coalesce(p_option, '')), 60);
  v_list int;
  v_last int;
  o public.price_offers%rowtype;
begin
  if not public.price_offers_open(p_business) or coalesce(p_visitor, '') = '' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  select * into svc from public.business_services where business_id = p_business and name = p_service limit 1;
  v_list := private.offer_list_kobo(svc, v_option);
  if svc.id is null or v_list is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if jsonb_array_length(coalesce(svc.options, '[]'::jsonb)) < 2 then
    v_option := '';
  end if;
  if coalesce(p_kobo, 0) < 50000 then
    return jsonb_build_object('kind', 'low');
  end if;
  if p_kobo >= v_list then
    return jsonb_build_object('kind', 'enough');
  end if;
  -- One answer at a time per visitor, so two quick tries can't both count.
  perform pg_advisory_xact_lock(hashtext(p_business::text || p_visitor));
  select * into o from public.price_offers
  where business_id = p_business and visitor_id = p_visitor and lower(service_name) = lower(svc.name) and lower(option_label) = lower(v_option)
    and created_at > now() - interval '14 days'
  order by created_at desc limit 1;
  if o.id is not null then
    if o.status = 'agreed' and o.until >= (now() at time zone 'Africa/Lagos')::date and private.offer_booking(o.id) is null then
      return jsonb_build_object('kind', 'yes', 'token', o.token, 'kobo', o.agreed_kobo, 'until', o.until);
    end if;
    return case when o.status = 'new' then jsonb_build_object('kind', 'ask', 'token', o.token) else jsonb_build_object('kind', 'told') end;
  end if;
  select kobo into v_last from public.service_last_prices
  where business_id = p_business and service = lower(svc.name) and option_label = lower(v_option);
  delete from public.price_offers x where x.business_id = p_business and x.created_at < now() - interval '180 days'
    and not exists (select 1 from public.bookings k where k.price_offer_id = x.id);
  insert into public.price_offers (business_id, service_name, option_label, list_kobo, asked_kobo, visitor_id, status, auto, agreed_kobo, until, answered_at)
  values (p_business, svc.name, v_option, v_list, p_kobo, p_visitor,
          case when p_kobo >= v_last then 'agreed' else 'new' end, coalesce(p_kobo >= v_last, false),
          case when p_kobo >= v_last then p_kobo end,
          case when p_kobo >= v_last then (now() at time zone 'Africa/Lagos')::date + 2 end,
          case when p_kobo >= v_last then now() end)
  returning * into o;
  if o.auto then
    return jsonb_build_object('kind', 'yes', 'token', o.token, 'kobo', o.agreed_kobo, 'until', o.until);
  end if;
  return jsonb_build_object('kind', 'ask', 'token', o.token);
end;
$$;

-- Her name, number and day: now the owner sees it. {ok, id} or {problem}.
create function public.send_price_offer(p_token text, p_visitor text, p_name text, p_phone text, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.price_offers%rowtype;
  today date := (now() at time zone 'Africa/Lagos')::date;
begin
  select * into o from public.price_offers where token = p_token and visitor_id = p_visitor for update;
  if o.id is null or not public.price_offers_open(o.business_id) then
    return jsonb_build_object('problem', 'not_found');
  end if;
  if o.status <> 'new' then
    return jsonb_build_object('problem', 'told');
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 30 then
    return jsonb_build_object('problem', 'bad_name');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('problem', 'bad_phone');
  end if;
  if p_day is not null and (p_day < today or p_day > today + 365) then
    return jsonb_build_object('problem', 'bad_day');
  end if;
  -- From another phone or browser: the newest budget for that service replaces the one still waiting.
  delete from public.price_offers where business_id = o.business_id and phone = p_phone and status = 'waiting'
    and lower(service_name) = lower(o.service_name) and id <> o.id;
  if (select count(*) from public.price_offers where business_id = o.business_id and phone = p_phone and status = 'waiting') >= 3 then
    return jsonb_build_object('problem', 'too_many');
  end if;
  update public.price_offers set status = 'waiting', first_name = trim(p_name), phone = p_phone, day = p_day, created_at = now() where id = o.id;
  return jsonb_build_object('ok', true, 'id', o.id);
end;
$$;

-- What a link to an agreed price opens. The number stays on the server.
create function public.price_offer(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('business_id', o.business_id, 'service', o.service_name, 'option', o.option_label, 'kobo', o.agreed_kobo,
    'until', o.until, 'name', o.first_name, 'phone', o.phone, 'booking', private.offer_booking(o.id),
    'open', o.status = 'agreed' and o.until >= (now() at time zone 'Africa/Lagos')::date and private.offer_booking(o.id) is null and not b.suspended)
  from public.price_offers o join public.businesses b on b.id = o.business_id where o.token = p_token;
$$;

-- The owner's web push: first name, service and amounts, never the number.
create function public.price_offer_alert(p_offer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('first_name', o.first_name, 'service', o.service_name, 'asked_kobo', o.asked_kobo, 'list_kobo', o.list_kobo, 'day', o.day,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
      where s.business_id = o.business_id), '[]'::jsonb))
  from public.price_offers o where o.id = p_offer and o.status = 'waiting';
$$;

-- ------------------------------------------------------------ the owner

create function public.my_price_offers(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees price offers' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'last', coalesce((select jsonb_agg(jsonb_build_object('service', service, 'option', option_label, 'kobo', kobo)) from public.service_last_prices where business_id = p_business), '[]'::jsonb),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'token', o.token, 'service', o.service_name, 'option', o.option_label, 'list_kobo', o.list_kobo,
          'asked_kobo', o.asked_kobo, 'agreed_kobo', o.agreed_kobo, 'auto', o.auto, 'status', o.status, 'until', o.until, 'day', o.day,
          'name', coalesce(k.first_name, o.first_name), 'phone', coalesce(k.phone, o.phone), 'created_at', o.created_at,
          'booking_id', k.id, 'starts_at', k.starts_at) order by o.created_at desc)
      from public.price_offers o
      left join lateral (select x.id, x.first_name, x.phone, x.starts_at from public.bookings x
                         where x.price_offer_id = o.id and x.status in ('booked', 'arrived') order by x.created_at desc limit 1) k on true
      where o.business_id = p_business and o.created_at > now() - interval '30 days'
        and (o.phone is not null or k.id is not null)), '[]'::jsonb));
end;
$$;

-- One service's last prices, all at once: [{option, kobo}], empty clears them. p_was: its name before.
create function public.set_last_prices(p_business uuid, p_service text, p_rows jsonb, p_was text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  svc public.business_services%rowtype;
  x jsonb;
  v_list int;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sets last prices' using errcode = 'insufficient_privilege';
  end if;
  select * into svc from public.business_services where business_id = p_business and lower(name) = lower(trim(p_service)) limit 1;
  if svc.id is null then
    return 'not_found';
  end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    v_list := private.offer_list_kobo(svc, coalesce(x ->> 'option', ''));
    if v_list is null or (x ->> 'kobo')::bigint < 50000 then
      return 'bad_price';
    end if;
    if (x ->> 'kobo')::bigint > v_list then
      return 'too_high';
    end if;
  end loop;
  delete from public.service_last_prices where business_id = p_business and service in (lower(svc.name), lower(trim(coalesce(p_was, ''))));
  insert into public.service_last_prices (business_id, service, option_label, kobo)
  select p_business, lower(svc.name), lower(trim(coalesce(r ->> 'option', ''))), (r ->> 'kobo')::int from jsonb_array_elements(p_rows) r
  on conflict (business_id, service, option_label) do update set kobo = excluded.kobo;
  return 'saved';
end;
$$;

-- Yes at a price, or no (p_kobo null). It can be changed until she books.
create function public.answer_price_offer(p_offer uuid, p_kobo int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o public.price_offers%rowtype;
begin
  select * into o from public.price_offers where id = p_offer for update;
  if o.id is null or not private.is_owner(o.business_id) then
    raise exception 'Only the owner answers price offers' using errcode = 'insufficient_privilege';
  end if;
  if o.status = 'new' or private.offer_booking(o.id) is not null then
    return 'booked';
  end if;
  if p_kobo is not null and p_kobo not between 50000 and o.list_kobo then
    return 'bad_price';
  end if;
  update public.price_offers
  set status = case when p_kobo is null then 'declined' else 'agreed' end, agreed_kobo = p_kobo, answered_at = now(),
      until = case when p_kobo is not null then (now() at time zone 'Africa/Lagos')::date + 2 end
  where id = o.id;
  return case when p_kobo is null then 'declined' else 'agreed' end;
end;
$$;

revoke all on function private.offer_list_kobo(public.business_services, text), private.offer_booking(uuid), private.booking_takes_offer(),
  private.price_choice(public.business_services, jsonb, int, boolean), private.price_choice_listed(public.business_services, jsonb, int, boolean) from public, anon, authenticated;
revoke all on function public.price_offers_open(uuid), public.offer_price(uuid, text, text, int, text), public.send_price_offer(text, text, text, text, date),
  public.price_offer(text), public.price_offer_alert(uuid) from public, anon, authenticated;
grant execute on function public.price_offers_open(uuid), public.offer_price(uuid, text, text, int, text), public.send_price_offer(text, text, text, text, date),
  public.price_offer(text), public.price_offer_alert(uuid) to service_role;
revoke all on function public.my_price_offers(uuid), public.set_last_prices(uuid, text, jsonb, text),
  public.answer_price_offer(uuid, int) from public, anon;
grant execute on function public.my_price_offers(uuid), public.set_last_prices(uuid, text, jsonb, text),
  public.answer_price_offer(uuid, int) to authenticated;

-- Forgetting a person also deletes the prices they asked for. The rest as in 20261231850000_vendor_circle.sql.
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
  n_circles int;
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
  delete from public.price_offers where phone = p_phone;
  -- Bookings they started and didn't finish (23 Dec 2026).
  with d as (delete from public.booking_starts where phone = p_phone returning 1) select count(*) into n_starts from d;
  -- Packages they bought, with the visits used from them (23 Dec 2026). The sale keeps its amount.
  with d as (delete from public.customer_packages where phone = p_phone returning 1) select count(*) into n_packages from d;
  -- Their place in anyone's circle, with the jobs they were asked to do (23 Dec 2026). What was paid stays in Money.
  with d as (delete from public.circle_members where phone = p_phone returning 1) select count(*) into n_circles from d;
  -- Pay links made for their number keep the amounts but lose the name and number.
  update public.pay_links set phone = null, customer_name = null, payer_email = null where phone = p_phone;

  counts := jsonb_build_object('claims', n_claims, 'reviews', n_reviews, 'leads', n_leads, 'claim_attempts', n_intents,
    'notify', n_notify, 'opt_outs', n_optouts, 'messages', n_messages + n_queue, 'feed_names', n_events,
    'waitlist', n_waitlist, 'sales', n_sales, 'client_notes', n_notes, 'bookings', n_bookings, 'forgiven', n_forgiven,
    'loyalty_cards', n_loyalty, 'past_visits', n_past, 'booking_starts', n_starts, 'packages', n_packages, 'circles', n_circles);
  insert into public.privacy_requests (kind, phone_hint, counts, done_by) values ('deleted', private.phone_hint(p_phone), counts, auth.uid());
  return counts;
end;
$$;
