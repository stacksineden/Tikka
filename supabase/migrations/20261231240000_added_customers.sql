-- Customers the business adds, and their past visits (10 Dec 2026). A business had customers before
-- Tikka: the owner adds them by name and WhatsApp number ("Add a customer"), and adds visits that
-- happened before Tikka recorded them ("Add a past visit"), on any customer's page. A past visit
-- counts in the client book like any visit (visits, spent, stage) and for the loyalty card (the
-- same rules: counted from the card's start, 6 months back if the owner chose; one stamp per day;
-- the minimum spend needs an amount), but never in Money: that money came in before Tikka.
--
-- The client book is still worked out each time (lib/clients.ts buildClients). An added customer is
-- a client_notes row with added_at (the saved name is the name); past visits have their own table.
-- Personal data: owners only (rule 4), through the functions below; forgetting the person deletes it.

alter table public.client_notes add column added_at timestamptz;

create table public.past_visits (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  visited_on date not null,
  title text not null check (char_length(title) between 2 and 60),
  paid_kobo int check (paid_kobo between 0 and 1000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One past visit per customer per day (the loyalty card stamps once a day anyway).
  unique (business_id, phone, visited_on)
);
create index past_visits_phone on public.past_visits (phone);

alter table public.past_visits enable row level security;
revoke all on public.past_visits from anon, authenticated;

-- Every note the owner keeps, by number, now with when the owner added the customer.
create or replace function public.get_client_notes(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_object_agg(n.phone, jsonb_strip_nulls(jsonb_build_object('notes', n.notes, 'birthday', n.birthday, 'name', n.name, 'added_at', n.added_at)))
    from public.client_notes n where n.business_id = p_business), '{}'::jsonb);
end;
$$;

-- Whether this number is already one of the business's customers (anything Tikka holds for it there).
create function private.is_customer(p_business uuid, p_phone text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings where business_id = p_business and phone = p_phone)
      or exists (select 1 from public.sales where business_id = p_business and phone = p_phone)
      or exists (select 1 from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = p_business and c.phone = p_phone)
      or exists (select 1 from public.client_notes where business_id = p_business and phone = p_phone and (added_at is not null or name is not null))
      or exists (select 1 from public.past_visits where business_id = p_business and phone = p_phone);
$$;
revoke all on function private.is_customer(uuid, text) from public, anon, authenticated;

-- "Add a customer": a name and a WhatsApp number. A number that's already a customer answers
-- 'exists' (the owner opens them, or changes their name there); nothing is overwritten.
create function public.add_client(p_business uuid, p_phone text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 30);
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' or char_length(v_name) < 2 then
    return jsonb_build_object('kind', 'bad');
  end if;
  if private.is_customer(p_business, p_phone) then
    return jsonb_build_object('kind', 'exists');
  end if;
  if (select count(*) from public.client_notes where business_id = p_business and added_at is not null) >= 5000 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  -- A row with only notes or a birthday (kept from before) gets the name and the date.
  insert into public.client_notes (business_id, phone, name, added_at) values (p_business, p_phone, v_name, now())
  on conflict (business_id, phone) do update set name = excluded.name, added_at = excluded.added_at, updated_at = now();
  return jsonb_build_object('kind', 'added');
end;
$$;

-- The name for this number; empty goes back to the name from their first visit. A customer the
-- owner added has no other name, so theirs can be changed but never cleared.
create or replace function public.save_client_name(p_business uuid, p_phone text, p_name text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := nullif(left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 30), '');
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Use the number in international format' using errcode = 'check_violation';
  end if;
  if v_name is not null and char_length(v_name) < 2 then
    raise exception 'Type at least 2 letters' using errcode = 'check_violation';
  end if;
  if v_name is null then
    delete from public.client_notes where business_id = p_business and phone = p_phone and notes is null and birthday is null and added_at is null;
    update public.client_notes set name = null, updated_at = now() where business_id = p_business and phone = p_phone and added_at is null;
    return true;
  end if;
  insert into public.client_notes (business_id, phone, name) values (p_business, p_phone, v_name)
  on conflict (business_id, phone) do update set name = excluded.name, updated_at = now();
  return true;
end;
$$;

-- Every past visit the owner added: [{id, phone, day, title, paid_kobo, created_at}].
create function public.get_past_visits(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', v.id, 'phone', v.phone, 'day', v.visited_on, 'title', v.title, 'paid_kobo', v.paid_kobo, 'created_at', v.created_at)
                     order by v.visited_on desc)
    from public.past_visits v where v.business_id = p_business), '[]'::jsonb);
end;
$$;

-- What's wrong with a past visit, or null: a day not in the future (WAT) and within 10 years, a name
-- for what they had, and an amount (optional) from ₦0 to ₦10,000,000.
create function private.past_visit_problem(p_day date, p_title text, p_paid_kobo int) returns text
language sql stable set search_path = '' as $$
  select case
    when p_day is null or p_day > (now() at time zone 'Africa/Lagos')::date or p_day < (now() at time zone 'Africa/Lagos')::date - interval '10 years' then 'bad_day'
    when char_length(trim(coalesce(p_title, ''))) < 2 then 'bad'
    when p_paid_kobo is not null and (p_paid_kobo < 0 or p_paid_kobo > 1000000000) then 'bad'
  end;
$$;
revoke all on function private.past_visit_problem(date, text, int) from public, anon, authenticated;

-- "Add a past visit": one per customer per day, at most 200 per customer.
create function public.add_past_visit(p_business uuid, p_phone text, p_day date, p_title text, p_paid_kobo int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_problem text := private.past_visit_problem(p_day, p_title, p_paid_kobo);
  v_id uuid;
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if v_problem is not null then
    return jsonb_build_object('kind', v_problem);
  end if;
  if (select count(*) from public.past_visits where business_id = p_business and phone = p_phone) >= 200 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  insert into public.past_visits (business_id, phone, visited_on, title, paid_kobo)
  values (p_business, p_phone, p_day, left(regexp_replace(trim(p_title), '\s+', ' ', 'g'), 60), p_paid_kobo)
  on conflict (business_id, phone, visited_on) do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('kind', 'same_day');
  end if;
  return jsonb_build_object('kind', 'saved', 'id', v_id);
end;
$$;

-- Change a past visit the owner added (never a booking, sale or Tikka).
create function public.edit_past_visit(p_business uuid, p_id uuid, p_day date, p_title text, p_paid_kobo int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_problem text := private.past_visit_problem(p_day, p_title, p_paid_kobo);
begin
  perform private.owner_or_raise(p_business);
  if v_problem is not null then
    return jsonb_build_object('kind', v_problem);
  end if;
  begin
    update public.past_visits
    set visited_on = p_day, title = left(regexp_replace(trim(p_title), '\s+', ' ', 'g'), 60), paid_kobo = p_paid_kobo, updated_at = now()
    where id = p_id and business_id = p_business;
  exception when unique_violation then
    return jsonb_build_object('kind', 'same_day');
  end;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  return jsonb_build_object('kind', 'saved');
end;
$$;

create function public.remove_past_visit(p_business uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  delete from public.past_visits where id = p_id and business_id = p_business;
  return found;
end;
$$;

revoke all on function public.add_client(uuid, text, text), public.get_past_visits(uuid),
  public.add_past_visit(uuid, text, date, text, int), public.edit_past_visit(uuid, uuid, date, text, int),
  public.remove_past_visit(uuid, uuid) from public, anon;
grant execute on function public.add_client(uuid, text, text), public.get_past_visits(uuid),
  public.add_past_visit(uuid, text, date, text, int), public.edit_past_visit(uuid, uuid, date, text, int),
  public.remove_past_visit(uuid, uuid) to authenticated;

-- A friend is new to the business only if the business never had them: no booking before this one,
-- no sale, no Tikka, and (now) not a customer the owner added or gave past visits.
create or replace function public.record_loyalty_referral(p_token text, p_booking uuid) returns jsonb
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
     or exists (select 1 from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = card.business_id and c.phone = bk.phone)
     or exists (select 1 from public.client_notes where business_id = card.business_id and phone = bk.phone and added_at is not null)
     or exists (select 1 from public.past_visits where business_id = card.business_id and phone = bk.phone) then
    return jsonb_build_object('kind', 'not_new');
  end if;
  insert into public.loyalty_referrals (business_id, referrer_phone, friend_phone, friend_name, booking_id)
  values (card.business_id, card.phone, bk.phone, left(coalesce(nullif(trim(bk.first_name), ''), 'A friend'), 30), bk.id)
  on conflict (business_id, friend_phone) do nothing;
  return jsonb_build_object('kind', case when found then 'saved' else 'already' end);
end;
$$;
revoke all on function public.record_loyalty_referral(text, uuid) from public, anon, authenticated;
grant execute on function public.record_loyalty_referral(text, uuid) to service_role;

-- Forgetting a person (privacy requests) deletes their past visits too (same as before, plus 'past_visits').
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
