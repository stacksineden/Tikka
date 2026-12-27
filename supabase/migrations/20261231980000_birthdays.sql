-- Birthdays (27 Dec 2026, docs: CLAUDE.md "Birthdays"). A business sets one birthday reward and shares
-- one link, usetikka.com/<page>/birthday. Whoever opens it adds their name, WhatsApp number and
-- birthday (day and month, never the year) and the reward is theirs, given with a paid visit around
-- their birthday. Anyone can join: a number that's already a customer keeps its one profile, a new one
-- becomes a customer with no visits yet. The page never says which, so nobody can use it to find out
-- who goes there. Rewards used are loyalty_uses (slot 'birthday', card_no = the birthday's year), so
-- Take payment offers them like the loyalty card's.
--
--   * birthday_programs: the reward, how many days either side of the birthday it's good for, on or off.
--   * client_notes: what was promised when they joined (birthday_reward, kept even if the owner changes
--     or pauses it), when, whether the owner took it away, and whether the link is how they got in.
--     It's on the notes row, so forgetting a person deletes it with the rest.

create table public.birthday_programs (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  is_on boolean not null default true,
  reward jsonb not null,
  days int not null default 7 check (days in (3, 7, 14)),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.birthday_programs enable row level security;
revoke all on public.birthday_programs from anon, authenticated;

alter table public.client_notes
  add column birthday_reward jsonb,            -- {"reward": …, "days": 7}: as promised when they joined.
  add column birthday_joined_at timestamptz,
  add column birthday_reward_off boolean not null default false,
  add column birthday_link_at timestamptz;     -- New to the business: the link is how they got in.

alter table public.loyalty_uses drop constraint loyalty_uses_slot_check;
alter table public.loyalty_uses add constraint loyalty_uses_slot_check check (slot in ('half', 'full', 'friend', 'welcome', 'birthday'));
drop index public.loyalty_uses_once;
create unique index loyalty_uses_once on public.loyalty_uses (business_id, phone, slot, card_no) where slot in ('half', 'full', 'birthday');

/* ------------------------------------------------------------------ the owner */

-- Set it up or change it (money off or the owner's own words; a free visit on its own isn't offered).
-- People who already joined keep what they were promised.
create function public.save_birthday_program(p_business uuid, p_reward jsonb, p_days int, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_reward ->> 'kind', '') not in ('own', 'amount') then
    return jsonb_build_object('kind', 'bad_reward');
  end if;
  begin
    v := private.clean_loyalty_reward(p_business, p_reward);
  exception when others then
    return jsonb_build_object('kind', 'bad_reward');
  end;
  if p_days is null or p_days not in (3, 7, 14) then
    return jsonb_build_object('kind', 'bad_days');
  end if;
  insert into public.birthday_programs (business_id, is_on, reward, days) values (p_business, coalesce(p_on, true), v, p_days)
  on conflict (business_id) do update set is_on = excluded.is_on, reward = excluded.reward, days = excluded.days, updated_at = now();
  return jsonb_build_object('kind', 'saved');
end;
$$;

create function public.set_birthdays_on(p_business uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.birthday_programs set is_on = coalesce(p_on, false), updated_at = now() where business_id = p_business;
  return found;
end;
$$;

create function public.get_birthday_program(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return (select jsonb_build_object('on', p.is_on, 'reward', p.reward, 'days', p.days, 'started_at', p.started_at)
          from public.birthday_programs p where p.business_id = p_business);
end;
$$;

-- Only the birthday, leaving the notes alone (asked after a payment on Today). Null takes it off.
create function public.save_client_birthday(p_business uuid, p_phone text, p_birthday text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' or not private.birthday_ok(p_birthday) then
    return false;
  end if;
  insert into public.client_notes (business_id, phone, birthday) values (p_business, p_phone, p_birthday)
  on conflict (business_id, phone) do update set birthday = excluded.birthday, updated_at = now();
  return true;
end;
$$;

-- The owner takes one person's birthday reward away, or gives it back.
create function public.set_birthday_reward_off(p_business uuid, p_phone text, p_off boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.client_notes set birthday_reward_off = coalesce(p_off, false), updated_at = now()
  where business_id = p_business and phone = p_phone and birthday is not null;
  return found;
end;
$$;

-- A real day of the year, "MM-DD" (29 February is fine, 31 April isn't).
create function private.birthday_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$', false)
     and split_part(p, '-', 2)::int <= (array[31,29,31,30,31,30,31,31,30,31,30,31])[split_part(p, '-', 1)::int];
$$;
revoke all on function private.birthday_ok(text) from public, anon, authenticated;

/* ------------------------------------------------------------------ the link */

-- What the link offers now; null when it's off. Server only.
create function public.birthday_offer(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('reward', p.reward, 'days', p.days)
  from public.birthday_programs p join public.businesses b on b.id = p.business_id
  where p.business_id = p_business and p.is_on and not b.suspended;
$$;

-- Someone adds their birthday. The answer is the same whether or not the number is known, and nothing
-- the business already has is changed: not the name, not a birthday already saved. Server only.
create function public.join_birthday(p_business uuid, p_name text, p_phone text, p_birthday text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 30);
  v_offer jsonb := public.birthday_offer(p_business);
  v_known boolean;
begin
  if v_offer is null then
    return jsonb_build_object('kind', 'closed');
  end if;
  if char_length(v_name) < 2 then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  if not private.birthday_ok(p_birthday) then
    return jsonb_build_object('kind', 'bad_birthday');
  end if;
  v_known := private.is_customer(p_business, p_phone);
  if not v_known and (select count(*) from public.client_notes where business_id = p_business and birthday_link_at is not null) >= 5000 then
    return jsonb_build_object('kind', 'closed');
  end if;
  insert into public.client_notes as n (business_id, phone, name, birthday, birthday_reward, birthday_joined_at, birthday_link_at)
  values (p_business, p_phone, case when v_known then null else v_name end, p_birthday, v_offer, now(), case when v_known then null else now() end)
  on conflict (business_id, phone) do update set
    name = coalesce(n.name, excluded.name),
    birthday = coalesce(n.birthday, excluded.birthday),
    -- Joining again soon keeps the first promise; a year later it's this year's.
    birthday_reward = case when n.birthday_joined_at > now() - interval '300 days' then n.birthday_reward else excluded.birthday_reward end,
    birthday_joined_at = case when n.birthday_joined_at > now() - interval '300 days' then n.birthday_joined_at else now() end,
    birthday_link_at = coalesce(n.birthday_link_at, excluded.birthday_link_at),
    updated_at = now();
  return jsonb_build_object('kind', 'saved', 'offer', v_offer);
end;
$$;

revoke all on function public.save_birthday_program(uuid, jsonb, int, boolean), public.set_birthdays_on(uuid, boolean), public.get_birthday_program(uuid),
  public.save_client_birthday(uuid, text, text), public.set_birthday_reward_off(uuid, text, boolean) from public, anon;
grant execute on function public.save_birthday_program(uuid, jsonb, int, boolean), public.set_birthdays_on(uuid, boolean), public.get_birthday_program(uuid),
  public.save_client_birthday(uuid, text, text), public.set_birthday_reward_off(uuid, text, boolean) to authenticated;
revoke all on function public.birthday_offer(uuid), public.join_birthday(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.birthday_offer(uuid), public.join_birthday(uuid, text, text, text) to service_role;

/* ------------------------------------------------------------------ read and used with the rest */

-- As before, plus the birthday promise and the link.
create or replace function public.get_client_notes(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_object_agg(n.phone, jsonb_strip_nulls(jsonb_build_object('notes', n.notes, 'birthday', n.birthday, 'name', n.name, 'added_at', n.added_at,
      'birthday_reward', n.birthday_reward, 'birthday_joined_at', n.birthday_joined_at, 'birthday_link_at', n.birthday_link_at,
      'birthday_reward_off', case when n.birthday_reward_off then true end)))
    from public.client_notes n where n.business_id = p_business), '{}'::jsonb);
end;
$$;

-- As before, plus 'birthday': once a year per person.
create or replace function public.use_loyalty_reward(p_business uuid, p_phone text, p_slot text, p_card int, p_referral uuid, p_label text,
                                          p_value_kobo int, p_booking uuid default null, p_sale uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  friendish boolean := p_slot in ('friend', 'welcome');
begin
  perform private.owner_or_raise(p_business);
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_slot not in ('half', 'full', 'friend', 'welcome', 'birthday') or char_length(coalesce(trim(p_label), '')) < 2
     or p_value_kobo is null or p_value_kobo < 0 or p_value_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad');
  end if;
  if friendish then
    if not exists (select 1 from public.friend_programs where business_id = p_business)
       and not exists (select 1 from public.loyalty_programs where business_id = p_business) then
      return jsonb_build_object('kind', 'off');
    end if;
  elsif p_slot = 'birthday' then
    -- One a year for each person whose birthday is saved; the card number is the birthday's year.
    if p_card is null or p_card not between 2026 and 2200 or not exists (
      select 1 from public.client_notes n where n.business_id = p_business and n.phone = p_phone and n.birthday is not null and not n.birthday_reward_off
        and (n.birthday_reward is not null or exists (select 1 from public.birthday_programs p where p.business_id = p_business and p.is_on))) then
      return jsonb_build_object('kind', 'bad');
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

-- Follow up's birthday reminder (ref: the birthday and which of the two reminders).
alter table public.follow_up_marks drop constraint follow_up_marks_kind_check;
alter table public.follow_up_marks add constraint follow_up_marks_kind_check
  check (kind in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back', 'aftercare', 'started', 'birthday'));

create or replace function public.mark_follow_up(p_business uuid, p_phone text, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_kind not in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back', 'aftercare', 'started', 'birthday')
     or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.follow_up_marks (business_id, phone, kind, ref, skipped)
  values (p_business, p_phone, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, phone, kind, ref) do update set skipped = excluded.skipped and public.follow_up_marks.skipped, sent_at = now();
  return true;
end;
$$;
