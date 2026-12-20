-- Quotes (19 Dec 2026, step 1: the quote alone, no trials or paying in parts). A bride messages
-- the artist, they agree what she needs, and the owner sends a quote: who, the day and call time,
-- where, the lines with their prices, the total and the deposit that holds the date. The bride
-- opens it at /qt/<token> in the business's colours and pays the deposit the usual way (a transfer
-- to the business or Paystack); accepting makes a held booking (source 'owner', since the price was
-- agreed in a chat, with bookings.quote_id), so the pass, Check payments, the Calendar and Money
-- work as for any booking. A whole-day quote blocks the day once paid; two brides can't both
-- hold the same day. "They paid me directly" books it with the deposit recorded by hand.

-- The bride's page lives at /qt/<token>, so no business page can take /qt.
insert into public.reserved_slugs (slug) values ('qt') on conflict do nothing;

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  first_name text not null check (char_length(first_name) between 1 and 30),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  title text not null check (char_length(title) between 2 and 60),
  starts_at timestamptz not null,
  whole_day boolean not null default true,
  minutes int not null default 60 check (minutes between 15 and 720),
  place text check (char_length(place) <= 120),
  -- [{label, kobo}], 1 to 20 lines.
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 20),
  total_kobo int not null check (total_kobo between 0 and 1000000000),
  deposit_kobo int not null default 0 check (deposit_kobo >= 0 and deposit_kobo <= total_kobo),
  note text check (char_length(note) <= 300),
  valid_until timestamptz not null,
  cancelled_at timestamptz,
  sent_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quotes_business on public.quotes (business_id, created_at desc);
create index quotes_phone on public.quotes (phone);
-- Functions only: no policies.
alter table public.quotes enable row level security;
revoke all on public.quotes from anon, authenticated;

alter table public.bookings add column quote_id uuid references public.quotes (id) on delete set null;
create index bookings_quote on public.bookings (quote_id) where quote_id is not null;

-- Where a quote stands: booked (paid or booked by the owner), paying (the bride's hold is live),
-- cancelled, ended (its price ran out) or waiting.
create function private.quote_state(q public.quotes) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
begin
  select * into b from public.bookings
  where quote_id = q.id and (status in ('booked', 'arrived', 'no_show') or (status = 'held' and hold_expires_at > now()))
  order by case when status = 'held' then 1 else 0 end, created_at desc limit 1;
  if b.id is not null then
    return jsonb_build_object('status', case when b.status = 'held' then 'paying' else 'booked' end,
      'booking_id', b.id, 'booking_token', b.view_token, 'pay_by', b.pay_by,
      'sent_it', b.transfer_sent_at is not null);
  end if;
  return jsonb_build_object('status', case when q.cancelled_at is not null then 'cancelled'
                                           when q.valid_until <= now() then 'ended' else 'waiting' end);
end;
$$;

-- Is the quote's time free? A whole day is taken by another whole-day booking (another bride);
-- a set time follows the usual capacity. The owner chose the time, so hours and blocks don't apply.
create function private.quote_taken(q public.quotes, p_ignore uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz := ((q.starts_at at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
  cap int;
begin
  if q.whole_day then
    return exists (
      select 1 from public.bookings b
      where b.business_id = q.business_id and b.event_day and b.id is distinct from p_ignore
        and private.booking_counts(b.status, b.hold_expires_at)
        and coalesce(b.busy_from, b.starts_at) < v_from + interval '1 day' and coalesce(b.busy_to, b.ends_at) > v_from);
  end if;
  select capacity into cap from public.booking_settings where business_id = q.business_id;
  -- Another bride's day, or as many bookings at that time as the owner takes at once.
  return exists (
      select 1 from public.bookings b
      where b.business_id = q.business_id and b.event_day and b.id is distinct from p_ignore
        and private.booking_counts(b.status, b.hold_expires_at)
        and coalesce(b.busy_from, b.starts_at) < q.starts_at + make_interval(mins => q.minutes)
        and coalesce(b.busy_to, b.ends_at) > q.starts_at)
    or (select count(*) from public.bookings b
        where b.business_id = q.business_id and b.id is distinct from p_ignore
          and private.booking_counts(b.status, b.hold_expires_at)
          and coalesce(b.busy_from, b.starts_at) < q.starts_at + make_interval(mins => q.minutes)
          and coalesce(b.busy_to, b.ends_at) > q.starts_at) >= coalesce(cap, 1);
end;
$$;

-- The owner makes or changes a quote (owner only). Changing keeps its link, so the bride's page
-- updates; a booked quote can't change. Answers {kind: 'saved', id, token} or what's wrong.
create function public.save_quote(p_business uuid, p_quote uuid, p_data jsonb) returns jsonb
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
  if v_dep < 0 or v_dep > v_total or (v_dep > 0 and v_dep < 100000) then
    return jsonb_build_object('kind', 'bad_deposit');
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
    update public.quotes
    set first_name = v_name, phone = v_phone, title = v_title, starts_at = v_start, whole_day = v_whole,
        minutes = case when v_whole then 60 else v_minutes end, place = v_place, lines = v_lines, total_kobo = v_total,
        deposit_kobo = v_dep, note = v_note, valid_until = now() + make_interval(days => v_days), cancelled_at = null,
        updated_at = now()
    where id = q.id
    returning * into q;
  else
    insert into public.quotes (business_id, first_name, phone, title, starts_at, whole_day, minutes, place, lines,
                               total_kobo, deposit_kobo, note, valid_until)
    values (p_business, v_name, v_phone, v_title, v_start, v_whole, case when v_whole then 60 else v_minutes end, v_place,
            v_lines, v_total, v_dep, v_note, now() + make_interval(days => v_days))
    returning * into q;
  end if;
  return jsonb_build_object('kind', 'saved', 'id', q.id, 'token', q.token);
end;
$$;

-- Send tapped (owner only): the owner's WhatsApp opened with the quote. Tikka can't see it go.
create function public.mark_quote_sent(p_quote uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_biz uuid;
begin
  select business_id into v_biz from public.quotes where id = p_quote;
  if v_biz is null then
    return;
  end if;
  perform private.owner_or_raise(v_biz);
  update public.quotes set sent_at = now() where id = p_quote;
end;
$$;

-- Cancel a quote (owner only). A bride paying right now loses her hold; a booked quote is
-- cancelled from the Calendar instead.
create function public.cancel_quote(p_quote uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes%rowtype;
begin
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null then
    return 'not_found';
  end if;
  perform private.owner_or_raise(q.business_id);
  if private.quote_state(q) ->> 'status' = 'booked' then
    return 'booked';
  end if;
  update public.bookings set status = 'cancelled', cancelled_at = now()
  where quote_id = q.id and status = 'held';
  update public.quotes set cancelled_at = now(), updated_at = now() where id = q.id;
  return 'cancelled';
end;
$$;

-- The owner's quotes (owner only), newest first, with where each stands.
create function public.my_quotes(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'token', q.token, 'first_name', q.first_name, 'phone', q.phone, 'title', q.title,
      'starts_at', q.starts_at, 'whole_day', q.whole_day, 'minutes', q.minutes, 'place', q.place, 'lines', q.lines,
      'total_kobo', q.total_kobo, 'deposit_kobo', q.deposit_kobo, 'note', q.note, 'valid_until', q.valid_until,
      'sent_at', q.sent_at, 'created_at', q.created_at,
      -- The day or time already went to someone else: the owner is told before sending.
      'taken', q.cancelled_at is null and q.valid_until > now() and private.quote_taken(q, null))
      || private.quote_state(q) order by q.created_at desc)
    from public.quotes q where q.business_id = p_business and q.created_at > now() - interval '400 days'), '[]'::jsonb);
end;
$$;

-- The bride's page (server only, by its token): never the number. How she'd pay: a transfer to
-- the business, Paystack (then an email for the receipt), or neither (she messages the owner).
create function public.quote_page(p_token text, p_mode text) returns jsonb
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
    'whole_day', q.whole_day, 'minutes', q.minutes, 'place', q.place, 'lines', q.lines, 'total_kobo', q.total_kobo,
    'deposit_kobo', q.deposit_kobo, 'note', q.note, 'valid_until', q.valid_until, 'pay_by', v_route,
    'taken', private.quote_state(q) ->> 'status' not in ('booked', 'paying') and private.quote_taken(q, null)
  ) || private.quote_state(q);
end;
$$;

-- The bride accepts (server only): a held booking for the quote's time and price, holding the date
-- while she pays the deposit (a transfer keeps it 30 minutes, Paystack 10, as for any booking).
-- No deposit books it straight away. Accepting again while paying answers the same booking.
create function public.accept_quote(p_token text, p_mode text, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes%rowtype;
  st jsonb;
  v_route text;
  v_card boolean := false;
  max_k int;
  o public.business_payouts%rowtype;
  bk public.bookings%rowtype;
  v_from timestamptz;
  v_to timestamptz;
  v_end timestamptz;
  v_code text;
  v_detail text;
begin
  select * into q from public.quotes where token = p_token for update;
  if q.id is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  st := private.quote_state(q);
  if st ->> 'status' = 'booked' then
    return jsonb_build_object('kind', 'booked', 'again', true, 'token', st ->> 'booking_token', 'id', st ->> 'booking_id');
  end if;
  if st ->> 'status' = 'paying' then
    return jsonb_build_object('kind', 'pay', 'token', st ->> 'booking_token', 'id', st ->> 'booking_id', 'pay_by', st ->> 'pay_by');
  end if;
  if q.cancelled_at is not null then
    return jsonb_build_object('kind', 'cancelled');
  end if;
  if q.valid_until <= now() then
    return jsonb_build_object('kind', 'ended');
  end if;
  if q.starts_at <= now() then
    return jsonb_build_object('kind', 'ended');
  end if;
  if exists (select 1 from public.businesses where id = q.business_id and suspended) then
    return jsonb_build_object('kind', 'off');
  end if;
  -- One booking at a time per business, so the last place (or the day) can't go twice.
  perform 1 from public.booking_settings where business_id = q.business_id for update;
  if private.quote_taken(q, null) then
    return jsonb_build_object('kind', 'taken');
  end if;
  if q.deposit_kobo > 0 then
    v_route := private.pay_route(q.business_id, coalesce(p_mode, ''));
    select max_kobo into max_k from public.business_payments where business_id = q.business_id;
    if v_route is null or (v_route = 'paystack' and q.deposit_kobo > coalesce(max_k, q.deposit_kobo)) then
      return jsonb_build_object('kind', 'no_pay');
    end if;
    v_card := v_route = 'transfer' and private.card_too(q.business_id, coalesce(p_mode, ''));
    if v_route = 'paystack' and coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
      return jsonb_build_object('kind', 'bad_email');
    end if;
  end if;

  if q.whole_day then
    v_from := ((q.starts_at at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
    v_to := v_from + interval '1 day';
    v_end := least(q.starts_at + interval '3 hours', v_to);
  else
    v_from := q.starts_at;
    v_end := q.starts_at + make_interval(mins => q.minutes);
    v_to := v_end;
  end if;
  select left(string_agg((l ->> 'label') || ' ₦' || to_char(((l ->> 'kobo')::bigint / 100), 'FM999,999,999,990'), ' · '), 200)
  into v_detail from jsonb_array_elements(q.lines) l;
  loop
    v_code := private.booking_code();
    exit when not exists (select 1 from public.bookings where code = v_code);
  end loop;
  insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, lead_id,
                               source, future_offers, code, view_token, price_kobo, price_kind, detail, home_area,
                               event_day, busy_from, busy_to, quote_id)
  values (q.business_id, null, q.title, greatest(15, (extract(epoch from (v_end - q.starts_at)) / 60)::int), q.starts_at, v_end,
          q.first_name, q.phone, private.booking_lead(q.business_id, q.phone, q.first_name), 'owner', false, v_code,
          encode(extensions.gen_random_bytes(12), 'hex'), q.total_kobo, 'fixed', v_detail, q.place,
          q.whole_day, v_from, v_to, q.id)
  returning * into bk;
  if q.deposit_kobo = 0 then
    return jsonb_build_object('kind', 'booked', 'token', bk.view_token, 'id', bk.id);
  end if;
  select * into o from public.business_payouts where business_id = q.business_id;
  update public.bookings
  set status = 'held',
      hold_expires_at = now() + case when v_route = 'transfer' then private.transfer_hold() else interval '10 minutes' end,
      terms_shown_at = now(), deposit_kobo = q.deposit_kobo, deposit_counts = true,
      deposit_email = nullif(left(trim(coalesce(p_email, '')), 120), ''),
      deposit_subaccount = case when v_route = 'paystack' or v_card then o.subaccount_code end,
      deposit_mode = case when v_route = 'paystack' or v_card then o.paystack_mode end,
      pay_by = v_route,
      transfer_account = case when v_route = 'transfer' then private.transfer_account(q.business_id) end
  where id = bk.id;
  return jsonb_build_object('kind', 'pay', 'token', bk.view_token, 'id', bk.id, 'pay_by', v_route, 'deposit_kobo', q.deposit_kobo);
end;
$$;

-- "They paid me directly" (owner only): books the quote with what they paid by hand (0 for
-- nothing yet), on the day they paid. The owner decides, so a taken day doesn't stop it.
create function public.book_quote(p_quote uuid, p_kobo int, p_method text, p_paid_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.quotes%rowtype;
  st jsonb;
  bk public.bookings%rowtype;
  v_from timestamptz;
  v_to timestamptz;
  v_end timestamptz;
  v_code text;
  v_detail text;
  v_at timestamptz := coalesce(p_paid_at, now());
begin
  select * into q from public.quotes where id = p_quote for update;
  if q.id is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(q.business_id);
  st := private.quote_state(q);
  if st ->> 'status' = 'booked' then
    return jsonb_build_object('kind', 'already', 'token', st ->> 'booking_token', 'id', st ->> 'booking_id');
  end if;
  if coalesce(p_kobo, 0) < 0 or coalesce(p_kobo, 0) > q.total_kobo then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  if coalesce(p_kobo, 0) > 0 and p_method not in ('cash', 'transfer', 'card') then
    return jsonb_build_object('kind', 'bad_method');
  end if;
  if v_at > now() + interval '10 minutes' or v_at < now() - interval '180 days' then
    return jsonb_build_object('kind', 'bad_date');
  end if;
  -- A bride paying online right now: her hold goes, this booking replaces it.
  update public.bookings set status = 'cancelled', cancelled_at = now() where quote_id = q.id and status = 'held';

  if q.whole_day then
    v_from := ((q.starts_at at time zone 'Africa/Lagos')::date)::timestamp at time zone 'Africa/Lagos';
    v_to := v_from + interval '1 day';
    v_end := least(q.starts_at + interval '3 hours', v_to);
  else
    v_from := q.starts_at;
    v_end := q.starts_at + make_interval(mins => q.minutes);
    v_to := v_end;
  end if;
  select left(string_agg((l ->> 'label') || ' ₦' || to_char(((l ->> 'kobo')::bigint / 100), 'FM999,999,999,990'), ' · '), 200)
  into v_detail from jsonb_array_elements(q.lines) l;
  loop
    v_code := private.booking_code();
    exit when not exists (select 1 from public.bookings where code = v_code);
  end loop;
  insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, lead_id,
                               source, future_offers, code, view_token, created_by, price_kobo, price_kind, detail, home_area,
                               event_day, busy_from, busy_to, quote_id,
                               deposit_paid_kobo, deposit_paid_at, deposit_method, deposit_counts)
  values (q.business_id, null, q.title, greatest(15, (extract(epoch from (v_end - q.starts_at)) / 60)::int), q.starts_at, v_end,
          q.first_name, q.phone, private.booking_lead(q.business_id, q.phone, q.first_name), 'owner', false, v_code,
          encode(extensions.gen_random_bytes(12), 'hex'), auth.uid(), q.total_kobo, 'fixed', v_detail, q.place,
          q.whole_day, v_from, v_to, q.id,
          nullif(coalesce(p_kobo, 0), 0), case when coalesce(p_kobo, 0) > 0 then least(v_at, now()) end,
          case when coalesce(p_kobo, 0) > 0 then p_method end, true)
  returning * into bk;
  return jsonb_build_object('kind', 'booked', 'token', bk.view_token, 'id', bk.id);
end;
$$;

revoke all on function private.quote_state(public.quotes), private.quote_taken(public.quotes, uuid) from public, anon, authenticated;
revoke all on function public.save_quote(uuid, uuid, jsonb), public.mark_quote_sent(uuid), public.cancel_quote(uuid),
  public.my_quotes(uuid), public.book_quote(uuid, int, text, timestamptz) from public, anon;
grant execute on function public.save_quote(uuid, uuid, jsonb), public.mark_quote_sent(uuid), public.cancel_quote(uuid),
  public.my_quotes(uuid), public.book_quote(uuid, int, text, timestamptz) to authenticated;
revoke all on function public.quote_page(text, text), public.accept_quote(text, text, text) from public, anon, authenticated;
grant execute on function public.quote_page(text, text), public.accept_quote(text, text, text) to service_role;

-- Forgetting a person also deletes their quotes. Everything else as in 20261231370000_bring_a_friend.sql.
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
