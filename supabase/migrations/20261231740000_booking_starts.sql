-- Didn't finish booking (23 Dec 2026): a customer picked a service and a time, gave their name and
-- WhatsApp number, tapped Continue, then left. Until now only those who opened the payment were kept
-- (held bookings), so everyone who stopped on the last screen was lost. Free for every business.
--
-- * booking_starts: one row per number and business, their latest try. Written only by
--   record_booking_start() (server only, /api/book-v2/started, rate-limited). Not a lead, never in
--   the offers list (rule 12): the owner may message them about this booking only.
-- * It's "finished" once they have any booking made after it (private.booking_start_open()), or the
--   owner cleared their unpaid hold.
-- * my_booking_starts() (owner only) gives the last 7 days for Follow up and Things to do; people the
--   "Didn't finish paying" card already shows are left out. Send or Done is a follow_up_marks row of
--   the kind 'started' (ref: the start's id).
-- * booking_starts_to_alert() / booking_start_alert() / booking_start_alerted() (server only): one web
--   push to the owner's phones 30 minutes later, if they still haven't finished. Someone who copied the
--   account number has their own alert (transfers_to_nudge()).
-- * purge_booking_starts() (server only, the daily job) deletes them after 30 days.

create table public.booking_starts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  first_name text not null check (char_length(first_name) between 1 and 30),
  -- By name: services are saved afresh on every page save, so their ids change.
  service_name text not null check (char_length(service_name) between 1 and 80),
  starts_at timestamptz not null,
  started_at timestamptz not null default now(),
  alerted_at timestamptz,
  unique (business_id, phone)
);
create index booking_starts_recent on public.booking_starts (started_at);
create index booking_starts_phone on public.booking_starts (phone);
alter table public.booking_starts enable row level security;
revoke all on public.booking_starts from anon, authenticated;

alter table public.follow_up_marks drop constraint follow_up_marks_kind_check;
alter table public.follow_up_marks add constraint follow_up_marks_kind_check
  check (kind in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back', 'aftercare', 'started'));

create or replace function public.mark_follow_up(p_business uuid, p_phone text, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_kind not in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back', 'aftercare', 'started')
     or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.follow_up_marks (business_id, phone, kind, ref, skipped)
  values (p_business, p_phone, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, phone, kind, ref) do update set skipped = excluded.skipped and public.follow_up_marks.skipped, sent_at = now();
  return true;
end;
$$;

-- Their details step, saved (server only). Trying again the same day updates the row without a second
-- alert; a day later it counts as new. Answers whether it was kept.
create function public.record_booking_start(p_business uuid, p_service uuid, p_starts_at timestamptz, p_first_name text, p_phone text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  svc text;
  nm text := left(trim(coalesce(p_first_name, '')), 30);
begin
  if p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or nm = '' or p_starts_at is null
     or p_starts_at < now() - interval '1 hour' or p_starts_at > now() + interval '400 days' then
    return false;
  end if;
  select left(s.name, 80) into svc
  from public.business_services s join public.businesses b on b.id = s.business_id
  where s.id = p_service and s.business_id = p_business and not b.suspended;
  if svc is null then
    return false;
  end if;
  insert into public.booking_starts as x (business_id, phone, first_name, service_name, starts_at)
  values (p_business, p_phone, nm, svc, p_starts_at)
  on conflict (business_id, phone) do update
  set first_name = excluded.first_name, service_name = excluded.service_name, starts_at = excluded.starts_at,
      id = case when x.started_at < now() - interval '1 day' then gen_random_uuid() else x.id end,
      alerted_at = case when x.started_at < now() - interval '1 day' then null else x.alerted_at end,
      started_at = now();
  return true;
end;
$$;

-- Still unfinished: no booking of theirs made since, nothing being paid or checked right now, and the
-- owner hasn't cleared their unpaid hold.
create function private.booking_start_open(p_business uuid, p_phone text, p_since timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.bookings b
    where b.business_id = p_business and b.phone = p_phone and b.created_at >= p_since
      and (b.status <> 'held' or b.hold_expires_at > now() or b.transfer_sent_at is not null
           or b.transfer_received_kobo > 0 or b.unpaid_seen_at is not null));
$$;
revoke all on function private.booking_start_open(uuid, text, timestamptz) from public, anon, authenticated;

create function public.my_booking_starts(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'first_name', s.first_name, 'phone', s.phone, 'service', s.service_name,
                                        'starts_at', s.starts_at, 'started_at', s.started_at) order by s.started_at desc)
    from public.booking_starts s
    where s.business_id = p_business and s.started_at > now() - interval '7 days'
      -- A few minutes' grace: they may still be on the last screen.
      and s.started_at <= now() - interval '10 minutes'
      and private.booking_start_open(s.business_id, s.phone, s.started_at)
      -- "Didn't finish paying" shows these for 3 days.
      and not exists (
        select 1 from public.bookings b
        where b.business_id = s.business_id and b.phone = s.phone and b.status = 'held' and b.source = 'page'
          and b.created_at >= s.started_at and b.created_at > now() - interval '3 days')), '[]'::jsonb);
end;
$$;

create function public.booking_starts_to_alert() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(s.id order by s.started_at), '[]'::jsonb)
  from public.booking_starts s
  where s.alerted_at is null
    and s.started_at <= now() - interval '30 minutes' and s.started_at > now() - interval '1 day'
    and private.booking_start_open(s.business_id, s.phone, s.started_at)
    and not exists (
      select 1 from public.bookings b
      where b.business_id = s.business_id and b.phone = s.phone and b.created_at >= s.started_at and b.transfer_copied_at is not null);
$$;

create function public.booking_start_alerted(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.booking_starts set alerted_at = now() where id = p_id;
$$;

-- What the push says and the owner's phones: never the customer's number.
create function public.booking_start_alert(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business_name', z.name, 'first_name', s.first_name, 'service', s.service_name, 'starts_at', s.starts_at,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth))
      from public.push_subscriptions p
      join public.business_members m on m.business_id = p.business_id and m.user_id = p.user_id and m.role = 'owner'
      where p.business_id = s.business_id), '[]'::jsonb))
  from public.booking_starts s join public.businesses z on z.id = s.business_id
  where s.id = p_id;
$$;

create function public.purge_booking_starts() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  delete from public.booking_starts where started_at < now() - interval '30 days';
  get diagnostics n = row_count;
  -- Their marks hold the number too.
  delete from public.follow_up_marks where kind = 'started' and sent_at < now() - interval '30 days';
  return n;
end;
$$;

revoke all on function public.record_booking_start(uuid, uuid, timestamptz, text, text), public.booking_starts_to_alert(),
  public.booking_start_alerted(uuid), public.booking_start_alert(uuid), public.purge_booking_starts() from public, anon, authenticated;
grant execute on function public.record_booking_start(uuid, uuid, timestamptz, text, text), public.booking_starts_to_alert(),
  public.booking_start_alerted(uuid), public.booking_start_alert(uuid), public.purge_booking_starts() to service_role;
revoke all on function public.my_booking_starts(uuid) from public, anon;
grant execute on function public.my_booking_starts(uuid) to authenticated;

-- Privacy requests: what Tikka holds for a number, and deleting it, cover these too.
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
      from public.booking_starts s join public.businesses z on z.id = s.business_id where s.phone = p_phone), '[]')
  );
  insert into public.privacy_requests (kind, phone_hint, counts, done_by)
  values ('lookup', private.phone_hint(p_phone),
          jsonb_build_object('claims', jsonb_array_length(result -> 'claims'), 'leads', jsonb_array_length(result -> 'businesses_with_lead'),
                             'notify', jsonb_array_length(result -> 'notify'), 'messages', result -> 'messages',
                             'bookings', jsonb_array_length(result -> 'bookings'), 'payments', jsonb_array_length(result -> 'payments'),
                             'waitlist', jsonb_array_length(result -> 'waitlist'),
                             'sales', jsonb_array_length(result -> 'sales'),
                             'client_notes', jsonb_array_length(result -> 'client_notes'),
                             'booking_starts', jsonb_array_length(result -> 'booking_starts')),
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
  -- Pay links made for their number keep the amounts but lose the name and number.
  update public.pay_links set phone = null, customer_name = null, payer_email = null where phone = p_phone;

  counts := jsonb_build_object('claims', n_claims, 'reviews', n_reviews, 'leads', n_leads, 'claim_attempts', n_intents,
    'notify', n_notify, 'opt_outs', n_optouts, 'messages', n_messages + n_queue, 'feed_names', n_events,
    'waitlist', n_waitlist, 'sales', n_sales, 'client_notes', n_notes, 'bookings', n_bookings, 'forgiven', n_forgiven,
    'loyalty_cards', n_loyalty, 'past_visits', n_past, 'booking_starts', n_starts);
  insert into public.privacy_requests (kind, phone_hint, counts, done_by) values ('deleted', private.phone_hint(p_phone), counts, auth.uid());
  return counts;
end;
$$;
