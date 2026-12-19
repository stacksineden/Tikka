-- Get a quote (19 Dec 2026, step 2 of quotes). Two parts:
--
-- 1. "Do you send a quote for this?" on each service (business_services.quote). A quote service
--    isn't booked on the page: its button says "Get a quote", and it needs no price.
-- 2. The bride's request. From the business page she gives her name, WhatsApp number, the day (or
--    not sure yet), where, how many people and anything else. It lands in the owner's Quotes as
--    "Asked for a quote" with Send a quote (the quote form filled in from it) and Done; saving a
--    quote from it closes it. request_quote() is server only (/api/quote/request, rate-limited);
--    one open request per number, business and service (asking again updates it), at most 3 open
--    per number and business. The owner gets a web push (quote_request_alert(), server only).
--    Not a lead until she books.

alter table public.business_services add column quote boolean not null default false;

-- save_services() keeps the switch. Everything else as in 20261226100000_exact_prices.sql.
create or replace function public.save_services(p_business uuid, p_services jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  n int;
begin
  delete from public.business_services where business_id = p_business;
  insert into public.business_services (business_id, group_name, name, description, price_kobo, price_kind, duration, minutes,
                                        deposit_mode, deposit_kobo, image_path, focal_x, focal_y, position,
                                        options, extras, event_day, per_person, questions, gap_minutes,
                                        unit, unit_label, unit_min, unit_max, unit_minutes, quote)
  select p_business, nullif(trim(s ->> 'group_name'), ''), trim(s ->> 'name'), nullif(trim(s ->> 'description'), ''),
         (s ->> 'price_kobo')::int, case when s ->> 'price_kind' = 'ask' then 'ask' else 'fixed' end, nullif(trim(s ->> 'duration'), ''),
         nullif(s ->> 'minutes', '')::int,
         nullif(s ->> 'deposit_mode', ''), case when s ->> 'deposit_mode' = 'fixed' then nullif(s ->> 'deposit_kobo', '')::int end,
         nullif(s ->> 'image_path', ''),
         round(least(greatest(coalesce((s ->> 'focal_x')::numeric, 0.5), 0), 1), 3),
         round(least(greatest(coalesce((s ->> 'focal_y')::numeric, 0.3), 0), 1), 3),
         (o - 1)::int,
         case when jsonb_typeof(s -> 'options') = 'array' and jsonb_array_length(s -> 'options') > 0 then s -> 'options' end,
         case when jsonb_typeof(s -> 'extras') = 'array' and jsonb_array_length(s -> 'extras') > 0 then s -> 'extras' end,
         coalesce((s ->> 'event_day')::boolean, false),
         coalesce((s ->> 'per_person')::boolean, false),
         case when jsonb_typeof(s -> 'questions') = 'array' and jsonb_array_length(s -> 'questions') > 0
              then array(select trim(q) from jsonb_array_elements_text(s -> 'questions') q) end,
         nullif(s ->> 'gap_minutes', '')::int,
         nullif(s ->> 'unit', ''),
         case when s ->> 'unit' = 'item' then nullif(left(trim(s ->> 'unit_label'), 20), '') end,
         case when nullif(s ->> 'unit', '') is not null then coalesce(nullif(s ->> 'unit_min', '')::int, 1) end,
         case when nullif(s ->> 'unit', '') is not null then coalesce(nullif(s ->> 'unit_max', '')::int, case when s ->> 'unit' = 'hour' then 8 else 20 end) end,
         case when s ->> 'unit' = 'item' then nullif(s ->> 'unit_minutes', '')::int end,
         coalesce((s ->> 'quote')::boolean, false)
  from jsonb_array_elements(coalesce(p_services, '[]')) with ordinality as x(s, o)
  order by o;
  get diagnostics n = row_count;
  return n;
end;
$$;

create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  -- By name: services are saved afresh on every page save, so their ids change.
  service_name text not null check (char_length(service_name) between 1 and 80),
  first_name text not null check (char_length(first_name) between 2 and 30),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  -- Null: not sure yet.
  day date,
  place text check (char_length(place) <= 120),
  people int check (people between 1 and 50),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Done, or answered with a quote.
  closed_at timestamptz,
  quote_id uuid references public.quotes (id) on delete set null
);
create index quote_requests_business on public.quote_requests (business_id, created_at desc);
create index quote_requests_phone on public.quote_requests (phone);
alter table public.quote_requests enable row level security;
revoke all on public.quote_requests from anon, authenticated;

-- The bride asks. Server only. Answers {ok, id, again} or {problem}.
create function public.request_quote(p_business uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_service text := left(trim(coalesce(p_data ->> 'service', '')), 80);
  v_name text := trim(coalesce(p_data ->> 'first_name', ''));
  v_phone text := trim(coalesce(p_data ->> 'phone', ''));
  v_day date;
  v_place text := nullif(left(trim(coalesce(p_data ->> 'place', '')), 120), '');
  v_people int;
  v_note text := nullif(left(trim(coalesce(p_data ->> 'note', '')), 300), '');
  today date := (now() at time zone 'Africa/Lagos')::date;
  r public.quote_requests%rowtype;
begin
  if not exists (select 1 from public.businesses where id = p_business and not suspended and not is_demo) then
    return jsonb_build_object('problem', 'not_found');
  end if;
  if not exists (select 1 from public.business_services where business_id = p_business and name = v_service and quote) then
    return jsonb_build_object('problem', 'not_found');
  end if;
  if char_length(v_name) not between 2 and 30 then
    return jsonb_build_object('problem', 'bad_name');
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('problem', 'bad_phone');
  end if;
  begin
    v_day := nullif(p_data ->> 'day', '')::date;
  exception when others then
    return jsonb_build_object('problem', 'bad_day');
  end;
  if v_day is not null and (v_day < today or v_day > today + 730) then
    return jsonb_build_object('problem', 'bad_day');
  end if;
  begin
    v_people := nullif(p_data ->> 'people', '')::int;
  exception when others then
    return jsonb_build_object('problem', 'bad_people');
  end;
  if v_people is not null and v_people not between 1 and 50 then
    return jsonb_build_object('problem', 'bad_people');
  end if;

  -- Asking again for the same service updates the open request (and it moves to the top).
  select * into r from public.quote_requests
  where business_id = p_business and phone = v_phone and service_name = v_service and closed_at is null
  for update;
  if r.id is not null then
    update public.quote_requests
    set first_name = v_name, day = v_day, place = v_place, people = v_people, note = v_note, updated_at = now(), created_at = now()
    where id = r.id;
    return jsonb_build_object('ok', true, 'id', r.id, 'again', true);
  end if;
  if (select count(*) from public.quote_requests where business_id = p_business and phone = v_phone and closed_at is null) >= 3 then
    return jsonb_build_object('problem', 'too_many');
  end if;
  insert into public.quote_requests (business_id, service_name, first_name, phone, day, place, people, note)
  values (p_business, v_service, v_name, v_phone, v_day, v_place, v_people, v_note)
  returning * into r;
  return jsonb_build_object('ok', true, 'id', r.id, 'again', false);
end;
$$;

-- The owner's open requests (the last 60 days), newest first. Owners only (they hold the number).
create function public.my_quote_requests(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees quote requests' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'service', r.service_name, 'first_name', r.first_name, 'phone', r.phone, 'day', r.day,
      'place', r.place, 'people', r.people, 'note', r.note, 'created_at', r.created_at) order by r.created_at desc)
    from public.quote_requests r
    where r.business_id = p_business and r.closed_at is null and r.created_at > now() - interval '60 days'), '[]'::jsonb);
end;
$$;

-- Done (p_quote null), or answered with a quote (the quote must be this business's). Owners only.
create function public.close_quote_request(p_request uuid, p_quote uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r public.quote_requests%rowtype;
begin
  select * into r from public.quote_requests where id = p_request;
  if r.id is null or not private.is_owner(r.business_id) then
    raise exception 'Only the owner answers quote requests' using errcode = 'insufficient_privilege';
  end if;
  if p_quote is not null and not exists (select 1 from public.quotes where id = p_quote and business_id = r.business_id) then
    raise exception 'Not this business''s quote' using errcode = 'insufficient_privilege';
  end if;
  update public.quote_requests set closed_at = now(), quote_id = coalesce(p_quote, quote_id) where id = p_request;
  return true;
end;
$$;

-- Undo Done. Owners only.
create function public.reopen_quote_request(p_request uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r public.quote_requests%rowtype;
begin
  select * into r from public.quote_requests where id = p_request;
  if r.id is null or not private.is_owner(r.business_id) then
    raise exception 'Only the owner answers quote requests' using errcode = 'insufficient_privilege';
  end if;
  update public.quote_requests set closed_at = null, quote_id = null where id = p_request and quote_id is null;
  return found;
end;
$$;

-- The owner's web push: first name, service and day, never the number. Server only.
create function public.quote_request_alert(p_request uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business_name', z.name, 'first_name', r.first_name, 'service', r.service_name, 'day', r.day,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
      where s.business_id = r.business_id), '[]'::jsonb))
  from public.quote_requests r join public.businesses z on z.id = r.business_id
  where r.id = p_request;
$$;

revoke all on function public.request_quote(uuid, jsonb), public.quote_request_alert(uuid) from public, anon, authenticated;
grant execute on function public.request_quote(uuid, jsonb), public.quote_request_alert(uuid) to service_role;
revoke all on function public.my_quote_requests(uuid), public.close_quote_request(uuid, uuid), public.reopen_quote_request(uuid) from public, anon;
grant execute on function public.my_quote_requests(uuid), public.close_quote_request(uuid, uuid), public.reopen_quote_request(uuid) to authenticated;

-- Forgetting a person also deletes their quote requests. Everything else as in 20261231590000_quotes.sql.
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
  -- Pay links made for their number keep the amounts but lose the name and number.
  update public.pay_links set phone = null, customer_name = null, payer_email = null where phone = p_phone;

  counts := jsonb_build_object('claims', n_claims, 'reviews', n_reviews, 'leads', n_leads, 'claim_attempts', n_intents,
    'notify', n_notify, 'opt_outs', n_optouts, 'messages', n_messages + n_queue, 'feed_names', n_events,
    'waitlist', n_waitlist, 'sales', n_sales, 'client_notes', n_notes, 'bookings', n_bookings, 'forgiven', n_forgiven,
    'loyalty_cards', n_loyalty, 'past_visits', n_past);
  insert into public.privacy_requests (kind, phone_hint, counts, done_by) values ('deleted', private.phone_hint(p_phone), counts, auth.uid());
  return counts;
end;
$$;
