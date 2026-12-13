-- The second visit, phase 2: Follow up (13 Dec 2026). One screen with every customer worth a message
-- today and why: they claimed a Tikka today, it runs out tomorrow, their next-visit reward is waiting,
-- they're due back, a friend they sent came in, a review to ask for, a loyalty card not sent yet, or
-- they haven't been back in a while (with a comeback offer). Messages go from the owner's own WhatsApp,
-- one tap each, so Tikka can't see them go: tapping Send (or Done) records it here, and that row
-- leaves the list. Owners only (rule 4: numbers reach owners, never staff).
--
--   * follow_up_marks: who was messaged (or skipped) for what. "4 of 11 came back" counts the
--     comeback messages whose customer came in afterwards.
--   * follow_up_settings: the comeback offer in the owner's words ("a free ₦3,000 add-on").
--   * service_rebook: how long after each service a customer is due back (0: never, for bridal and
--     events). Without a row, Tikka goes by the service's name and the trade (lib/next-visit.ts).
--   * The 6pm push: "Follow up: 3 messages to send", opening the screen. Its own switch per phone
--     (remind_follow_up, on by default), once per business per day, only when there's something.

create table public.follow_up_marks (
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  kind text not null check (kind in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back')),
  -- What it was about: the Tikka, the booking, the visit's day, the friend, the month.
  ref text not null check (char_length(ref) between 1 and 80),
  skipped boolean not null default false,
  sent_at timestamptz not null default now(),
  primary key (business_id, phone, kind, ref)
);
create index follow_up_marks_recent on public.follow_up_marks (business_id, sent_at);

create table public.follow_up_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  back_offer text check (back_offer is null or char_length(back_offer) between 3 and 60),
  updated_at timestamptz not null default now()
);

create table public.service_rebook (
  service_id uuid primary key references public.business_services (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  days int not null check (days between 0 and 365)
);

alter table public.follow_up_marks enable row level security;
alter table public.follow_up_settings enable row level security;
alter table public.service_rebook enable row level security;
revoke all on public.follow_up_marks, public.follow_up_settings, public.service_rebook from anon, authenticated;

-- Sent (or Done without sending): the row leaves the list. Owner only.
create function public.mark_follow_up(p_business uuid, p_phone text, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_kind not in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back')
     or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.follow_up_marks (business_id, phone, kind, ref, skipped)
  values (p_business, p_phone, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, phone, kind, ref) do update set skipped = excluded.skipped and public.follow_up_marks.skipped, sent_at = now();
  return true;
end;
$$;

-- Undo: it comes back on the list.
create function public.unmark_follow_up(p_business uuid, p_phone text, p_kind text, p_ref text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  delete from public.follow_up_marks where business_id = p_business and phone = p_phone and kind = p_kind and ref = p_ref;
  return found;
end;
$$;

-- The comeback offer, in the owner's words; empty goes back to the default for their trade.
create function public.set_back_offer(p_business uuid, p_offer text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v text := nullif(btrim(regexp_replace(coalesce(p_offer, ''), '\s+', ' ', 'g')), '');
begin
  perform private.owner_or_raise(p_business);
  if v is not null and char_length(v) not between 3 and 60 then
    return false;
  end if;
  insert into public.follow_up_settings (business_id, back_offer) values (p_business, v)
  on conflict (business_id) do update set back_offer = excluded.back_offer, updated_at = now();
  return true;
end;
$$;

-- How long after this service they're due back (0: never); null goes back to Tikka's guess.
create function public.set_rebook_days(p_business uuid, p_service uuid, p_days int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if not exists (select 1 from public.business_services where id = p_service and business_id = p_business) then
    return false;
  end if;
  if p_days is null then
    delete from public.service_rebook where service_id = p_service;
    return true;
  end if;
  if p_days not between 0 and 365 then
    return false;
  end if;
  insert into public.service_rebook (service_id, business_id, days) values (p_service, p_business, p_days)
  on conflict (service_id) do update set days = excluded.days;
  return true;
end;
$$;

-- What the screen needs beyond the client book: the marks (last 400 days), next-visit Tikkas still
-- to use (they aren't drop leads), the comeback offer and each service's gap. Owner only.
create function public.follow_up_data(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return jsonb_build_object(
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object('phone', m.phone, 'kind', m.kind, 'ref', m.ref, 'skipped', m.skipped, 'at', m.sent_at))
      from public.follow_up_marks m where m.business_id = p_business and m.sent_at > now() - interval '400 days'), '[]'::jsonb),
    'next_visits', coalesce((
      select jsonb_agg(jsonb_build_object('claim_id', c.id, 'phone', c.phone, 'first_name', c.first_name, 'title', d.bounce_back ->> 'title',
               'issued_at', c.claimed_at, 'expires_at', c.expires_at, 'token', c.view_token,
               'booked', exists (select 1 from public.bookings k where k.claim_id = c.id and k.status in ('booked', 'held', 'arrived'))))
      from public.claims c join public.drops d on d.id = c.drop_id
      where d.business_id = p_business and c.kind = 'bounce_back' and c.redeemed_at is null and c.expires_at > now()), '[]'::jsonb),
    'back_offer', (select back_offer from public.follow_up_settings where business_id = p_business),
    'rebook', coalesce((select jsonb_object_agg(r.service_id, r.days) from public.service_rebook r where r.business_id = p_business), '{}'::jsonb));
end;
$$;

revoke all on function public.mark_follow_up(uuid, text, text, text, boolean), public.unmark_follow_up(uuid, text, text, text),
  public.set_back_offer(uuid, text), public.set_rebook_days(uuid, uuid, int), public.follow_up_data(uuid) from public, anon;
grant execute on function public.mark_follow_up(uuid, text, text, text, boolean), public.unmark_follow_up(uuid, text, text, text),
  public.set_back_offer(uuid, text), public.set_rebook_days(uuid, uuid, int), public.follow_up_data(uuid) to authenticated;

/* ------------------------------------------------------------------ the 6pm push */

alter table public.push_subscriptions add column remind_follow_up boolean not null default true;

create table public.follow_up_nudges_sent (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (business_id, day)
);
alter table public.follow_up_nudges_sent enable row level security;
revoke all on public.follow_up_nudges_sent from anon, authenticated;

create function public.set_follow_up_nudge(p_endpoint text, p_on boolean) returns boolean
language sql security definer set search_path = '' as $$
  with changed as (
    update public.push_subscriptions s set remind_follow_up = coalesce(p_on, true)
    where s.endpoint = p_endpoint and s.user_id = auth.uid()
      and exists (select 1 from public.business_members m where m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner')
    returning 1)
  select exists (select 1 from changed);
$$;

create function public.follow_up_nudge_on(p_endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select remind_follow_up from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()), false);
$$;

revoke all on function public.set_follow_up_nudge(text, boolean), public.follow_up_nudge_on(text) from public, anon;
grant execute on function public.set_follow_up_nudge(text, boolean), public.follow_up_nudge_on(text) to authenticated;

-- The 6pm send. Server only. Per business with an owner's phone that has it on: first names of the
-- people waiting for the quick ones the database can see by itself (claimed a Tikka today, a Tikka
-- that runs out tomorrow, a next-visit reward waiting a week with no booking), not already marked.
-- The screen has more (due back, reviews, loyalty cards); the push only says there's something.
-- Never a number. Not for suspended or demo businesses.
create function public.follow_up_nudges(p_again boolean default false) returns table (business_id uuid, business_name text, day date, names text[], subscriptions jsonb)
language sql stable security definer set search_path = '' as $$
  with d as (
    select (now() at time zone 'Africa/Lagos')::date d,
           ((now() at time zone 'Africa/Lagos')::date::timestamp at time zone 'Africa/Lagos') day_start
  ),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
    where s.remind_follow_up
    group by s.business_id
  ),
  waiting as (
    select dr.business_id, c.phone, c.first_name, c.claimed_at
    from public.claims c join public.drops dr on dr.id = c.drop_id cross join d
    where c.redeemed_at is null and c.expires_at > now() and (
      (c.kind = 'drop' and c.claimed_at >= d.day_start
        and not exists (select 1 from public.follow_up_marks m where m.business_id = dr.business_id and m.phone = c.phone and m.kind = 'claimed' and m.ref = c.id::text))
      or (c.expires_at < d.day_start + interval '2 days' and c.expires_at >= d.day_start + interval '1 day'
        and not exists (select 1 from public.follow_up_marks m where m.business_id = dr.business_id and m.phone = c.phone and m.kind = 'expiring' and m.ref = c.id::text))
      or (c.kind = 'bounce_back' and c.claimed_at < now() - interval '7 days'
        and not exists (select 1 from public.bookings k where k.claim_id = c.id and k.status in ('booked', 'held', 'arrived'))
        and not exists (select 1 from public.follow_up_marks m where m.business_id = dr.business_id and m.phone = c.phone and m.kind = 'next_visit' and m.ref = c.id::text)))
  ),
  per as (
    select w.business_id, array_agg(w.first_name order by w.claimed_at desc) names
    from (select distinct on (business_id, phone) * from waiting order by business_id, phone, claimed_at desc) w
    group by w.business_id
  )
  select b.id, b.name, d.d, per.names, p.subs
  from phones p
  join per on per.business_id = p.business_id
  join public.businesses b on b.id = p.business_id and not b.suspended and not b.is_demo
  cross join d
  where coalesce(p_again, false)
     or not exists (select 1 from public.follow_up_nudges_sent r where r.business_id = b.id and r.day = d.d);
$$;

create function public.follow_up_nudge_sent(p_business uuid, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into public.follow_up_nudges_sent (business_id, day) values (p_business, p_day) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.follow_up_nudges(boolean), public.follow_up_nudge_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.follow_up_nudges(boolean), public.follow_up_nudge_sent(uuid, date) to service_role;

-- Forgetting a person (privacy requests) also deletes who they were messaged by on Follow up.
-- Everything else as in 20261231240000_added_customers.sql.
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
