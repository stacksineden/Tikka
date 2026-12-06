-- The loyalty card (6 Dec 2026; prototype design/prototypes/loyalty.html, pure rules lib/loyalty.ts).
-- A Tikka Plus feature. The customer's WhatsApp number is their card, so nobody signs up. Their
-- visits fill it: one stamp per paid visit a day, worked out from the client book (bookings, sales,
-- Tikkas) in lib/loyalty.ts, so stamps can never disagree with Customers. Up to two rewards per card
-- (halfway and full), and a thank-you for each new friend they bring who comes in and pays.
--
-- What's stored here:
-- - loyalty_programs: the owner's card (size, rewards, minimum spend, counting from when);
-- - loyalty_uses: each reward used at Take payment (once per card and slot, once per friend);
-- - loyalty_referrals: a friend who booked through a customer's link, new to the business then;
-- - loyalty_cards: each customer's card as the owner's server last worked it out, behind a token,
--   so the public card page (/l/[token]) never needs the owner's session and never shows a number.
-- Rule 4: numbers reach owners only. Staff never read any of it; the card page is server only.

create table public.loyalty_programs (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  is_on boolean not null default true,
  size int not null check (size between 4 and 10),
  -- A reward: {"kind":"service","service_id":uuid,"name":text,"price_kobo":int}
  --         | {"kind":"amount","kobo":int} | {"kind":"percent","percent":int}
  half jsonb,
  full_reward jsonb not null,
  friend jsonb,
  min_kobo int not null default 0 check (min_kobo between 0 and 1000000000),
  count_past boolean not null default true,
  started_at timestamptz not null default now(),
  -- Visits from here on count: six months before started_at, or started_at itself.
  count_from timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.loyalty_uses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  slot text not null check (slot in ('half', 'full', 'friend')),
  card_no int check (card_no between 1 and 10000),
  referral_id uuid,
  label text not null check (char_length(label) between 2 and 60),
  value_kobo int not null check (value_kobo between 0 and 1000000000),
  booking_id uuid references public.bookings (id) on delete set null,
  sale_id uuid references public.sales (id) on delete set null,
  used_at timestamptz not null default now(),
  used_by uuid default auth.uid(),
  check ((slot = 'friend') = (referral_id is not null)),
  check ((slot = 'friend') = (card_no is null))
);
create unique index loyalty_uses_once on public.loyalty_uses (business_id, phone, slot, card_no) where slot <> 'friend';
create unique index loyalty_uses_friend_once on public.loyalty_uses (referral_id) where slot = 'friend';
create index loyalty_uses_business on public.loyalty_uses (business_id, used_at desc);

create table public.loyalty_referrals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  referrer_phone text not null check (referrer_phone ~ '^\+[1-9][0-9]{7,14}$'),
  friend_phone text not null check (friend_phone ~ '^\+[1-9][0-9]{7,14}$'),
  friend_name text not null check (char_length(friend_name) between 1 and 30),
  booking_id uuid references public.bookings (id) on delete set null,
  created_at timestamptz not null default now(),
  check (referrer_phone <> friend_phone),
  -- A friend is somebody's friend once per business.
  unique (business_id, friend_phone)
);
alter table public.loyalty_uses add constraint loyalty_uses_referral foreign key (referral_id) references public.loyalty_referrals (id) on delete cascade;

create table public.loyalty_cards (
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  token text not null unique default replace(replace(encode(extensions.gen_random_bytes(9), 'base64'), '+', '-'), '/', '_'),
  -- What the card page shows: first name, card number, stamps, rewards waiting, thank-yous, the
  -- last visits (service and day). Never the number.
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (business_id, phone)
);

alter table public.loyalty_programs enable row level security;
alter table public.loyalty_uses enable row level security;
alter table public.loyalty_referrals enable row level security;
alter table public.loyalty_cards enable row level security;
revoke all on public.loyalty_programs, public.loyalty_uses, public.loyalty_referrals, public.loyalty_cards from anon, authenticated;

-- A reward as the owner sent it, checked and priced on the server (a service's price comes from the
-- business's own list). Null for null; raises on anything else.
create function private.clean_loyalty_reward(p_business uuid, p_reward jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  k text := p_reward ->> 'kind';
  svc record;
  n numeric;
begin
  if p_reward is null or jsonb_typeof(p_reward) = 'null' then
    return null;
  end if;
  if k = 'service' then
    select id, name, price_kobo into svc from public.business_services
    where id = (p_reward ->> 'service_id')::uuid and business_id = p_business and price_kobo is not null and price_kind <> 'ask';
    if svc.id is null then
      raise exception 'Pick one of your priced services' using errcode = 'check_violation';
    end if;
    return jsonb_build_object('kind', 'service', 'service_id', svc.id, 'name', svc.name, 'price_kobo', svc.price_kobo);
  elsif k = 'amount' then
    n := (p_reward ->> 'kobo')::numeric;
    if n is null or n < 10000 or n > 100000000 or n <> trunc(n) then
      raise exception 'Money off is ₦100 to ₦1,000,000' using errcode = 'check_violation';
    end if;
    return jsonb_build_object('kind', 'amount', 'kobo', n::int);
  elsif k = 'percent' then
    n := (p_reward ->> 'percent')::numeric;
    if n is null or n < 5 or n > 100 or n <> trunc(n) then
      raise exception 'Percent off is 5 to 100' using errcode = 'check_violation';
    end if;
    return jsonb_build_object('kind', 'percent', 'percent', n::int);
  end if;
  raise exception 'Unknown reward' using errcode = 'check_violation';
end;
$$;

-- Set up or change the card. Turning it on needs Tikka Plus; changing it applies from the next
-- visit (rewards already used are kept, lib/loyalty.ts). Owners only.
create function public.save_loyalty_program(p_business uuid, p_size int, p_half jsonb, p_full jsonb, p_friend jsonb, p_min_kobo int, p_count_past boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_half jsonb;
  v_full jsonb;
  v_friend jsonb;
  v_started timestamptz;
begin
  perform private.owner_or_raise(p_business);
  if not exists (select 1 from public.businesses where id = p_business and plus_until > now()) then
    return jsonb_build_object('kind', 'plus');
  end if;
  if p_size is null or p_size not between 4 and 10 then
    return jsonb_build_object('kind', 'bad_size');
  end if;
  if p_min_kobo is null or p_min_kobo < 0 or p_min_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_min');
  end if;
  begin
    v_half := private.clean_loyalty_reward(p_business, p_half);
    v_full := private.clean_loyalty_reward(p_business, p_full);
    v_friend := private.clean_loyalty_reward(p_business, p_friend);
  exception when check_violation then
    return jsonb_build_object('kind', 'bad_reward');
  end;
  if v_full is null then
    return jsonb_build_object('kind', 'bad_reward');
  end if;
  select started_at into v_started from public.loyalty_programs where business_id = p_business;
  v_started := coalesce(v_started, now());
  insert into public.loyalty_programs (business_id, is_on, size, half, full_reward, friend, min_kobo, count_past, started_at, count_from, updated_at)
  values (p_business, true, p_size, v_half, v_full, v_friend, p_min_kobo, coalesce(p_count_past, true), v_started,
          case when coalesce(p_count_past, true) then v_started - interval '6 months' else v_started end, now())
  on conflict (business_id) do update set
    is_on = true, size = excluded.size, half = excluded.half, full_reward = excluded.full_reward, friend = excluded.friend,
    min_kobo = excluded.min_kobo, count_past = excluded.count_past, count_from = excluded.count_from, updated_at = now();
  return jsonb_build_object('kind', 'saved');
end;
$$;

-- Pause it (cards stay; no new stamps) or turn it back on (needs Plus). Owners only.
create function public.set_loyalty_on(p_business uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_on and not exists (select 1 from public.businesses where id = p_business and plus_until > now()) then
    return false;
  end if;
  update public.loyalty_programs set is_on = p_on, updated_at = now() where business_id = p_business;
  return found;
end;
$$;

-- Everything the owner's server needs to work out the cards: the program, the rewards used, the
-- friends brought. Owners only.
create function public.get_loyalty(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.loyalty_programs;
begin
  perform private.owner_or_raise(p_business);
  select * into p from public.loyalty_programs where business_id = p_business;
  return jsonb_build_object(
    'program', case when p.business_id is null then null else jsonb_build_object(
      'on', p.is_on, 'size', p.size, 'half', p.half, 'full', p.full_reward, 'friend', p.friend,
      'min_kobo', p.min_kobo, 'count_past', p.count_past, 'started_at', p.started_at, 'count_from', p.count_from) end,
    'uses', coalesce((select jsonb_agg(jsonb_build_object('phone', u.phone, 'slot', u.slot, 'card', u.card_no, 'referral_id', u.referral_id,
                       'label', u.label, 'value_kobo', u.value_kobo, 'at', u.used_at) order by u.used_at)
                      from public.loyalty_uses u where u.business_id = p_business), '[]'::jsonb),
    'referrals', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'referrer', r.referrer_phone, 'friend', r.friend_phone,
                            'friend_name', r.friend_name, 'at', r.created_at) order by r.created_at)
                           from public.loyalty_referrals r where r.business_id = p_business), '[]'::jsonb),
    'tokens', coalesce((select jsonb_object_agg(c.phone, c.token) from public.loyalty_cards c where c.business_id = p_business), '{}'::jsonb));
end;
$$;

-- A reward used at Take payment. The owner's server checks it's waiting (lib/loyalty.ts); this keeps
-- each one to once. Owners only.
create function public.use_loyalty_reward(p_business uuid, p_phone text, p_slot text, p_card int, p_referral uuid, p_label text,
                                          p_value_kobo int, p_booking uuid default null, p_sale uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_slot not in ('half', 'full', 'friend') or char_length(coalesce(trim(p_label), '')) < 2
     or p_value_kobo is null or p_value_kobo < 0 or p_value_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad');
  end if;
  if not exists (select 1 from public.loyalty_programs where business_id = p_business) then
    return jsonb_build_object('kind', 'off');
  end if;
  if p_slot = 'friend' and not exists (select 1 from public.loyalty_referrals where id = p_referral and business_id = p_business and referrer_phone = p_phone) then
    return jsonb_build_object('kind', 'bad');
  end if;
  if p_booking is not null and not exists (select 1 from public.bookings where id = p_booking and business_id = p_business) then
    return jsonb_build_object('kind', 'bad');
  end if;
  if p_sale is not null and not exists (select 1 from public.sales where id = p_sale and business_id = p_business) then
    return jsonb_build_object('kind', 'bad');
  end if;
  begin
    insert into public.loyalty_uses (business_id, phone, slot, card_no, referral_id, label, value_kobo, booking_id, sale_id)
    values (p_business, p_phone, p_slot, case when p_slot = 'friend' then null else p_card end,
            case when p_slot = 'friend' then p_referral else null end, left(trim(p_label), 60), p_value_kobo, p_booking, p_sale);
  exception when unique_violation then
    return jsonb_build_object('kind', 'used');
  end;
  return jsonb_build_object('kind', 'saved');
end;
$$;

-- The cards the owner's server worked out: changed ones only. New customers get a token. Owners
-- only, and only while the card exists. Returns every token of the business, by number.
create function public.save_loyalty_cards(p_business uuid, p_cards jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c jsonb;
begin
  perform private.owner_or_raise(p_business);
  if not exists (select 1 from public.loyalty_programs where business_id = p_business) then
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(p_cards) = 'array' and jsonb_array_length(p_cards) <= 5000 then
    for c in select * from jsonb_array_elements(p_cards) loop
      continue when (c ->> 'phone') !~ '^\+[1-9][0-9]{7,14}$' or jsonb_typeof(c -> 'state') <> 'object' or octet_length((c -> 'state')::text) > 8000;
      insert into public.loyalty_cards (business_id, phone, state, updated_at)
      values (p_business, c ->> 'phone', c -> 'state', now())
      on conflict (business_id, phone) do update set state = excluded.state, updated_at = now();
    end loop;
  end if;
  return coalesce((select jsonb_object_agg(phone, token) from public.loyalty_cards where business_id = p_business), '{}'::jsonb);
end;
$$;

-- The card page (/l/[token]): the business's look and the saved card. Never the number. Server only.
create function public.loyalty_card_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business', jsonb_build_object('name', b.name, 'slug', b.slug, 'brand_color', b.brand_color, 'on_brand_color', b.on_brand_color, 'logo_path', b.logo_path),
    'program', jsonb_build_object('on', p.is_on and coalesce(b.plus_until > now(), false), 'size', p.size, 'half', p.half, 'full', p.full_reward, 'friend', p.friend, 'min_kobo', p.min_kobo),
    'state', c.state,
    'updated_at', c.updated_at)
  from public.loyalty_cards c
  join public.businesses b on b.id = c.business_id and not b.suspended
  join public.loyalty_programs p on p.business_id = c.business_id
  where c.token = p_token and char_length(p_token) between 8 and 40;
$$;

-- A friend booked through a customer's link (?ref=<card token>): recorded when they're new to the
-- business (no booking before this one, no sale, no Tikka) and not the customer themself. The thank-
-- you is earned only once they come in and pay (lib/loyalty.ts). Server only.
create function public.record_loyalty_referral(p_token text, p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  card public.loyalty_cards;
  bk record;
begin
  select * into card from public.loyalty_cards where token = p_token;
  if card.business_id is null then
    return jsonb_build_object('kind', 'no_card');
  end if;
  select id, business_id, phone, first_name, created_at into bk from public.bookings where id = p_booking;
  if bk.id is null or bk.business_id <> card.business_id or bk.phone is null or bk.created_at < now() - interval '1 hour' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if bk.phone = card.phone then
    return jsonb_build_object('kind', 'self');
  end if;
  if exists (select 1 from public.bookings where business_id = card.business_id and phone = bk.phone and id <> bk.id and created_at <= bk.created_at)
     or exists (select 1 from public.sales where business_id = card.business_id and phone = bk.phone)
     or exists (select 1 from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = card.business_id and c.phone = bk.phone) then
    return jsonb_build_object('kind', 'not_new');
  end if;
  insert into public.loyalty_referrals (business_id, referrer_phone, friend_phone, friend_name, booking_id)
  values (card.business_id, card.phone, bk.phone, left(coalesce(nullif(trim(bk.first_name), ''), 'A friend'), 30), bk.id)
  on conflict (business_id, friend_phone) do nothing;
  return jsonb_build_object('kind', case when found then 'saved' else 'already' end);
end;
$$;

revoke all on function private.clean_loyalty_reward(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.save_loyalty_program(uuid, int, jsonb, jsonb, jsonb, int, boolean), public.set_loyalty_on(uuid, boolean),
  public.get_loyalty(uuid), public.use_loyalty_reward(uuid, text, text, int, uuid, text, int, uuid, uuid),
  public.save_loyalty_cards(uuid, jsonb) from public, anon;
grant execute on function public.save_loyalty_program(uuid, int, jsonb, jsonb, jsonb, int, boolean), public.set_loyalty_on(uuid, boolean),
  public.get_loyalty(uuid), public.use_loyalty_reward(uuid, text, text, int, uuid, text, int, uuid, uuid),
  public.save_loyalty_cards(uuid, jsonb) to authenticated;
revoke all on function public.loyalty_card_page(text), public.record_loyalty_referral(text, uuid) from public, anon, authenticated;
grant execute on function public.loyalty_card_page(text), public.record_loyalty_referral(text, uuid) to service_role;

-- Forgetting a person (privacy requests) deletes their loyalty card, rewards used and friends too.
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
  with d as (delete from public.client_notes where phone = p_phone returning 1) select count(*) into n_notes from d;
  -- Pay links made for their number keep the amounts but lose the name and number.
  update public.pay_links set phone = null, customer_name = null, payer_email = null where phone = p_phone;

  counts := jsonb_build_object('claims', n_claims, 'reviews', n_reviews, 'leads', n_leads, 'claim_attempts', n_intents,
    'notify', n_notify, 'opt_outs', n_optouts, 'messages', n_messages + n_queue, 'feed_names', n_events,
    'waitlist', n_waitlist, 'sales', n_sales, 'client_notes', n_notes, 'bookings', n_bookings, 'forgiven', n_forgiven, 'loyalty_cards', n_loyalty);
  insert into public.privacy_requests (kind, phone_hint, counts, done_by) values ('deleted', private.phone_hint(p_phone), counts, auth.uid());
  return counts;
end;
$$;
