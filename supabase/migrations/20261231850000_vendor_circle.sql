-- Vendor circle, part 1: Bring a team (docs/VENDOR_CIRCLE.md, 23 Dec 2026, Tikka Plus for the lead).
-- A business keeps a circle: people it trusts, with their number and what they do. On a quote it says
-- who's on the job and what each gets; each gets their own link (/job/<token>) to say I'm in or I can't
-- make it. The customer sees what's included and one price, never an amount or a number. The customer
-- pays the business that sent the quote, which pays each person itself and marks it here. Tikka never
-- holds or splits the money. Someone with a business on Tikka connects from their own link: the job then
-- blocks their calendar once it's booked. Nobody sees anyone else's circle, amounts or calendar.

insert into public.reserved_slugs (slug) values ('job') on conflict do nothing;

create table public.circle_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 30),
  does text not null check (char_length(does) between 2 and 30),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  -- Their own business on Tikka. Only they can set it, from a link they were sent: never from the number.
  member_business uuid references public.businesses (id) on delete set null,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index circle_members_one on public.circle_members (business_id, phone) where removed_at is null;
create index circle_members_phone on public.circle_members (phone);
create index circle_members_business on public.circle_members (member_business) where member_business is not null;

create table public.quote_team (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  member_id uuid not null references public.circle_members (id) on delete cascade,
  -- As they were on this job: changing the circle later doesn't change it.
  name text not null,
  does text not null,
  kobo int not null check (kobo between 100 and 1000000000),
  token text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  asked_at timestamptz,
  answer text check (answer in ('in', 'out')),
  answered_at timestamptz,
  -- "It's booked" sent to them.
  told_at timestamptz,
  removed_at timestamptz,
  paid_at timestamptz,
  expense_id uuid references public.expenses (id) on delete set null,
  -- On the member's own business: the time kept on their calendar, and their pay in their Money.
  block_id uuid references public.booking_blocks (id) on delete set null,
  member_sale_id uuid references public.sales (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index quote_team_once on public.quote_team (quote_id, member_id) where removed_at is null;
create index quote_team_member on public.quote_team (member_id);
create index quote_team_expense on public.quote_team (expense_id) where expense_id is not null;
create index quote_team_sale on public.quote_team (member_sale_id) where member_sale_id is not null;

-- Functions only: no policies.
alter table public.circle_members enable row level security;
alter table public.quote_team enable row level security;
revoke all on public.circle_members, public.quote_team from anon, authenticated;

alter table public.quotes add column show_team boolean not null default true;

/* ------------------------------------------------------------ helpers */

create function private.quote_one_price(q public.quotes) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quote_team t where t.quote_id = q.id and t.removed_at is null)
    or q.total_kobo <> (select coalesce(sum((l ->> 'kobo')::bigint), 0) from jsonb_array_elements(q.lines) l);
$$;

-- The booking a quote became, and what the customer has paid on it so far (owner's screens).
create function private.quote_job(p_quote uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('starts_at', b.starts_at, 'ends_at', b.ends_at, 'price_kobo', b.price_kobo, 'status', b.status,
    'paid_kobo', coalesce(b.deposit_paid_kobo, 0) + coalesce((
      select sum(p.kobo) from public.sale_payments p join public.sales s on s.id = p.sale_id where s.booking_id = b.id), 0))
  from public.bookings b where b.quote_id = p_quote and b.status in ('booked', 'arrived', 'no_show')
  order by b.created_at desc limit 1;
$$;

create function private.team_json(p_quote uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'member_id', t.member_id, 'name', t.name, 'does', t.does, 'phone', m.phone, 'kobo', t.kobo, 'token', t.token,
      'asked_at', t.asked_at, 'answer', t.answer, 'told_at', t.told_at, 'paid_at', t.paid_at,
      'on_tikka', m.member_business is not null) order by t.created_at, t.id), '[]'::jsonb)
  from public.quote_team t join public.circle_members m on m.id = t.member_id
  where t.quote_id = p_quote and t.removed_at is null;
$$;

-- What's wrong with a team on a quote, or null. Putting someone new on a job is Tikka Plus; people
-- already on it stay whatever the plan.
create function private.team_problem(p_business uuid, p_quote uuid, p_team jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  x jsonb;
  v_member uuid;
  v_kobo bigint;
  v_new boolean := false;
begin
  if jsonb_array_length(p_team) > 12 then
    return 'bad_team';
  end if;
  if (select count(distinct y ->> 'member_id') from jsonb_array_elements(p_team) y) <> jsonb_array_length(p_team) then
    return 'bad_team';
  end if;
  for x in select * from jsonb_array_elements(p_team) loop
    begin
      v_member := (x ->> 'member_id')::uuid;
      v_kobo := (x ->> 'kobo')::bigint;
    exception when others then
      return 'bad_team';
    end;
    if v_member is null or v_kobo is null or v_kobo not between 100 and 1000000000 then
      return 'bad_team';
    end if;
    if exists (select 1 from public.quote_team t where t.quote_id = p_quote and t.member_id = v_member and t.removed_at is null) then
      if exists (select 1 from public.quote_team t where t.quote_id = p_quote and t.member_id = v_member and t.removed_at is null
                 and t.paid_at is not null and t.kobo <> v_kobo) then
        return 'team_paid';
      end if;
    elsif exists (select 1 from public.circle_members m where m.id = v_member and m.business_id = p_business and m.removed_at is null) then
      v_new := true;
    else
      return 'bad_team';
    end if;
  end loop;
  -- Someone already paid for this job stays on it.
  if exists (select 1 from public.quote_team t where t.quote_id = p_quote and t.removed_at is null and t.paid_at is not null
             and not exists (select 1 from jsonb_array_elements(p_team) y where (y ->> 'member_id')::uuid = t.member_id)) then
    return 'team_paid';
  end if;
  if v_new and not private.has_plus(p_business) then
    return 'needs_plus';
  end if;
  return null;
end;
$$;

-- The team as the owner set it (checked by team_problem). A new amount is asked again; someone who was
-- asked and taken off keeps a link that says so.
create function private.set_team(p_quote uuid, p_team jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.quote_team t where t.quote_id = p_quote and t.removed_at is null and t.asked_at is null and t.answer is null
    and not exists (select 1 from jsonb_array_elements(p_team) x where (x ->> 'member_id')::uuid = t.member_id);
  update public.quote_team t set removed_at = now() where t.quote_id = p_quote and t.removed_at is null
    and not exists (select 1 from jsonb_array_elements(p_team) x where (x ->> 'member_id')::uuid = t.member_id);
  update public.quote_team t set kobo = (x ->> 'kobo')::int, answer = null, answered_at = null, asked_at = null, told_at = null
  from jsonb_array_elements(p_team) x
  where t.quote_id = p_quote and t.removed_at is null and t.member_id = (x ->> 'member_id')::uuid and t.kobo <> (x ->> 'kobo')::int;
  insert into public.quote_team (quote_id, member_id, name, does, kobo, created_at)
  select p_quote, m.id, m.name, m.does, (x.v ->> 'kobo')::int, clock_timestamp() + make_interval(secs => x.n / 1000.0)
  from jsonb_array_elements(p_team) with ordinality x (v, n) join public.circle_members m on m.id = (x.v ->> 'member_id')::uuid
  where not exists (select 1 from public.quote_team t where t.quote_id = p_quote and t.removed_at is null and t.member_id = m.id);
end;
$$;

-- Keeps the time on the calendars of people who are in, once it's booked and their own business is
-- connected; gives it back when any of that stops being true. A whole-day job takes their whole day
-- (they can free it on their own Calendar).
create function private.sync_team_blocks(p_quote uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t record;
  b public.bookings%rowtype;
  v_from timestamptz;
  v_to timestamptz;
  v_block uuid;
begin
  select * into b from public.bookings where quote_id = p_quote and status in ('booked', 'arrived') order by created_at desc limit 1;
  if b.id is not null then
    if b.event_day then
      v_from := ((b.starts_at at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
      v_to := v_from + interval '1 day';
    else
      v_from := b.starts_at;
      v_to := b.ends_at;
    end if;
  end if;
  for t in
    select x.id, x.block_id, x.does, z.name as lead, m.member_business,
           (b.id is not null and x.removed_at is null and x.answer = 'in' and m.member_business is not null) as keep
    from public.quote_team x join public.circle_members m on m.id = x.member_id
    join public.quotes q on q.id = x.quote_id join public.businesses z on z.id = q.business_id
    where x.quote_id = p_quote
  loop
    if t.keep then
      if t.block_id is null then
        insert into public.booking_blocks (business_id, starts_at, ends_at, note)
        values (t.member_business, v_from, v_to, left(t.does || ' for ' || t.lead, 60)) returning id into v_block;
        update public.quote_team set block_id = v_block where id = t.id;
      else
        update public.booking_blocks set starts_at = v_from, ends_at = v_to
        where id = t.block_id and (starts_at, ends_at) is distinct from (v_from, v_to);
      end if;
    elsif t.block_id is not null then
      delete from public.booking_blocks where id = t.block_id;
    end if;
  end loop;
end;
$$;

create function private.team_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.booking_blocks where id = old.block_id;
    return null;
  end if;
  perform private.sync_team_blocks(new.quote_id);
  return null;
end;
$$;
create trigger quote_team_changed after update of answer, removed_at on public.quote_team
  for each row when (old.answer is distinct from new.answer or old.removed_at is distinct from new.removed_at)
  execute function private.team_changed();
create trigger quote_team_gone after delete on public.quote_team
  for each row when (old.block_id is not null) execute function private.team_changed();

-- The booking moved to another day or time: they said yes to the old one, so they're asked again.
create function private.team_booking_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.starts_at is distinct from new.starts_at then
    update public.quote_team set answer = null, answered_at = null, asked_at = null, told_at = null
    where quote_id = new.quote_id and removed_at is null and paid_at is null;
  end if;
  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.quote_team set told_at = null where quote_id = new.quote_id and removed_at is null;
  end if;
  perform private.sync_team_blocks(new.quote_id);
  return null;
end;
$$;
create trigger booking_team_in after insert on public.bookings
  for each row when (new.quote_id is not null) execute function private.team_booking_changed();
create trigger booking_team_moved after update of status, starts_at, ends_at on public.bookings
  for each row when (new.quote_id is not null) execute function private.team_booking_changed();

-- The booking lists what's included without prices when it's one price for a team (the pass shows it).
create function private.booking_detail_from_team() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes%rowtype;
begin
  select * into q from public.quotes where id = new.quote_id;
  if q.id is not null and private.quote_one_price(q) then
    select left(string_agg(x.label, ' · ' order by x.n), 200) into new.detail from (
      select l ->> 'label' as label, n from jsonb_array_elements(q.lines) with ordinality a (l, n)
      union all
      select t.does, 100 + row_number() over (order by t.created_at, t.id) from public.quote_team t where t.quote_id = q.id and t.removed_at is null) x;
  end if;
  return new;
end;
$$;
create trigger booking_takes_team_detail before insert on public.bookings
  for each row when (new.quote_id is not null) execute function private.booking_detail_from_team();

/* ------------------------------------------------------------ the circle (owner only) */

create function public.my_circle(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'does', does, 'phone', phone, 'on_tikka', member_business is not null) order by created_at, id)
                   from public.circle_members where business_id = p_business and removed_at is null), '[]'::jsonb);
end;
$$;

create function public.save_circle_member(p_business uuid, p_id uuid, p_name text, p_does text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 30);
  v_does text := left(regexp_replace(trim(coalesce(p_does, '')), '\s+', ' ', 'g'), 30);
  m public.circle_members%rowtype;
begin
  perform private.owner_or_raise(p_business);
  if char_length(v_name) < 2 then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if char_length(v_does) < 2 then
    return jsonb_build_object('kind', 'bad_does');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  perform 1 from public.businesses where id = p_business for update;
  if exists (select 1 from public.circle_members where business_id = p_business and phone = p_phone and removed_at is null and id is distinct from p_id) then
    return jsonb_build_object('kind', 'already', 'name', (select name from public.circle_members where business_id = p_business and phone = p_phone and removed_at is null));
  end if;
  if p_id is not null then
    select * into m from public.circle_members where id = p_id and business_id = p_business and removed_at is null;
    if m.id is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
    -- A new number is a new person as far as Tikka knows: their business connects again from a link.
    update public.circle_members set name = v_name, does = v_does, phone = p_phone,
      member_business = case when phone = p_phone then member_business end where id = m.id;
    return jsonb_build_object('kind', 'saved', 'id', m.id);
  end if;
  -- Tikka Plus, except to find a replacement on a job that's already booked.
  if not private.has_plus(p_business) and not exists (
      select 1 from public.quote_team t join public.quotes q on q.id = t.quote_id join public.bookings b on b.quote_id = q.id
      where q.business_id = p_business and t.removed_at is null and b.status = 'booked' and b.ends_at > now()) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  if (select count(*) from public.circle_members where business_id = p_business and removed_at is null) >= 50 then
    return jsonb_build_object('kind', 'full');
  end if;
  insert into public.circle_members (business_id, name, does, phone) values (p_business, v_name, v_does, p_phone) returning * into m;
  return jsonb_build_object('kind', 'saved', 'id', m.id);
end;
$$;

-- Off the circle. Jobs they're already on don't change.
create function public.remove_circle_member(p_business uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.circle_members set removed_at = now() where id = p_id and business_id = p_business and removed_at is null;
  return found;
end;
$$;

/* ------------------------------------------------------------ the team on a job (owner only) */

-- The owner's WhatsApp opened for them: asking ('ask'), or telling them it's booked ('told').
create function public.mark_team_sent(p_business uuid, p_row uuid, p_what text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.quote_team t
  set asked_at = case when p_what = 'ask' then now() else t.asked_at end,
      told_at = case when p_what = 'told' then now() else t.told_at end
  from public.quotes q where q.id = t.quote_id and q.business_id = p_business and t.id = p_row and t.removed_at is null and p_what in ('ask', 'told');
  return found;
end;
$$;

-- Someone else for the job, in place of one (p_replaces) or as well, at any point. The customer's price
-- stays. Finding a replacement never needs Tikka Plus.
create function public.add_to_team(p_business uuid, p_quote uuid, p_member uuid, p_kobo int, p_replaces uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes%rowtype;
  m public.circle_members%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into q from public.quotes where id = p_quote and business_id = p_business for update;
  if q.id is null then
    return 'not_found';
  end if;
  select * into m from public.circle_members where id = p_member and business_id = p_business and removed_at is null;
  if m.id is null then
    return 'not_found';
  end if;
  if coalesce(p_kobo, 0) not between 100 and 1000000000 then
    return 'bad_amount';
  end if;
  if exists (select 1 from public.quote_team where quote_id = q.id and member_id = m.id and removed_at is null and id is distinct from p_replaces) then
    return 'already';
  end if;
  if p_replaces is null then
    if not private.has_plus(p_business) then
      return 'needs_plus';
    end if;
  elsif not exists (select 1 from public.quote_team where id = p_replaces and quote_id = q.id and removed_at is null and paid_at is null) then
    return 'not_found';
  end if;
  if (select count(*) from public.quote_team where quote_id = q.id and removed_at is null and id is distinct from p_replaces) >= 12 then
    return 'full';
  end if;
  if p_kobo + (select coalesce(sum(kobo), 0) from public.quote_team where quote_id = q.id and removed_at is null and id is distinct from p_replaces) > q.total_kobo then
    return 'too_much';
  end if;
  update public.quote_team set removed_at = now() where id = p_replaces;
  insert into public.quote_team (quote_id, member_id, name, does, kobo, created_at) values (q.id, m.id, m.name, m.does, p_kobo, clock_timestamp());
  return 'added';
end;
$$;

create function public.remove_from_team(p_business uuid, p_row uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t public.quote_team%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select x.* into t from public.quote_team x join public.quotes q on q.id = x.quote_id
  where x.id = p_row and q.business_id = p_business and x.removed_at is null for update of x;
  if t.id is null then
    return 'not_found';
  end if;
  if t.paid_at is not null then
    return 'team_paid';
  end if;
  update public.quote_team set removed_at = now() where id = t.id;
  return 'removed';
end;
$$;

-- "I've paid them": the owner paid from their own bank. It goes on Money as spent, so what's kept is
-- true; undoing takes it away.
create function public.pay_team_member(p_business uuid, p_row uuid, p_paid boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t public.quote_team%rowtype;
  v_expense uuid;
begin
  perform private.owner_or_raise(p_business);
  select x.* into t from public.quote_team x join public.quotes q on q.id = x.quote_id
  where x.id = p_row and q.business_id = p_business and x.removed_at is null for update of x;
  if t.id is null then
    return 'not_found';
  end if;
  if not coalesce(p_paid, false) then
    delete from public.expenses where id = t.expense_id and business_id = p_business;
    update public.quote_team set paid_at = null where id = t.id;
    return 'unpaid';
  end if;
  if t.paid_at is not null then
    return 'paid';
  end if;
  if t.answer is distinct from 'in' then
    return 'not_in';
  end if;
  if private.quote_job(t.quote_id) is null then
    return 'not_booked';
  end if;
  insert into public.expenses (business_id, kind, kobo, created_by) values (p_business, 'Helper', t.kobo, auth.uid()) returning id into v_expense;
  update public.quote_team set paid_at = now(), expense_id = v_expense where id = t.id;
  return 'paid';
end;
$$;

/* ------------------------------------------------------------ the person's own link */

-- Their job (server only, by the token): what, when, where and their own amount. Never the customer's
-- name or number, the total, or anyone else on the job. p_viewer is the signed-in owner's business:
-- when it's theirs they also see whether the day clashes with their own bookings.
create function public.team_job(p_token text, p_viewer uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.quote_team%rowtype;
  q public.quotes%rowtype;
  m public.circle_members%rowtype;
  j jsonb;
  v_start timestamptz;
  v_from timestamptz;
  v_to timestamptz;
  v_mine boolean;
  st text;
begin
  select * into t from public.quote_team where token = p_token;
  if t.id is null then
    return null;
  end if;
  select * into q from public.quotes where id = t.quote_id;
  select * into m from public.circle_members where id = t.member_id;
  j := private.quote_job(q.id);
  st := private.quote_state(q) ->> 'status';
  v_start := coalesce((j ->> 'starts_at')::timestamptz, q.starts_at);
  v_mine := p_viewer is not null and m.member_business = p_viewer;
  if v_mine then
    if q.whole_day then
      v_from := ((v_start at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
      v_to := v_from + interval '1 day';
    else
      v_from := v_start;
      v_to := v_start + make_interval(mins => q.minutes);
    end if;
  end if;
  return jsonb_build_object(
    'id', t.id, 'slug', (select slug from public.businesses where id = q.business_id), 'name', t.name, 'does', t.does, 'kobo', t.kobo,
    'starts_at', v_start, 'whole_day', q.whole_day, 'minutes', q.minutes, 'place', q.place,
    'answer', t.answer, 'removed', t.removed_at is not null, 'paid_at', t.paid_at,
    'job', case when j is not null then 'booked' when st in ('waiting', 'paying') then 'waiting' else 'off' end,
    'past', v_start < now(),
    'connected', m.member_business is not null, 'mine', v_mine,
    'can_connect', p_viewer is not null and p_viewer <> q.business_id and m.member_business is null and t.removed_at is null,
    'in_money', t.member_sale_id is not null,
    -- The lead's invite code, for "Want your own booking page?".
    'ref', (select referral_code from public.businesses where id = q.business_id),
    'clashes', case when v_mine then (
      select count(*) from public.bookings b where b.business_id = p_viewer and b.status = 'booked' and b.starts_at < v_to and b.ends_at > v_from)
      + (select count(*) from public.booking_blocks k where k.business_id = p_viewer and k.id is distinct from t.block_id and k.starts_at < v_to and k.ends_at > v_from) end);
end;
$$;

-- I'm in, or I can't make it (server only). They can change their mind until the day.
create function public.answer_team_job(p_token text, p_in boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.quote_team%rowtype;
  q public.quotes%rowtype;
  j jsonb;
  v_answer text := case when p_in then 'in' else 'out' end;
begin
  select * into t from public.quote_team where token = p_token for update;
  if t.id is null or p_in is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if t.removed_at is not null then
    return jsonb_build_object('kind', 'removed');
  end if;
  if t.paid_at is not null then
    return jsonb_build_object('kind', 'paid');
  end if;
  select * into q from public.quotes where id = t.quote_id;
  j := private.quote_job(q.id);
  if j is null and private.quote_state(q) ->> 'status' not in ('waiting', 'paying') then
    return jsonb_build_object('kind', 'off');
  end if;
  if coalesce((j ->> 'starts_at')::timestamptz, q.starts_at) < now() then
    return jsonb_build_object('kind', 'past');
  end if;
  if t.answer is not distinct from v_answer then
    return jsonb_build_object('kind', 'same');
  end if;
  update public.quote_team set answer = v_answer, answered_at = now(), asked_at = coalesce(asked_at, now()), told_at = null where id = t.id;
  return jsonb_build_object('kind', 'answered', 'id', t.id);
end;
$$;

-- The owner's phones, when someone answers (server only).
create function public.team_answer_alert(p_row uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business_name', z.name, 'name', t.name, 'does', t.does, 'answer', t.answer, 'quote_id', q.id,
    'starts_at', coalesce((private.quote_job(q.id) ->> 'starts_at')::timestamptz, q.starts_at),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
      where s.business_id = q.business_id), '[]'::jsonb))
  from public.quote_team t join public.quotes q on q.id = t.quote_id join public.businesses z on z.id = q.business_id
  where t.id = p_row and t.answer is not null;
$$;

-- "Put it on my calendar": the signed-in owner says this link is theirs (or stops it). Their other
-- jobs with the same business follow.
create function public.connect_team_job(p_business uuid, p_token text, p_on boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  m public.circle_members%rowtype;
  v_quote uuid;
begin
  perform private.owner_or_raise(p_business);
  select x.* into m from public.quote_team t join public.circle_members x on x.id = t.member_id where t.token = p_token for update of x;
  if m.id is null or m.business_id = p_business then
    return 'not_found';
  end if;
  if m.member_business is not null and m.member_business <> p_business then
    return 'not_found';
  end if;
  if coalesce(p_on, false) then
    if exists (select 1 from public.quote_team where token = p_token and removed_at is not null) then
      return 'not_found';
    end if;
    update public.circle_members set member_business = p_business where id = m.id;
  else
    delete from public.booking_blocks where id in (select block_id from public.quote_team where member_id = m.id);
    update public.circle_members set member_business = null where id = m.id;
  end if;
  for v_quote in select distinct t.quote_id from public.quote_team t where t.member_id = m.id loop
    perform private.sync_team_blocks(v_quote);
  end loop;
  return 'done';
end;
$$;

-- Their pay into their own Money, once, on the day they were marked as paid. Not a customer.
create function public.team_pay_to_money(p_business uuid, p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t public.quote_team%rowtype;
  v_lead text;
  v_sale uuid;
begin
  perform private.owner_or_raise(p_business);
  select x.* into t from public.quote_team x join public.circle_members m on m.id = x.member_id
  where x.token = p_token and m.member_business = p_business for update of x;
  if t.id is null or t.paid_at is null then
    return 'not_found';
  end if;
  if t.member_sale_id is not null then
    return 'done';
  end if;
  select left(z.name, 40) into v_lead from public.quotes q join public.businesses z on z.id = q.business_id where q.id = t.quote_id;
  insert into public.sales (business_id, at, name, item, total_kobo, created_by) values (p_business, t.paid_at, v_lead, t.does, t.kobo, auth.uid()) returning id into v_sale;
  insert into public.sale_payments (sale_id, business_id, at, kobo, method) values (v_sale, p_business, t.paid_at, t.kobo, 'transfer');
  update public.quote_team set member_sale_id = v_sale where id = t.id;
  return 'done';
end;
$$;

revoke all on function private.quote_one_price(public.quotes), private.quote_job(uuid), private.team_json(uuid), private.team_problem(uuid, uuid, jsonb),
  private.set_team(uuid, jsonb), private.sync_team_blocks(uuid), private.team_changed(), private.team_booking_changed(),
  private.booking_detail_from_team() from public, anon, authenticated;
revoke all on function public.my_circle(uuid), public.save_circle_member(uuid, uuid, text, text, text), public.remove_circle_member(uuid, uuid),
  public.mark_team_sent(uuid, uuid, text), public.add_to_team(uuid, uuid, uuid, int, uuid), public.remove_from_team(uuid, uuid),
  public.pay_team_member(uuid, uuid, boolean), public.connect_team_job(uuid, text, boolean), public.team_pay_to_money(uuid, text) from public, anon;
grant execute on function public.my_circle(uuid), public.save_circle_member(uuid, uuid, text, text, text), public.remove_circle_member(uuid, uuid),
  public.mark_team_sent(uuid, uuid, text), public.add_to_team(uuid, uuid, uuid, int, uuid), public.remove_from_team(uuid, uuid),
  public.pay_team_member(uuid, uuid, boolean), public.connect_team_job(uuid, text, boolean), public.team_pay_to_money(uuid, text) to authenticated;
revoke all on function public.team_job(text, uuid), public.answer_team_job(text, boolean), public.team_answer_alert(uuid) from public, anon, authenticated;
grant execute on function public.team_job(text, uuid), public.answer_team_job(text, boolean), public.team_answer_alert(uuid) to service_role;

/* ------------------------------------------------------------ existing functions, with only the team added */

create or replace function public.save_quote(p_business uuid, p_quote uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes%rowtype;
  v_name text := left(trim(coalesce(p_data ->> 'first_name', '')), 30);
  v_phone text := coalesce(p_data ->> 'phone', '');
  v_title text := left(trim(coalesce(p_data ->> 'title', '')), 60);
  v_start timestamptz;
  v_whole boolean := coalesce((p_data ->> 'whole_day')::boolean, true);
  v_minutes int := coalesce((p_data ->> 'minutes')::int, 60);
  v_place text := nullif(left(trim(coalesce(p_data ->> 'place', '')), 120), '');
  v_note text := nullif(left(trim(coalesce(p_data ->> 'note', '')), 300), '');
  v_days int := coalesce((p_data ->> 'days')::int, 7);
  v_dep bigint := coalesce((p_data ->> 'deposit_kobo')::bigint, 0);
  v_lines jsonb := '[]'::jsonb;
  v_total bigint := 0;
  l jsonb;
  v_label text;
  v_kobo bigint;
  v_parts jsonb;
  old public.quotes%rowtype;
  -- Bring a team: [{member_id, kobo}]. Missing (code from before) leaves the team as it is.
  v_has_team boolean := jsonb_typeof(p_data -> 'team') = 'array';
  v_team bigint := 0;
  v_kind text;
begin
  perform private.owner_or_raise(p_business);
  if v_name = '' then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  if char_length(v_title) < 2 then
    return jsonb_build_object('kind', 'bad_title');
  end if;
  begin
    v_start := (p_data ->> 'starts_at')::timestamptz;
  exception when others then
    v_start := null;
  end;
  if v_start is null or v_start < now() or v_start > now() + interval '3 years' then
    return jsonb_build_object('kind', 'bad_time');
  end if;
  if not v_whole and (v_minutes < 15 or v_minutes > 720) then
    return jsonb_build_object('kind', 'bad_time');
  end if;
  if jsonb_typeof(p_data -> 'lines') <> 'array' then
    return jsonb_build_object('kind', 'bad_lines');
  end if;
  for l in select * from jsonb_array_elements(p_data -> 'lines') loop
    v_label := left(trim(coalesce(l ->> 'label', '')), 60);
    begin
      v_kobo := (l ->> 'kobo')::bigint;
    exception when others then
      v_kobo := null;
    end;
    if v_label = '' and coalesce(v_kobo, 0) = 0 then
      continue;
    end if;
    if v_label = '' or v_kobo is null or v_kobo < 0 or v_kobo > 1000000000 then
      return jsonb_build_object('kind', 'bad_lines');
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', v_label, 'kobo', v_kobo));
    v_total := v_total + v_kobo;
  end loop;
  if jsonb_array_length(v_lines) = 0 or jsonb_array_length(v_lines) > 20 or v_total > 1000000000 then
    return jsonb_build_object('kind', 'bad_lines');
  end if;
  -- What the team gets is on top of the owner's own lines: together they're what the customer pays.
  if v_has_team then
    v_kind := private.team_problem(p_business, p_quote, p_data -> 'team');
    if v_kind is not null then
      return jsonb_build_object('kind', v_kind);
    end if;
    select coalesce(sum((x ->> 'kobo')::bigint), 0) into v_team from jsonb_array_elements(p_data -> 'team') x;
  elsif p_quote is not null then
    select coalesce(sum(t.kobo), 0) into v_team from public.quote_team t where t.quote_id = p_quote and t.removed_at is null;
  end if;
  v_total := v_total + v_team;
  if v_total > 1000000000 then
    return jsonb_build_object('kind', 'bad_lines');
  end if;
  if v_dep < 0 or v_dep > v_total or (v_dep > 0 and v_dep < 100000) then
    return jsonb_build_object('kind', 'bad_deposit');
  end if;
  v_parts := private.clean_parts(p_data -> 'parts', v_total - v_dep, v_dep, v_start);
  if v_parts is null then
    return jsonb_build_object('kind', 'bad_parts');
  end if;
  v_days := least(greatest(v_days, 1), 30);

  if p_quote is not null then
    select * into q from public.quotes where id = p_quote and business_id = p_business for update;
    if q.id is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
    if private.quote_state(q) ->> 'status' in ('booked', 'paying') then
      return jsonb_build_object('kind', 'locked');
    end if;
    old := q;
    update public.quotes
    set first_name = v_name, phone = v_phone, title = v_title, starts_at = v_start, whole_day = v_whole,
        minutes = case when v_whole then 60 else v_minutes end, place = v_place, lines = v_lines, total_kobo = v_total,
        deposit_kobo = v_dep, parts = v_parts, note = v_note, show_team = coalesce((p_data ->> 'show_team')::boolean, show_team), valid_until = now() + make_interval(days => v_days), cancelled_at = null,
        updated_at = now()
    where id = q.id
    returning * into q;
  else
    insert into public.quotes (business_id, first_name, phone, title, starts_at, whole_day, minutes, place, lines,
                               total_kobo, deposit_kobo, parts, note, show_team, valid_until)
    values (p_business, v_name, v_phone, v_title, v_start, v_whole, case when v_whole then 60 else v_minutes end, v_place,
            v_lines, v_total, v_dep, v_parts, v_note, coalesce((p_data ->> 'show_team')::boolean, true), now() + make_interval(days => v_days))
    returning * into q;
  end if;
  if v_has_team then
    perform private.set_team(q.id, p_data -> 'team');
  end if;
  -- They said yes to that day, time and place: a change is asked again.
  if old.id is not null and (old.starts_at, old.whole_day, old.minutes, coalesce(old.place, '')) is distinct from (q.starts_at, q.whole_day, q.minutes, coalesce(q.place, '')) then
    update public.quote_team set answer = null, answered_at = null, asked_at = null, told_at = null
    where quote_id = q.id and removed_at is null and paid_at is null;
  end if;
  return jsonb_build_object('kind', 'saved', 'id', q.id, 'token', q.token);
end;
$$;

create or replace function public.my_quotes(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'token', q.token, 'first_name', q.first_name, 'phone', q.phone, 'title', q.title,
      'starts_at', q.starts_at, 'whole_day', q.whole_day, 'minutes', q.minutes, 'place', q.place, 'lines', q.lines,
      'total_kobo', q.total_kobo, 'deposit_kobo', q.deposit_kobo, 'parts', q.parts, 'note', q.note, 'valid_until', q.valid_until,
      'team', private.team_json(q.id), 'show_team', q.show_team, 'job', private.quote_job(q.id),
      'sent_at', q.sent_at, 'created_at', q.created_at,
      -- The day or time already went to someone else: the owner is told before sending.
      'taken', q.cancelled_at is null and q.valid_until > now() and private.quote_taken(q, null))
      || private.quote_state(q) order by q.created_at desc)
    from public.quotes q where q.business_id = p_business and q.created_at > now() - interval '400 days'), '[]'::jsonb);
end;
$$;

create or replace function public.quote_page(p_token text, p_mode text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q public.quotes%rowtype;
  v_route text;
  max_k int;
begin
  select * into q from public.quotes where token = p_token;
  if q.id is null then
    return null;
  end if;
  if q.deposit_kobo > 0 then
    v_route := private.pay_route(q.business_id, coalesce(p_mode, ''));
    select max_kobo into max_k from public.business_payments where business_id = q.business_id;
    if v_route = 'paystack' and q.deposit_kobo > coalesce(max_k, q.deposit_kobo) then
      v_route := null;
    end if;
  end if;
  return jsonb_build_object(
    'business_id', q.business_id, 'slug', (select slug from public.businesses where id = q.business_id), 'first_name', q.first_name, 'title', q.title, 'starts_at', q.starts_at,
    'whole_day', q.whole_day, 'minutes', q.minutes, 'place', q.place,
    -- With a team the customer sees one price: the lines come without theirs, so nobody can work out
    -- what each person gets. Names only of people who said yes, and only if the owner shows them.
    'lines', case when private.quote_one_price(q) then (select jsonb_agg(jsonb_build_object('label', l ->> 'label', 'kobo', 0)) from jsonb_array_elements(q.lines) l) else q.lines end,
    'one_price', private.quote_one_price(q),
    'team', (select jsonb_agg(jsonb_build_object('does', t.does, 'name', case when q.show_team and t.answer = 'in' then t.name end) order by t.created_at, t.id)
             from public.quote_team t where t.quote_id = q.id and t.removed_at is null),
    'total_kobo', q.total_kobo,
    'deposit_kobo', q.deposit_kobo, 'parts', q.parts, 'note', q.note, 'valid_until', q.valid_until, 'pay_by', v_route,
    'taken', private.quote_state(q) ->> 'status' not in ('booked', 'paying') and private.quote_taken(q, null)
  ) || private.quote_state(q);
end;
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
          -- Pay for a job on someone else's team: money in, not a customer.
          'team_job', exists (select 1 from public.quote_team t where t.member_sale_id = s.id),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                                from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb))
        order by s.at)
      from public.sales s
      where s.business_id = p_business and s.at >= since
        and not exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id))), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'kind', e.kind, 'kobo', e.kobo,
          'pay_to', coalesce((select p.name from public.team_payouts t join public.booking_people p on p.id = t.person_id where t.expense_id = e.id limit 1), (select t.name from public.quote_team t where t.expense_id = e.id limit 1))) order by e.at)
      from public.expenses e where e.business_id = p_business and e.at >= since), '[]'::jsonb),
    'regular', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at is null), '[]'::jsonb),
    -- Stopped ones still count on the days before they were stopped. Their own key, so code from before
    -- this never counts them after.
    'stopped', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at, 'until', r.ended_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at >= since), '[]'::jsonb),
    'pay_links', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'paid_at', l.paid_at, 'kobo', l.paid_kobo, 'note', l.note, 'claim_id', l.claim_id,
          'name', coalesce(l.customer_name, d.first_name), 'phone', coalesce(l.phone, d.phone)) order by l.paid_at)
      from public.pay_links l left join public.leads d on d.id = l.lead_id
      where l.business_id = p_business and l.status = 'paid' and l.sale_id is null and l.paid_at >= since and l.paystack_mode = 'live'
        and not private.link_on_booking(l.id)), '[]'::jsonb));
end;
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
      from public.customer_packages c join public.businesses z on z.id = c.business_id where c.phone = p_phone), '[]'),
    'circles', coalesce((
      select jsonb_agg(jsonb_build_object('business', z.name, 'does', m.does, 'at', m.created_at) order by m.created_at desc)
      from public.circle_members m join public.businesses z on z.id = m.business_id where m.phone = p_phone), '[]')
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
                             'packages', jsonb_array_length(result -> 'packages'),
                             'circles', jsonb_array_length(result -> 'circles')),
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
