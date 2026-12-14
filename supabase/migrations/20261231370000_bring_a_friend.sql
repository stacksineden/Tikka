-- The second visit, phase 3: Bring a friend (13 Dec 2026). Tikka Plus. A customer who came in shares
-- their link; a friend who's new to the business books through it and gets a reward for sure (the
-- welcome), and the customer gets a thank-you once the friend comes in and pays. It has its own switch
-- and page (/app/friends), apart from the loyalty card; nothing is on until the owner taps Turn on.
--
--   * friend_programs: the welcome and the thank-you (the loyalty card's reward kinds) and the switch.
--     A loyalty card that had a thank-you for friends carries it over, switched on as it was; its
--     welcome waits for the owner (null until they add one).
--   * friend_links: each customer's own link token (usetikka.com/<page>?ref=<token>); made the first
--     time it's needed, only for someone who came in. The loyalty card's token still works as a link.
--   * Friends brought are still loyalty_referrals (one per friend number per business); rewards used
--     are still loyalty_uses: 'friend' is the customer's thank-you, 'welcome' is the friend's own.

create table public.friend_programs (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  is_on boolean not null default false,
  welcome jsonb,
  thanks jsonb not null,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.friend_links (
  business_id uuid not null references public.businesses (id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  token text not null unique check (token ~ '^[A-Za-z0-9]{12}$'),
  created_at timestamptz not null default now(),
  primary key (business_id, phone)
);

alter table public.friend_programs enable row level security;
alter table public.friend_links enable row level security;
revoke all on public.friend_programs, public.friend_links from anon, authenticated;

-- The loyalty card's thank-you for friends moves here.
insert into public.friend_programs (business_id, is_on, welcome, thanks, started_at)
select business_id, is_on, null, friend, started_at from public.loyalty_programs where friend is not null
on conflict (business_id) do nothing;

-- The friend's own reward is a reward used too.
alter table public.loyalty_uses drop constraint loyalty_uses_slot_check;
alter table public.loyalty_uses add constraint loyalty_uses_slot_check check (slot in ('half', 'full', 'friend', 'welcome'));
alter table public.loyalty_uses drop constraint loyalty_uses_check;
alter table public.loyalty_uses add constraint loyalty_uses_check check ((slot in ('friend', 'welcome')) = (referral_id is not null));
alter table public.loyalty_uses drop constraint loyalty_uses_check1;
alter table public.loyalty_uses add constraint loyalty_uses_check1 check ((slot in ('friend', 'welcome')) = (card_no is null));
drop index public.loyalty_uses_once;
create unique index loyalty_uses_once on public.loyalty_uses (business_id, phone, slot, card_no) where slot in ('half', 'full');
create unique index loyalty_uses_welcome_once on public.loyalty_uses (referral_id) where slot = 'welcome';

/* ------------------------------------------------------------------ helpers */

-- Came in: a Tikka used, a booking marked Arrived, a sale, or a past visit the owner added.
create function private.came_in(p_business uuid, p_phone text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = p_business and c.phone = p_phone and c.redeemed_at is not null)
      or exists (select 1 from public.bookings where business_id = p_business and phone = p_phone and status = 'arrived')
      or exists (select 1 from public.sales where business_id = p_business and phone = p_phone)
      or exists (select 1 from public.past_visits where business_id = p_business and phone = p_phone);
$$;

-- Live: switched on, with Tikka Plus.
create function private.friend_live(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friend_programs f join public.businesses b on b.id = f.business_id
                 where f.business_id = p_business and f.is_on and f.welcome is not null and coalesce(b.plus_until > now(), false) and not b.suspended);
$$;

-- Their link token, made the first time (only for someone who came in); null otherwise.
create function private.friend_token(p_business uuid, p_phone text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t text;
begin
  select token into t from public.friend_links where business_id = p_business and phone = p_phone;
  if t is not null then
    return t;
  end if;
  if p_phone is null or not private.came_in(p_business, p_phone) then
    return null;
  end if;
  loop
    t := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', 1 + floor(private.crypto_random() * 57)::int, 1), '') from generate_series(1, 12));
    begin
      insert into public.friend_links (business_id, phone, token) values (p_business, p_phone, t);
      return t;
    exception when unique_violation then
      select token into t from public.friend_links where business_id = p_business and phone = p_phone;
      if t is not null then
        return t;
      end if;
    end;
  end loop;
end;
$$;

-- A customer's first name as the business knows them (never the number).
create function private.first_name_for(p_business uuid, p_phone text) returns text
language sql stable security definer set search_path = '' as $$
  select split_part(trim(coalesce(
    (select name from public.client_notes where business_id = p_business and phone = p_phone and name is not null),
    (select first_name from public.bookings where business_id = p_business and phone = p_phone and coalesce(trim(first_name), '') <> '' order by created_at limit 1),
    (select c.first_name from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = p_business and c.phone = p_phone order by c.claimed_at limit 1),
    (select name from public.sales where business_id = p_business and phone = p_phone and coalesce(trim(name), '') <> '' order by created_at limit 1),
    'A friend')), ' ', 1);
$$;

revoke all on function private.came_in(uuid, text), private.friend_live(uuid), private.friend_token(uuid, text), private.first_name_for(uuid, text) from public, anon, authenticated;

/* ------------------------------------------------------------------ the owner */

-- Set it up or change it: what the friend gets and the thank-you (both needed), and on or off.
-- Turning it on needs Tikka Plus. Owners only.
create function public.save_friend_program(p_business uuid, p_welcome jsonb, p_thanks jsonb, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_welcome jsonb;
  v_thanks jsonb;
begin
  perform private.owner_or_raise(p_business);
  if not exists (select 1 from public.businesses where id = p_business and plus_until > now()) then
    return jsonb_build_object('kind', 'plus');
  end if;
  begin
    v_welcome := private.clean_loyalty_reward(p_business, p_welcome);
    v_thanks := private.clean_loyalty_reward(p_business, p_thanks);
  exception when check_violation then
    return jsonb_build_object('kind', 'bad_reward');
  end;
  if v_welcome is null or v_thanks is null then
    return jsonb_build_object('kind', 'bad_reward');
  end if;
  insert into public.friend_programs (business_id, is_on, welcome, thanks)
  values (p_business, coalesce(p_on, false), v_welcome, v_thanks)
  on conflict (business_id) do update set is_on = coalesce(p_on, public.friend_programs.is_on), welcome = excluded.welcome, thanks = excluded.thanks, updated_at = now();
  return jsonb_build_object('kind', 'saved');
end;
$$;

-- Pause (links stay, rewards already earned stay usable) or turn back on (needs Plus and a welcome).
create function public.set_friend_on(p_business uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_on and not exists (select 1 from public.businesses where id = p_business and plus_until > now()) then
    return false;
  end if;
  update public.friend_programs set is_on = coalesce(p_on, false), updated_at = now() where business_id = p_business and (not p_on or welcome is not null);
  return found;
end;
$$;

-- The program (null before it's set up). Owners only.
create function public.get_friend_program(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return (select jsonb_build_object('on', f.is_on, 'welcome', f.welcome, 'thanks', f.thanks, 'started_at', f.started_at)
          from public.friend_programs f where f.business_id = p_business);
end;
$$;

-- A customer's link, for the owner to send from their own WhatsApp: only for someone who came in.
create function public.friend_link(p_business uuid, p_phone text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return null;
  end if;
  return private.friend_token(p_business, p_phone);
end;
$$;

-- Every link made, by number (the owner's list shows who's had theirs).
create function public.friend_links_of(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_object_agg(phone, token) from public.friend_links where business_id = p_business), '{}'::jsonb);
end;
$$;

revoke all on function public.save_friend_program(uuid, jsonb, jsonb, boolean), public.set_friend_on(uuid, boolean), public.get_friend_program(uuid),
  public.friend_link(uuid, text), public.friend_links_of(uuid) from public, anon;
grant execute on function public.save_friend_program(uuid, jsonb, jsonb, boolean), public.set_friend_on(uuid, boolean), public.get_friend_program(uuid),
  public.friend_link(uuid, text), public.friend_links_of(uuid) to authenticated;

/* ------------------------------------------------------------------ rewards used */

-- As before, plus 'welcome' (the friend's own reward, by the referral that brought them), and it no
-- longer needs a loyalty card: friend rewards belong to Bring a friend.
create or replace function public.use_loyalty_reward(p_business uuid, p_phone text, p_slot text, p_card int, p_referral uuid, p_label text,
                                          p_value_kobo int, p_booking uuid default null, p_sale uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  friendish boolean := p_slot in ('friend', 'welcome');
begin
  perform private.owner_or_raise(p_business);
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_slot not in ('half', 'full', 'friend', 'welcome') or char_length(coalesce(trim(p_label), '')) < 2
     or p_value_kobo is null or p_value_kobo < 0 or p_value_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad');
  end if;
  if friendish then
    if not exists (select 1 from public.friend_programs where business_id = p_business)
       and not exists (select 1 from public.loyalty_programs where business_id = p_business) then
      return jsonb_build_object('kind', 'off');
    end if;
  elsif not exists (select 1 from public.loyalty_programs where business_id = p_business) then
    return jsonb_build_object('kind', 'off');
  end if;
  if p_slot = 'friend' and not exists (select 1 from public.loyalty_referrals where id = p_referral and business_id = p_business and referrer_phone = p_phone) then
    return jsonb_build_object('kind', 'bad');
  end if;
  if p_slot = 'welcome' and not exists (select 1 from public.loyalty_referrals where id = p_referral and business_id = p_business and friend_phone = p_phone) then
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
    values (p_business, p_phone, p_slot, case when friendish then null else p_card end,
            case when friendish then p_referral else null end, left(trim(p_label), 60), p_value_kobo, p_booking, p_sale);
  exception when unique_violation then
    return jsonb_build_object('kind', 'used');
  end;
  return jsonb_build_object('kind', 'saved');
end;
$$;

/* ------------------------------------------------------------------ the friend's side */

-- A friend booked through a link (?ref=<token>: a Bring a friend link, or a loyalty card's token):
-- recorded when they're new to the business and not the customer themself, and only if the customer
-- came in. Server only.
create or replace function public.record_loyalty_referral(p_token text, p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
  v_phone text;
  bk record;
begin
  select business_id, phone into v_business, v_phone from public.friend_links where token = p_token;
  if v_business is null then
    select business_id, phone into v_business, v_phone from public.loyalty_cards where token = p_token;
  end if;
  if v_business is null then
    return jsonb_build_object('kind', 'no_card');
  end if;
  select id, business_id, phone, first_name, created_at into bk from public.bookings where id = p_booking;
  if bk.id is null or bk.business_id <> v_business or bk.phone is null or bk.created_at < now() - interval '1 hour' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if bk.phone = v_phone then
    return jsonb_build_object('kind', 'self');
  end if;
  if not private.came_in(v_business, v_phone) then
    return jsonb_build_object('kind', 'not_customer');
  end if;
  if exists (select 1 from public.bookings where business_id = v_business and phone = bk.phone and id <> bk.id and created_at <= bk.created_at)
     or exists (select 1 from public.sales where business_id = v_business and phone = bk.phone)
     or exists (select 1 from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = v_business and c.phone = bk.phone)
     or exists (select 1 from public.client_notes where business_id = v_business and phone = bk.phone and added_at is not null)
     or exists (select 1 from public.past_visits where business_id = v_business and phone = bk.phone) then
    return jsonb_build_object('kind', 'not_new');
  end if;
  insert into public.loyalty_referrals (business_id, referrer_phone, friend_phone, friend_name, booking_id)
  values (v_business, v_phone, bk.phone, left(coalesce(nullif(trim(bk.first_name), ''), 'A friend'), 30), bk.id)
  on conflict (business_id, friend_phone) do nothing;
  return jsonb_build_object('kind', case when found then 'saved' else 'already' end);
end;
$$;

-- What a friend opening a link sees: who sent them and what they get. Never a number. Server only.
create function public.friend_invite(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_business uuid;
  v_phone text;
  f public.friend_programs%rowtype;
begin
  if p_token is null or char_length(p_token) not between 8 and 40 then
    return null;
  end if;
  select business_id, phone into v_business, v_phone from public.friend_links where token = p_token;
  if v_business is null then
    select business_id, phone into v_business, v_phone from public.loyalty_cards where token = p_token;
  end if;
  if v_business is null or not private.friend_live(v_business) then
    return null;
  end if;
  select * into f from public.friend_programs where business_id = v_business;
  return jsonb_build_object('slug', (select slug from public.businesses where id = v_business), 'from', private.first_name_for(v_business, v_phone), 'welcome', f.welcome);
end;
$$;

revoke all on function public.friend_invite(text) from public, anon, authenticated;
grant execute on function public.friend_invite(text) to service_role;

-- The loyalty card page: the friend line comes from Bring a friend now (the thank-you while it's live).
create or replace function public.loyalty_card_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business', jsonb_build_object('name', b.name, 'slug', b.slug, 'brand_color', b.brand_color, 'on_brand_color', b.on_brand_color, 'logo_path', b.logo_path),
    'program', jsonb_build_object('on', p.is_on and coalesce(b.plus_until > now(), false), 'size', p.size, 'half', p.half, 'full', p.full_reward,
      'friend', case when private.friend_live(b.id) then (select thanks from public.friend_programs where business_id = b.id) end,
      'welcome', case when private.friend_live(b.id) then (select welcome from public.friend_programs where business_id = b.id) end,
      'min_kobo', p.min_kobo),
    'state', c.state,
    'updated_at', c.updated_at)
  from public.loyalty_cards c
  join public.businesses b on b.id = c.business_id and not b.suspended
  join public.loyalty_programs p on p.business_id = c.business_id
  where c.token = p_token and char_length(p_token) between 8 and 40;
$$;

-- The reason to come back (card, pass, receipt): as before, plus their Bring a friend link while it's
-- live. Not stable any more: it makes the link the first time.
create or replace function public.come_back(p_kind text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
  v_phone text;
  v_skip uuid;
  biz public.businesses%rowtype;
  rw record;
  rw_token text;
  nxt public.bookings%rowtype;
  card public.loyalty_cards%rowtype;
  prog public.loyalty_programs%rowtype;
  fr public.friend_programs%rowtype;
  fr_token text;
begin
  if p_token is null or char_length(p_token) not between 8 and 60 then
    return null;
  end if;
  if p_kind = 'claim' then
    select d.business_id, c.phone into v_business, v_phone
    from public.claims c join public.drops d on d.id = c.drop_id where c.view_token = p_token;
  elsif p_kind = 'booking' then
    select b.business_id, b.phone, b.id into v_business, v_phone, v_skip
    from public.bookings b where b.view_token = p_token and b.status <> 'held';
  elsif p_kind = 'receipt' then
    select s.business_id, s.phone, s.booking_id into v_business, v_phone, v_skip
    from public.sales s where s.receipt_token = p_token;
  end if;
  if v_business is null or v_phone is null then
    return null;
  end if;
  select * into biz from public.businesses where id = v_business and not suspended;
  if biz.id is null then
    return null;
  end if;

  select * into rw from private.next_visit_reward(v_business, v_phone);
  if rw.claim_id is not null then
    select view_token into rw_token from public.claims where id = rw.claim_id;
  end if;
  select * into nxt from public.bookings
  where business_id = v_business and phone = v_phone and status = 'booked' and starts_at > now()
    and id is distinct from v_skip
  order by starts_at limit 1;
  select * into prog from public.loyalty_programs where business_id = v_business;
  if prog.business_id is not null and prog.is_on and coalesce(biz.plus_until > now(), false) then
    select * into card from public.loyalty_cards where business_id = v_business and phone = v_phone;
  else
    prog := null;
  end if;

  -- Bring a friend, while it's live: their own link (made now if they came in).
  if private.friend_live(v_business) then
    fr_token := private.friend_token(v_business, v_phone);
    if fr_token is not null then
      select * into fr from public.friend_programs where business_id = v_business;
    end if;
  end if;

  return jsonb_build_object(
    'business', jsonb_build_object('name', biz.name, 'slug', biz.slug),
    'bookings_on', coalesce((select enabled from public.booking_settings where business_id = v_business), false),
    'next', case when nxt.id is null then null else jsonb_build_object('starts_at', nxt.starts_at, 'service', nxt.service_name, 'token', nxt.view_token) end,
    'reward', case when rw.claim_id is null then null else jsonb_build_object('title', rw.title, 'expires_at', rw.expires_at, 'token', rw_token, 'booked', rw.booked) end,
    'loyalty', case when prog.business_id is null then null else jsonb_build_object(
      'size', prog.size, 'half', prog.half, 'full', prog.full_reward,
      'token', card.token, 'on_card', card.state -> 'on_card', 'half_used', card.state -> 'half_used', 'ready', card.state -> 'ready') end,
    'friend', case when fr_token is null then null else jsonb_build_object('token', fr_token, 'welcome', fr.welcome, 'thanks', fr.thanks) end);
end;
$$;
-- Forgetting a person also deletes their Bring a friend link. Everything else as in 20261231360000_follow_up.sql.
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
