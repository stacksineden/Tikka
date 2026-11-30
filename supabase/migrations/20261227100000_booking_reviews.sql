-- Reviews from bookings (30 Nov 2026). Tikka is an everyday booking tool now, so a review can come
-- from a booking as well as from a Tikka. Rule 6 keeps its spirit: only someone who really came in
-- can review, once per visit, within 30 days. For a booking, "came in" is the business marking it
-- Arrived (directly, or by taking payment for it on Today). The customer reviews from their booking
-- pass (/bk/[token]); the view token is the secret, so only the server calls these functions.
-- A booking made with a Tikka is one visit: one review between the booking and its Tikka.

-- 1. A review belongs to a claim or to a booking, never both and never neither.
alter table public.reviews alter column claim_id drop not null;
alter table public.reviews alter column drop_id drop not null;
alter table public.reviews add column booking_id uuid unique references public.bookings (id) on delete cascade;
-- What they had, for the label under a booking review ("Soft glam"); a Tikka review uses its drop.
alter table public.reviews add column service_name text check (char_length(service_name) <= 120);
alter table public.reviews add constraint reviews_one_source check ((claim_id is null) <> (booking_id is null));

-- 2. One review per visit: a claim counts as reviewed when it, or a booking made with it, has one.
create function private.claim_reviewed(p_claim uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reviews where claim_id = p_claim)
      or exists (select 1 from public.reviews r join public.bookings b on b.id = r.booking_id where b.claim_id = p_claim);
$$;

-- A booking counts as reviewed when it has one, or when its Tikka does.
create function private.booking_reviewed(p_booking uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reviews where booking_id = p_booking)
      or exists (select 1 from public.bookings b join public.reviews r on r.claim_id = b.claim_id where b.id = p_booking and b.claim_id is not null);
$$;

-- When the booking's visit happened: the moment it was marked Arrived, else its start.
create function private.booking_visit_at(b public.bookings) returns timestamptz
language sql immutable set search_path = '' as $$
  select coalesce(b.marked_at, b.starts_at);
$$;

-- 3. The booking pass: whether this booking can be reviewed, and the review if there is one.
-- state: 'open' | 'not_visited' | 'reviewed' | 'closed'. Never the phone number.
create function public.booking_review_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state', case
      when private.booking_reviewed(bk.id) then 'reviewed'
      when bk.status <> 'arrived' then 'not_visited'
      when private.booking_visit_at(bk) < now() - interval '30 days' then 'closed'
      else 'open' end,
    'first_name', bk.first_name,
    'shown_name', private.shown_name(bk.first_name, l.wa_profile_name),
    'service', bk.service_name,
    'business_slug', b.slug,
    'review', (select jsonb_build_object('rating', rv.rating, 'body', rv.body, 'at', rv.created_at, 'status', rv.status)
               from public.reviews rv
               where rv.booking_id = bk.id or (bk.claim_id is not null and rv.claim_id = bk.claim_id)
               order by rv.created_at limit 1))
  from public.bookings bk
  join public.businesses b on b.id = bk.business_id
  left join public.leads l on l.id = bk.lead_id
  where bk.view_token = p_token;
$$;

-- 4. The customer reviews from their pass. Returns {kind: 'ok'} or
-- {kind: 'not_found' | 'not_visited' | 'reviewed' | 'closed' | 'invalid'}.
create function public.submit_booking_review(p_token text, p_rating int, p_body text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  bk public.bookings%rowtype;
  v_body text := nullif(regexp_replace(trim(coalesce(p_body, '')), '\s+', ' ', 'g'), '');
begin
  -- Locked, so two taps on "Send" make one review.
  select * into bk from public.bookings where view_token = p_token for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  -- Its Tikka too, so a review from the card and one from the pass can't both get in.
  if bk.claim_id is not null then
    perform 1 from public.claims where id = bk.claim_id for update;
  end if;
  if private.booking_reviewed(bk.id) then
    return jsonb_build_object('kind', 'reviewed');
  end if;
  if bk.status <> 'arrived' then
    return jsonb_build_object('kind', 'not_visited');
  end if;
  if private.booking_visit_at(bk) < now() - interval '30 days' then
    return jsonb_build_object('kind', 'closed');
  end if;
  if p_rating is null or p_rating not between 1 and 5 or char_length(coalesce(v_body, '')) > 140 then
    return jsonb_build_object('kind', 'invalid');
  end if;

  insert into public.reviews (booking_id, business_id, rating, body, display_name, service_name)
  values (bk.id, bk.business_id, p_rating, v_body,
          private.shown_name(bk.first_name, (select wa_profile_name from public.leads where id = bk.lead_id)),
          left(bk.service_name, 120));
  return jsonb_build_object('kind', 'ok');
end;
$$;

-- 5. The Tikka's own review page and submit_review() treat a Tikka already reviewed through its
-- booking as reviewed (same bodies as 20261023140000_reviews.sql and 20261024140000_review_page.sql).
create or replace function public.review_page(p_view_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state', case
      when private.claim_reviewed(c.id) then 'reviewed'
      when c.redeemed_at is null then 'not_redeemed'
      when c.redeemed_at < now() - interval '30 days' then 'closed'
      else 'open' end,
    'first_name', c.first_name,
    'shown_name', private.shown_name(c.first_name, l.wa_profile_name),
    'reward', coalesce(r.title, d.bounce_back ->> 'title'),
    'business_slug', b.slug,
    'review', (select jsonb_build_object('rating', rv.rating, 'body', rv.body, 'at', rv.created_at, 'status', rv.status)
               from public.reviews rv
               where rv.claim_id = c.id or rv.booking_id in (select id from public.bookings where claim_id = c.id)
               order by rv.created_at limit 1))
  from public.claims c
  join public.drops d on d.id = c.drop_id
  join public.businesses b on b.id = d.business_id
  left join public.leads l on l.id = c.lead_id
  left join public.cards k on k.id = c.card_id
  left join public.rewards r on r.id = k.reward_id
  where c.view_token = p_view_token;
$$;

create or replace function public.submit_review(p_view_token text, p_rating int, p_body text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cl public.claims%rowtype;
  d public.drops%rowtype;
  v_body text := nullif(regexp_replace(trim(coalesce(p_body, '')), '\s+', ' ', 'g'), '');
begin
  -- Locked, so two taps on "Send" make one review (and a review from its booking's pass waits).
  select * into cl from public.claims where view_token = p_view_token for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if private.claim_reviewed(cl.id) then
    return jsonb_build_object('kind', 'reviewed');
  end if;
  if cl.redeemed_at is null then
    return jsonb_build_object('kind', 'not_redeemed');
  end if;
  if cl.redeemed_at < now() - interval '30 days' then
    return jsonb_build_object('kind', 'closed');
  end if;
  if p_rating is null or p_rating not between 1 and 5 or char_length(coalesce(v_body, '')) > 140 then
    return jsonb_build_object('kind', 'invalid');
  end if;

  select * into d from public.drops where id = cl.drop_id;
  insert into public.reviews (claim_id, business_id, drop_id, rating, body, display_name)
  values (cl.id, d.business_id, d.id, p_rating, v_body,
          private.shown_name(cl.first_name, (select wa_profile_name from public.leads where id = cl.lead_id)));
  insert into public.events (drop_id, business_id, type, first_name)
  values (d.id, d.business_id, 'reviewed', cl.first_name);
  return jsonb_build_object('kind', 'ok');
end;
$$;

-- 6. Public reviews: a booking review is labelled with what they had, and says it came from a booking
-- (the claim page tags Tikka reviews "Used a Tikka"). One more column, so the function is replaced.
drop function public.get_business_reviews(uuid, int);
create function public.get_business_reviews(p_business uuid, p_page int default 0)
returns table (id uuid, display_name text, rating smallint, body text, drop_title text, created_at timestamptz, from_booking boolean)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.display_name, r.rating, r.body, coalesce(d.title, r.service_name), r.created_at, r.booking_id is not null
  from public.reviews r left join public.drops d on d.id = r.drop_id
  where r.business_id = p_business and r.status <> 'hidden'
  order by r.created_at desc
  limit 10 offset greatest(p_page, 0) * 10;
$$;
grant execute on function public.get_business_reviews(uuid, int) to anon, authenticated;

revoke all on function private.claim_reviewed(uuid), private.booking_reviewed(uuid), private.booking_visit_at(public.bookings) from public, anon, authenticated;
revoke all on function public.booking_review_page(text), public.submit_booking_review(text, int, text) from public, anon, authenticated;
grant execute on function public.booking_review_page(text), public.submit_booking_review(text, int, text) to service_role;
