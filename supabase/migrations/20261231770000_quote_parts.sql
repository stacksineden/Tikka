-- Quotes paid in parts (23 Dec 2026, Tikka Plus phase 3, docs/INSTALMENTS.md). A bride paying
-- ₦500,000 for a wedding pays a deposit, then the rest in parts before the day. A quote can carry up
-- to 4 parts with their dates (quotes.parts); accepting it puts the plan on the booking
-- (bookings.plan). bookings.deposit_paid_kobo stays "everything paid before the visit", so every
-- bill, pass and counter screen keeps adding up; each payment after the first is also a row in
-- booking_payments, so Money counts it on the day it came in. The first payment is
-- deposit_paid_kobo less those rows, on deposit_paid_at. A bride pays a part through a payment link
-- made for it (pay_links.part), so transfers, "I've sent it", Check payments, Paystack and receipts
-- work as they do already. A late part never cancels anything. Bookings without a plan don't change.
-- Free for every business; the reminders are Tikka Plus (lib/jobs.ts).

-- [{kobo, due: 'YYYY-MM-DD'}], after the deposit, in date order; [] pays the rest on the day.
alter table public.quotes add column parts jsonb not null default '[]'::jsonb check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) <= 4);
-- {hold: kobo, parts: [{kobo, due}]}, copied from the quote when it's booked.
alter table public.bookings add column plan jsonb;
-- Made for a part of a booking's plan (always with booking_id).
alter table public.pay_links add column part boolean not null default false;
-- A wedding's part can be more than ₦1,000,000; quotes stop at ₦10,000,000.
alter table public.pay_links drop constraint pay_links_amount_kobo_check;
alter table public.pay_links add constraint pay_links_amount_kobo_check check (amount_kobo between 10000 and 1000000000);

create table public.booking_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  kobo int not null check (kobo between 100 and 1000000000),
  method text not null check (method in ('cash', 'transfer', 'card', 'pay_link')),
  paid_at timestamptz not null default now(),
  -- Paid through a link: that link's own sale and receipt are left out of the ledger.
  pay_link uuid unique references public.pay_links (id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index booking_payments_booking on public.booking_payments (booking_id, paid_at);
create index booking_payments_business on public.booking_payments (business_id, paid_at);
-- Functions only: no policies.
alter table public.booking_payments enable row level security;
revoke all on public.booking_payments from anon, authenticated;

-- What was paid after the first payment.
create function private.later_paid(p_booking uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(kobo), 0) from public.booking_payments where booking_id = p_booking;
$$;

-- Later payments as the app reads them, oldest first.
create function private.later_payments(p_booking uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', paid_at, 'kobo', kobo, 'method', method) order by paid_at, created_at), '[]'::jsonb)
  from public.booking_payments where booking_id = p_booking;
$$;

-- A payment link counted on a booking (its deposit, or a later payment), so not a sale of its own.
create function private.link_on_booking(p_link uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings k where k.deposit_pay_link = p_link)
      or exists (select 1 from public.booking_payments x where x.pay_link = p_link);
$$;

-- The parts of a quote, tidied: [] for none, null when they're wrong (they don't add up to the
-- rest, there's no deposit, one is under ₦1,000, or the dates aren't in order before the day).
create function private.clean_parts(p_parts jsonb, p_rest bigint, p_deposit bigint, p_start timestamptz) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  x jsonb;
  v_out jsonb := '[]'::jsonb;
  v_sum bigint := 0;
  v_kobo bigint;
  v_due date;
  v_last date := (now() at time zone 'Africa/Lagos')::date;
  v_day date := (p_start at time zone 'Africa/Lagos')::date;
begin
  if p_parts is null or jsonb_typeof(p_parts) <> 'array' or jsonb_array_length(p_parts) = 0 then
    return '[]'::jsonb;
  end if;
  if jsonb_array_length(p_parts) > 4 or p_deposit <= 0 then
    return null;
  end if;
  for x in select * from jsonb_array_elements(p_parts) loop
    begin
      v_kobo := (x ->> 'kobo')::bigint;
      v_due := (x ->> 'due')::date;
    exception when others then
      return null;
    end;
    -- After today (or the part before it), and never after the day itself.
    if v_kobo is null or v_kobo < 100000 or v_due is null or v_due <= v_last or v_due > v_day then
      return null;
    end if;
    v_last := v_due;
    v_sum := v_sum + v_kobo;
    v_out := v_out || jsonb_build_array(jsonb_build_object('kobo', v_kobo, 'due', to_char(v_due, 'YYYY-MM-DD')));
  end loop;
  if v_sum <> p_rest then
    return null;
  end if;
  return v_out;
end;
$$;

-- What the plan says should be paid by a day and isn't yet (kobo). Extras added to the bill since
-- aren't in the plan: they're paid on the day.
create function private.plan_due(p_plan jsonb, p_price int, p_paid int, p_day date) returns bigint
language sql immutable set search_path = '' as $$
  select case when p_plan is null then 0 else greatest(0, least(
      coalesce(p_price, 0)::bigint,
      coalesce((p_plan ->> 'hold')::bigint, 0)
        + coalesce((select sum((x ->> 'kobo')::bigint) from jsonb_array_elements(p_plan -> 'parts') x where (x ->> 'due')::date <= p_day), 0)
    ) - coalesce(p_paid, 0)) end;
$$;

-- The next payment on the plan: the first step not fully paid. Null when the plan is paid.
create function private.plan_next(p_plan jsonb, p_price int, p_paid int) returns bigint
language plpgsql immutable set search_path = '' as $$
declare
  v_cum bigint;
  x jsonb;
begin
  if p_plan is null then
    return null;
  end if;
  v_cum := coalesce((p_plan ->> 'hold')::bigint, 0);
  if least(v_cum, coalesce(p_price, 0)) > coalesce(p_paid, 0) then
    return least(v_cum, p_price) - coalesce(p_paid, 0);
  end if;
  for x in select * from jsonb_array_elements(p_plan -> 'parts') loop
    v_cum := v_cum + (x ->> 'kobo')::bigint;
    if least(v_cum, coalesce(p_price, 0)) > coalesce(p_paid, 0) then
      return least(v_cum, p_price) - coalesce(p_paid, 0);
    end if;
  end loop;
  return null;
end;
$$;

-- A quote's booking takes the quote's plan, however it's booked (accept_quote(), book_quote()).
create function private.booking_plan_from_quote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select jsonb_build_object('hold', q.deposit_kobo, 'parts', q.parts) into new.plan
  from public.quotes q where q.id = new.quote_id and jsonb_array_length(q.parts) > 0;
  return new;
end;
$$;
create trigger booking_takes_quote_plan before insert on public.bookings
  for each row when (new.quote_id is not null) execute function private.booking_plan_from_quote();

-- A later payment came in: the total goes up, and any other open link for a part stops working, so
-- the same money can't be paid (or confirmed) twice.
create function private.booking_payment_in() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings set deposit_paid_kobo = coalesce(deposit_paid_kobo, 0) + new.kobo, deposit_counts = true where id = new.booking_id;
  update public.pay_links set status = 'cancelled', cancelled_at = now()
  where booking_id = new.booking_id and status = 'open' and id is distinct from new.pay_link;
  return null;
end;
$$;
create trigger booking_payment_in after insert on public.booking_payments
  for each row execute function private.booking_payment_in();

-- The visit was settled on Today: what's left is on that bill now, so a part's link closes.
create function private.settled_closes_parts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.pay_links set status = 'cancelled', cancelled_at = now()
  where booking_id = new.booking_id and status = 'open' and part;
  return null;
end;
$$;
create trigger settled_closes_parts after insert or update of booking_id on public.sales
  for each row when (new.booking_id is not null) execute function private.settled_closes_parts();

-- A paid link made for a booking: its deposit when it has none yet, else a part of its plan.
create or replace function private.booking_deposit_from_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  k public.bookings%rowtype;
begin
  select * into k from public.bookings where id = new.booking_id and business_id = new.business_id for update;
  if k.id is null or k.status not in ('booked', 'arrived') or exists (select 1 from public.sales s where s.booking_id = k.id) then
    return null;
  end if;
  if k.deposit_paid_kobo is null then
    update public.bookings
    set deposit_paid_kobo = new.paid_kobo, deposit_paid_at = new.paid_at, deposit_method = 'pay_link',
        deposit_pay_link = new.id, deposit_counts = true
    where id = k.id;
  elsif new.part then
    insert into public.booking_payments (booking_id, business_id, kobo, method, paid_at, pay_link)
    values (k.id, k.business_id, new.paid_kobo, 'pay_link', new.paid_at, new.id);
  end if;
  return null;
end;
$$;

-- "Add a payment" (owner only): a part they paid the owner directly, on the day they paid.
create function public.add_booking_payment(p_business uuid, p_booking uuid, p_kobo int, p_method text, p_paid_at timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_at timestamptz := coalesce(p_paid_at, now());
begin
  perform private.owner_or_raise(p_business);
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if b.id is null then
    return 'not_found';
  end if;
  if b.status not in ('booked', 'arrived') then
    return 'cancelled';
  end if;
  if b.plan is null then
    return 'no_plan';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  if p_method is null or p_method not in ('cash', 'transfer', 'card') then
    return 'bad_method';
  end if;
  if v_at > now() + interval '10 minutes' or v_at < now() - interval '180 days' then
    return 'bad_date';
  end if;
  if p_kobo is null or p_kobo < 100 or p_kobo > coalesce(b.price_kobo, 0) - coalesce(b.deposit_paid_kobo, 0) then
    return 'bad_amount';
  end if;
  if b.deposit_paid_kobo is null then
    update public.bookings
    set deposit_paid_kobo = p_kobo, deposit_paid_at = least(v_at, now()), deposit_method = p_method, deposit_counts = true
    where id = b.id;
  else
    insert into public.booking_payments (booking_id, business_id, kobo, method, paid_at)
    values (b.id, b.business_id, p_kobo, p_method, least(v_at, now()));
  end if;
  return 'saved';
end;
$$;

-- A payment added by mistake, taken back (owner only). Ones paid through a link stay.
create function public.remove_booking_payment(p_business uuid, p_payment uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  x public.booking_payments%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into x from public.booking_payments where id = p_payment and business_id = p_business for update;
  if x.id is null then
    return 'not_found';
  end if;
  if x.method = 'pay_link' then
    return 'paid_online';
  end if;
  if exists (select 1 from public.sales where booking_id = x.booking_id) then
    return 'settled';
  end if;
  delete from public.booking_payments where id = x.id;
  update public.bookings set deposit_paid_kobo = deposit_paid_kobo - x.kobo where id = x.booking_id;
  return 'removed';
end;
$$;

-- The bride pays the next part, or everything left (server only, by her pass): the link to pay it
-- with. One open at a time: the same amount gives it back, and one she says she's paid stays until
-- the owner answers.
create function public.pay_booking_part(p_token text, p_all boolean, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  l public.pay_links%rowtype;
  o public.business_payouts%rowtype;
  v_route text;
  v_left bigint;
  v_kobo bigint;
  v_max int;
  v_token text;
begin
  select * into b from public.bookings where view_token = p_token for update;
  if b.id is null or b.plan is null then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if b.status not in ('booked', 'arrived') then
    return jsonb_build_object('kind', 'cancelled');
  end if;
  if exists (select 1 from public.sales where booking_id = b.id) then
    return jsonb_build_object('kind', 'settled');
  end if;
  v_left := coalesce(b.price_kobo, 0) - coalesce(b.deposit_paid_kobo, 0);
  if v_left <= 0 then
    return jsonb_build_object('kind', 'paid');
  end if;
  v_kobo := case when coalesce(p_all, false) then v_left else coalesce(private.plan_next(b.plan, b.price_kobo, b.deposit_paid_kobo), v_left) end;
  -- Under ₦100 can't be paid on its own.
  if v_kobo < 10000 then
    v_kobo := v_left;
  end if;
  if v_kobo < 10000 then
    return jsonb_build_object('kind', 'too_small');
  end if;
  select * into l from public.pay_links where booking_id = b.id and status = 'open' order by created_at desc limit 1;
  if l.id is not null and (l.amount_kobo = v_kobo or (l.transfer_sent_at is not null and l.transfer_answer is null)) then
    return jsonb_build_object('kind', 'link', 'token', l.token);
  end if;
  if exists (select 1 from public.businesses where id = b.business_id and suspended) then
    return jsonb_build_object('kind', 'no_pay');
  end if;
  v_route := private.pay_route(b.business_id, coalesce(p_mode, ''));
  select max_kobo into v_max from public.business_payments where business_id = b.business_id;
  -- A transfer goes straight to the business, so Tikka's maximum is only for Paystack.
  if v_route is null or (v_route = 'paystack' and v_kobo > coalesce(v_max, v_kobo)) then
    return jsonb_build_object('kind', 'no_pay');
  end if;
  select * into o from public.business_payouts where business_id = b.business_id;
  loop
    v_token := (select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(private.crypto_random() * 31)::int, 1), '') from generate_series(1, 10));
    exit when not exists (select 1 from public.pay_links where token = v_token);
  end loop;
  update public.pay_links set status = 'cancelled', cancelled_at = now() where booking_id = b.id and status = 'open';
  insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, lead_id, phone, booking_id, part,
                                subaccount_code, paystack_mode, pay_by, transfer_account)
  values (b.business_id, v_token, v_kobo,
          left('Payment for ' || b.service_name || ', ' || to_char(b.starts_at at time zone 'Africa/Lagos', 'FMDy FMDD Mon'), 80),
          nullif(left(trim(b.first_name), 30), ''), b.lead_id, b.phone, b.id, true,
          case when v_route = 'paystack' then o.subaccount_code end, case when v_route = 'paystack' then o.paystack_mode end,
          v_route, case when v_route = 'transfer' then private.transfer_account(b.business_id) end);
  return jsonb_build_object('kind', 'link', 'token', v_token);
end;
$$;

-- The morning brief (server only): how many customers have a part due today or late, per business.
-- Tikka Plus only, like Things to do's reminders.
create function public.parts_due_today() returns table (business_id uuid, n int, kobo bigint)
language sql stable security definer set search_path = '' as $$
  select x.business_id, count(*)::int, sum(x.due)::bigint
  from (
    select b.business_id, private.plan_due(b.plan, b.price_kobo, b.deposit_paid_kobo, (now() at time zone 'Africa/Lagos')::date) as due
    from public.bookings b join public.businesses z on z.id = b.business_id and z.plus_until > now() and not z.suspended
    where b.plan is not null and b.status = 'booked' and b.starts_at > now()
      and not exists (select 1 from public.sales s where s.booking_id = b.id)
  ) x where x.due > 0 group by x.business_id;
$$;

-- "Ada's ₦150,000 is due Saturday" on Things to do.
alter table public.job_marks drop constraint job_marks_kind_check;
alter table public.job_marks add constraint job_marks_kind_check check (kind in ('owed', 'tomorrow', 'quiet', 'status', 'setup', 'report', 'part'));

revoke all on function private.later_paid(uuid), private.later_payments(uuid), private.link_on_booking(uuid),
  private.clean_parts(jsonb, bigint, bigint, timestamptz), private.plan_due(jsonb, int, int, date), private.plan_next(jsonb, int, int),
  private.booking_plan_from_quote(), private.booking_payment_in(), private.settled_closes_parts() from public, anon, authenticated;
revoke all on function public.add_booking_payment(uuid, uuid, int, text, timestamptz), public.remove_booking_payment(uuid, uuid) from public, anon;
grant execute on function public.add_booking_payment(uuid, uuid, int, text, timestamptz), public.remove_booking_payment(uuid, uuid) to authenticated;
revoke all on function public.pay_booking_part(text, boolean, text), public.parts_due_today() from public, anon, authenticated;
grant execute on function public.pay_booking_part(text, boolean, text), public.parts_due_today() to service_role;

-- The rest is existing functions with only the parts added (each from its latest version).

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
    update public.quotes
    set first_name = v_name, phone = v_phone, title = v_title, starts_at = v_start, whole_day = v_whole,
        minutes = case when v_whole then 60 else v_minutes end, place = v_place, lines = v_lines, total_kobo = v_total,
        deposit_kobo = v_dep, parts = v_parts, note = v_note, valid_until = now() + make_interval(days => v_days), cancelled_at = null,
        updated_at = now()
    where id = q.id
    returning * into q;
  else
    insert into public.quotes (business_id, first_name, phone, title, starts_at, whole_day, minutes, place, lines,
                               total_kobo, deposit_kobo, parts, note, valid_until)
    values (p_business, v_name, v_phone, v_title, v_start, v_whole, case when v_whole then 60 else v_minutes end, v_place,
            v_lines, v_total, v_dep, v_parts, v_note, now() + make_interval(days => v_days))
    returning * into q;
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
    'whole_day', q.whole_day, 'minutes', q.minutes, 'place', q.place, 'lines', q.lines, 'total_kobo', q.total_kobo,
    'deposit_kobo', q.deposit_kobo, 'parts', q.parts, 'note', q.note, 'valid_until', q.valid_until, 'pay_by', v_route,
    'taken', private.quote_state(q) ->> 'status' not in ('booked', 'paying') and private.quote_taken(q, null)
  ) || private.quote_state(q);
end;
$$;

create or replace function private.link_deposit_ok(p_booking public.bookings, p_link public.pay_links) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_link.business_id = p_booking.business_id
     and p_link.status = 'paid' and p_link.paid_kobo is not null
     and (p_link.paystack_mode = 'live' or p_link.pay_by = 'transfer')
     and (p_link.booking_id is null or p_link.booking_id = p_booking.id)
     and not exists (select 1 from public.bookings k where k.deposit_pay_link = p_link.id)
     and not exists (select 1 from public.booking_payments x where x.pay_link = p_link.id)
     and p_booking.phone is not null
     and coalesce(p_link.phone, (select s.phone from public.sales s where s.id = p_link.sale_id),
                  (select d.phone from public.leads d where d.id = p_link.lead_id)) = p_booking.phone
     and (p_link.sale_id is null or (
           (select s.booking_id from public.sales s where s.id = p_link.sale_id) is null
       and (select count(*) from public.sale_payments x where x.sale_id = p_link.sale_id) <= 1));
$$;

create or replace function public.record_booking_deposit(p_business uuid, p_booking uuid, p_kobo int, p_method text, p_paid_at timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings%rowtype;
  v_at timestamptz := coalesce(p_paid_at, now());
begin
  perform private.owner_or_raise(p_business);
  select * into b from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then
    return 'not_found';
  end if;
  if b.status in ('cancelled', 'held') then
    return 'cancelled';
  end if;
  if b.deposit_reference is not null or b.deposit_pay_link is not null or b.deposit_method = 'pay_link' then
    return 'paid_online';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  -- Later payments sit on top of it, so it can't change under them.
  if exists (select 1 from public.booking_payments where booking_id = p_booking) then
    return 'has_parts';
  end if;
  if coalesce(p_kobo, 0) = 0 then
    update public.bookings set deposit_paid_kobo = null, deposit_paid_at = null, deposit_method = null where id = p_booking;
    return 'cleared';
  end if;
  if p_kobo < 0 or p_kobo > 1000000000 then
    return 'bad_amount';
  end if;
  if v_at > now() + interval '10 minutes' or v_at < now() - interval '180 days' then
    return 'bad_date';
  end if;
  if p_method not in ('cash', 'transfer', 'card') then
    raise exception 'Paid by cash, transfer or card' using errcode = 'check_violation';
  end if;
  update public.bookings
  set deposit_paid_kobo = p_kobo, deposit_paid_at = least(v_at, now()), deposit_method = p_method, deposit_counts = true
  where id = p_booking;
  return 'saved';
end;
$$;

create or replace function public.answer_link_transfer(p_link uuid, p_received boolean, p_kobo int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.pay_links%rowtype;
  v_sale uuid;
  v_kobo int;
begin
  select * into p from public.pay_links where id = p_link for update;
  if p.id is null or p.pay_by is distinct from 'transfer' then
    return jsonb_build_object('kind', 'not_found');
  end if;
  perform private.owner_or_raise(p.business_id);
  if p.status = 'paid' then
    return jsonb_build_object('kind', 'already', 'answer', 'received');
  end if;
  if p.status <> 'open' then
    return jsonb_build_object('kind', p.status);
  end if;
  if coalesce(p_received, false) and p.booking_id is not null and not p.part and exists (
    select 1 from public.bookings k where k.id = p.booking_id and k.deposit_paid_kobo is not null and k.deposit_pay_link is distinct from p.id
  ) then
    update public.pay_links set status = 'cancelled', cancelled_at = now() where id = p.id;
    return jsonb_build_object('kind', 'booking_paid');
  end if;
  if not coalesce(p_received, false) then
    update public.pay_links set transfer_answer = 'not_received', transfer_answered_at = now(), transfer_answered_by = auth.uid()
    where id = p.id;
    return jsonb_build_object('kind', 'not_received', 'id', p.id);
  end if;
  v_kobo := coalesce(p_kobo, p.amount_kobo);
  if v_kobo < 100 or v_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  update public.pay_links
  set status = 'paid', reference = 'tr_' || p.token, paid_kobo = v_kobo, fee_kobo = 0, tikka_kobo = 0, paid_at = now(),
      transfer_answer = 'received', transfer_answered_at = now(), transfer_answered_by = auth.uid(),
      transfer_sent_at = coalesce(transfer_sent_at, now())
  where id = p.id;
  v_sale := p.sale_id;
  if v_sale is null or not exists (select 1 from public.sales where id = v_sale) then
    insert into public.sales (business_id, name, item, total_kobo, phone)
    values (p.business_id, coalesce(p.customer_name, 'Customer'), left(p.note, 60), case when p.part then v_kobo else greatest(v_kobo, p.amount_kobo) end,
            coalesce(p.phone, (select l.phone from public.leads l where l.id = p.lead_id)))
    returning id into v_sale;
    update public.pay_links set sale_id = v_sale where id = p.id;
  end if;
  insert into public.sale_payments (sale_id, business_id, kobo, method) values (v_sale, p.business_id, v_kobo, 'pay_link');
  perform private.give_receipt(v_sale);
  return jsonb_build_object('kind', 'received', 'id', p.id, 'token', p.token, 'kobo', v_kobo,
                            'short', v_kobo < p.amount_kobo, 'left_kobo', greatest(p.amount_kobo - v_kobo, 0));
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
          'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                                from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb))
        order by s.at)
      from public.sales s
      where s.business_id = p_business and s.at >= since
        and not exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id))), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'kind', e.kind, 'kobo', e.kobo) order by e.at)
      from public.expenses e where e.business_id = p_business and e.at >= since), '[]'::jsonb),
    'regular', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at is null), '[]'::jsonb),
    'pay_links', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'paid_at', l.paid_at, 'kobo', l.paid_kobo, 'note', l.note, 'claim_id', l.claim_id,
          'name', coalesce(l.customer_name, d.first_name), 'phone', coalesce(l.phone, d.phone)) order by l.paid_at)
      from public.pay_links l left join public.leads d on d.id = l.lead_id
      where l.business_id = p_business and l.status = 'paid' and l.sale_id is null and l.paid_at >= since and l.paystack_mode = 'live'
        and not private.link_on_booking(l.id)), '[]'::jsonb));
end;
$$;

create or replace function public.get_deposits(p_business uuid, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees money' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', b.id, 'first_name', b.first_name, 'service', b.service_name, 'starts_at', b.starts_at, 'status', b.status,
        'paid_kobo', b.deposit_paid_kobo - private.later_paid(b.id), 'fee_kobo', b.deposit_fee_kobo, 'tikka_kobo', b.deposit_tikka_kobo,
        'owner_fee_kobo', private.owner_fee(b.deposit_fee_payer, b.deposit_customer_fee_kobo, b.deposit_fee_kobo, b.deposit_tikka_kobo),
        'paid_at', b.deposit_paid_at, 'mode', b.deposit_mode) order by b.deposit_paid_at desc)
    from (select * from public.bookings where business_id = p_business and deposit_paid_at is not null
          order by deposit_paid_at desc limit least(greatest(p_limit, 1), 500)) b), '[]'::jsonb);
end;
$$;

create or replace function public.get_bookings(p_business uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  owner boolean := private.is_owner(p_business);
begin
  if not private.is_member(p_business) then
    raise exception 'Only the business''s team sees its bookings' using errcode = 'insufficient_privilege';
  end if;
  -- Held times waiting for a deposit aren't bookings yet.
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', b.id, 'service', b.service_name, 'service_id', b.service_id, 'minutes', b.minutes,
        'starts_at', b.starts_at, 'ends_at', b.ends_at, 'first_name', b.first_name,
        'phone', case when owner then b.phone end, 'source', b.source, 'status', b.status, 'code', b.code,
        'claim_id', b.claim_id, 'lead_id', case when owner then b.lead_id end, 'view_token', case when owner then b.view_token end,
        'moved', b.moved_at is not null, 'created_at', b.created_at,
        'deposit_paid_kobo', b.deposit_paid_kobo, 'plan', b.plan, 'later_payments', case when b.plan is not null then private.later_payments(b.id) end, 'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'deposit_counts', b.deposit_counts,
        'deposit_paid_at', b.deposit_paid_at, 'deposit_method', b.deposit_method,
        'detail', b.detail, 'home', b.home_area is not null, 'home_area', case when owner then b.home_area end,
        'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
        -- Found through Tikka search, and whether new to the business (owners only).
        'found_via', b.found_via, 'found_new', case when owner then b.found_new end,
        'paid_in_full', b.paid_in_full, 'tikka_off_kobo', nullif(b.tikka_off_kobo, 0))
      order by b.starts_at)
    from public.bookings b
    where b.business_id = p_business and b.status <> 'held' and b.starts_at < p_to and b.ends_at > p_from), '[]'::jsonb);
end;
$$;

create or replace function public.booking_pass(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', b.code, 'service', b.service_name, 'minutes', b.minutes, 'starts_at', b.starts_at, 'status', b.status,
    'first_name', b.first_name, 'moved', b.moved_at is not null, 'business_slug', z.slug, 'business_id', z.id,
    'tikka_token', c.view_token,
    'tikka_reward', case when c.id is null then null
      else coalesce((select r.title from public.cards k join public.rewards r on r.id = k.reward_id where k.id = c.card_id),
                    (select d.bounce_back ->> 'title' from public.drops d where d.id = c.drop_id)) end,
    'tikka_used', c.redeemed_at is not null,
    'deposit_kobo', b.deposit_kobo, 'deposit_paid_kobo', b.deposit_paid_kobo, 'deposit_counts', b.deposit_counts,
    'deposit_method', b.deposit_method, 'deposit_paid_at', b.deposit_paid_at,
    'plan', b.plan, 'later_payments', case when b.plan is not null then private.later_payments(b.id) end,
    'settled', exists (select 1 from public.sales s where s.booking_id = b.id),
    'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'hold_live', b.status = 'held' and b.hold_expires_at > now(),
    'detail', b.detail, 'home', b.home_area is not null, 'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
    'source', b.source, 'paid_in_full', b.paid_in_full,
    'pay_by', b.pay_by, 'hold_until', case when b.status = 'held' then b.hold_expires_at end,
    'account', case when b.pay_by = 'transfer' and b.status = 'held'
                     and not (b.transfer_received_kobo > 0 and b.hold_expires_at <= now()) then b.transfer_account end,
    'transfer_sent_at', b.transfer_sent_at, 'transfer_answer', b.transfer_answer,
    'transfer_said_kobo', b.transfer_said_kobo, 'transfer_received_kobo', b.transfer_received_kobo,
    'transfer_missing', b.transfer_missing_at is not null,
    'transfer_lapsed', b.status = 'held' and b.transfer_received_kobo > 0 and b.hold_expires_at <= now(),
    'card_too', b.pay_by = 'transfer' and b.status = 'held' and b.transfer_sent_at is null and b.deposit_subaccount is not null,
    'id_checked', z.id_checked)
  from public.bookings b
  join public.businesses z on z.id = b.business_id
  left join public.claims c on c.id = b.claim_id
  where b.view_token = p_token;
$$;

create or replace function public.receipt_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business_id', s.business_id, 'business_slug', z.slug, 'n', s.receipt_n,
    'sale', jsonb_build_object('id', s.id, 'at', s.at, 'name', s.name, 'item', s.item, 'total_kobo', s.total_kobo, 'booking_id', s.booking_id,
      'added_label', s.added_label, 'added_kobo', s.added_kobo,
      'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                            from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb)),
    'booking', case when b.id is null then null else jsonb_build_object(
      'id', b.id, 'service', b.service_name, 'minutes', b.minutes, 'starts_at', b.starts_at, 'ends_at', b.ends_at,
      'first_name', b.first_name, 'created_at', b.created_at, 'status', b.status, 'source', b.source, 'code', b.code,
      'deposit_paid_kobo', b.deposit_paid_kobo, 'deposit_counts', b.deposit_counts, 'price_kobo', b.price_kobo,
      'deposit_paid_at', b.deposit_paid_at, 'deposit_method', b.deposit_method, 'later_payments', private.later_payments(b.id),
      'price_kind', b.price_kind, 'detail', b.detail) end)
  from public.sales s
  join public.businesses z on z.id = s.business_id
  left join public.bookings b on b.id = s.booking_id
  where s.receipt_token = p_token and p_token ~ '^rc-[A-Za-z0-9_-]{12}$';
$$;

create or replace function public.pay_link_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'amount_kobo', p.amount_kobo, 'note', p.note, 'customer_name', p.customer_name, 'status', p.status,
    'paid_at', p.paid_at, 'paid_kobo', p.paid_kobo, 'business_slug', b.slug, 'business_id', b.id,
    'receipt_token', case when p.status = 'paid' then (select s.receipt_token from public.sales s where s.id = p.sale_id) end,
    'pay_by', coalesce(p.pay_by, 'paystack'),
    'account', case when p.pay_by = 'transfer' and p.status = 'open' then p.transfer_account end,
    'transfer_sent_at', p.transfer_sent_at, 'transfer_answer', p.transfer_answer,
    'transfer_said_kobo', p.transfer_said_kobo,
    'id_checked', b.id_checked,
    -- A part of a booking's plan: back to the pass once it's paid.
    'booking_token', case when p.part then (select k.view_token from public.bookings k where k.id = p.booking_id) end)
  from public.pay_links p join public.businesses b on b.id = p.business_id
  where p.token = p_token;
$$;

create or replace function public.money_alert_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'business_id', b.id,
      'business_name', b.name,
      'ledger', private.ledger_json(b.id),
      'deposits', coalesce((
        select jsonb_agg(jsonb_build_object('at', coalesce(k.deposit_paid_at, k.created_at), 'kobo', k.deposit_paid_kobo, 'name', k.first_name,
                                            'item', k.service_name, 'method', k.deposit_method))
        from (
          select k.deposit_paid_at, k.created_at, k.deposit_paid_kobo - private.later_paid(k.id) as deposit_paid_kobo, k.first_name, k.service_name, k.deposit_method
          from public.bookings k where k.business_id = b.id and k.deposit_paid_kobo is not null
            and coalesce(k.deposit_paid_at, k.created_at) > now() - interval '60 days'
          union all
          select x.paid_at, x.created_at, x.kobo, k.first_name, k.service_name, x.method
          from public.booking_payments x join public.bookings k on k.id = x.booking_id
          where x.business_id = b.id and x.paid_at > now() - interval '60 days') k), '[]'::jsonb),
      'today', coalesce((
        select jsonb_agg(jsonb_build_object('id', k.id, 'starts_at', k.starts_at, 'status', k.status))
        from public.bookings k where k.business_id = b.id and k.status <> 'held'
          and (k.starts_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date), '[]'::jsonb),
      'subscriptions', (
        select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
        from public.push_subscriptions s
        join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
        where s.business_id = b.id))), '[]'::jsonb)
  from public.businesses b
  where not b.suspended and not b.is_demo and b.plus_until > now()
    and exists (select 1 from public.push_subscriptions s
                join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
                where s.business_id = b.id);
$$;

create or replace function public.admin_day_log(p_business uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0 timestamptz := (p_day::timestamp at time zone 'Africa/Lagos');
  d1 timestamptz := ((p_day + 1)::timestamp at time zone 'Africa/Lagos');
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'business', (select jsonb_build_object('id', z.id, 'name', z.name, 'slug', z.slug) from public.businesses z where z.id = p_business),
    -- The day's appointments, whenever they were made.
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', b.id, 'starts_at', b.starts_at, 'name', b.first_name, 'phone', right(b.phone, 4), 'service', b.service_name, 'detail', b.detail,
          'status', b.status, 'source', b.source, 'price_kobo', b.price_kobo, 'deposit_kobo', b.deposit_paid_kobo, 'deposit_method', b.deposit_method,
          'paid_in_full', b.paid_in_full,
          'sale_total_kobo', s.total_kobo,
          'sale_paid_kobo', (select coalesce(sum(p.kobo), 0) from public.sale_payments p where p.sale_id = s.id))
        order by b.starts_at)
      from public.bookings b
      left join public.sales s on s.booking_id = b.id
      where b.business_id = p_business and b.starts_at >= d0 and b.starts_at < d1 and b.status <> 'held'), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(e order by (e ->> 'at')) from (
        select jsonb_build_object('at', b.created_at, 'kind', 'booking_made', 'name', b.first_name, 'phone', right(b.phone, 4), 'what', b.service_name,
               'when', b.starts_at, 'source', b.source, 'kobo', b.price_kobo) e
        from public.bookings b where b.business_id = p_business and b.created_at >= d0 and b.created_at < d1 and b.status <> 'held'
        union all
        select jsonb_build_object('at', b.marked_at, 'kind', 'booking_' || b.status, 'name', b.first_name, 'what', b.service_name)
        from public.bookings b where b.business_id = p_business and b.marked_at >= d0 and b.marked_at < d1 and b.status in ('arrived', 'no_show')
        union all
        select jsonb_build_object('at', b.moved_at, 'kind', 'booking_moved', 'name', b.first_name, 'what', b.service_name, 'when', b.starts_at)
        from public.bookings b where b.business_id = p_business and b.moved_at >= d0 and b.moved_at < d1
        union all
        select jsonb_build_object('at', b.cancelled_at, 'kind', 'booking_cancelled', 'name', b.first_name, 'what', b.service_name, 'when', b.starts_at)
        from public.bookings b where b.business_id = p_business and b.cancelled_at >= d0 and b.cancelled_at < d1
        union all
        select jsonb_build_object('at', b.deposit_paid_at, 'kind', 'deposit', 'name', b.first_name, 'what', b.service_name,
               'kobo', b.deposit_paid_kobo - private.later_paid(b.id), 'method', coalesce(b.deposit_method, 'online'))
        from public.bookings b where b.business_id = p_business and b.deposit_paid_at >= d0 and b.deposit_paid_at < d1
          and b.deposit_paid_kobo is not null and b.status <> 'held'
        union all
        select jsonb_build_object('at', x.paid_at, 'kind', 'deposit', 'name', b.first_name, 'what', b.service_name, 'kobo', x.kobo, 'method', x.method, 'part', true)
        from public.booking_payments x join public.bookings b on b.id = x.booking_id
        where x.business_id = p_business and x.paid_at >= d0 and x.paid_at < d1
        union all
        select jsonb_build_object('at', s.at, 'kind', case when s.booking_id is null then 'sale_made' else 'booking_settled' end,
               'name', s.name, 'phone', right(s.phone, 4), 'what', s.item, 'kobo', s.total_kobo,
               'linked_deposit', exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id)))
        from public.sales s where s.business_id = p_business and s.at >= d0 and s.at < d1
        union all
        select jsonb_build_object('at', p.at, 'kind', 'payment', 'name', s.name, 'what', s.item, 'kobo', p.kobo, 'method', p.method,
               'linked_deposit', exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id)))
        from public.sale_payments p join public.sales s on s.id = p.sale_id
        where s.business_id = p_business and p.at >= d0 and p.at < d1
        union all
        select jsonb_build_object('at', l.created_at, 'kind', 'link_made', 'name', l.customer_name, 'phone', right(l.phone, 4), 'what', l.note, 'kobo', l.amount_kobo, 'mode', l.paystack_mode)
        from public.pay_links l where l.business_id = p_business and l.created_at >= d0 and l.created_at < d1
        union all
        select jsonb_build_object('at', l.paid_at, 'kind', 'link_paid', 'name', l.customer_name, 'what', l.note, 'kobo', l.paid_kobo, 'mode', l.paystack_mode)
        from public.pay_links l where l.business_id = p_business and l.paid_at >= d0 and l.paid_at < d1
        union all
        select jsonb_build_object('at', l.cancelled_at, 'kind', 'link_cancelled', 'name', l.customer_name, 'what', l.note, 'kobo', l.amount_kobo)
        from public.pay_links l where l.business_id = p_business and l.cancelled_at >= d0 and l.cancelled_at < d1
      ) x), '[]'::jsonb),
    -- Everything still owed on its sales today, whenever the sale was made.
    'owed', coalesce((
      select jsonb_agg(jsonb_build_object('name', s.name, 'what', s.item, 'at', s.at, 'owed_kobo', s.total_kobo - paid) order by s.at)
      from (select s.*, (select coalesce(sum(p.kobo), 0) from public.sale_payments p where p.sale_id = s.id) paid
            from public.sales s where s.business_id = p_business) s
      where s.total_kobo > s.paid), '[]'::jsonb));
end;
$$;

create or replace function public.admin_money() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.admin_only();
  return jsonb_build_object(
    -- Everything Tikka's live Paystack account has collected.
    'drop_payments_kobo', coalesce((select sum(amount_kobo) from public.payments where status = 'paid'), 0),
    'pay_links_kobo', coalesce((select sum(paid_kobo) from public.pay_links where status = 'paid' and paystack_mode = 'live'), 0),
    'deposits_kobo', coalesce((select sum(deposit_paid_kobo - private.later_paid(id)) from public.bookings where deposit_paid_at is not null and deposit_mode = 'live'), 0),
    'tikka_kobo', coalesce((select sum(tikka_kobo) from public.pay_links where status = 'paid' and paystack_mode = 'live'), 0)
                + coalesce((select sum(deposit_tikka_kobo) from public.bookings where deposit_paid_at is not null and deposit_mode = 'live'), 0),
    'test_kobo', coalesce((select sum(paid_kobo) from public.pay_links where status = 'paid' and paystack_mode = 'test'), 0)
               + coalesce((select sum(deposit_paid_kobo - private.later_paid(id)) from public.bookings where deposit_paid_at is not null and deposit_mode = 'test'), 0),
    'businesses', coalesce((
      select jsonb_agg(x order by (x ->> 'live_kobo')::bigint desc, x ->> 'name')
      from (
        select jsonb_build_object(
          'id', b.id, 'name', b.name, 'slug', b.slug, 'verified', b.verified,
          'enabled', coalesce(p.enabled, false), 'max_kobo', coalesce(p.max_kobo, 2000000),
          'bank', o.bank_name, 'last4', o.account_last4, 'mode', o.paystack_mode,
          'deposits_on', coalesce(s.deposit_mode, 'off') <> 'off',
          'live_kobo', coalesce((select sum(l.paid_kobo) from public.pay_links l where l.business_id = b.id and l.status = 'paid' and l.paystack_mode = 'live'), 0)
                     + coalesce((select sum(k.deposit_paid_kobo - private.later_paid(k.id)) from public.bookings k where k.business_id = b.id and k.deposit_paid_at is not null and k.deposit_mode = 'live'), 0),
          'links_paid', (select count(*) from public.pay_links l where l.business_id = b.id and l.status = 'paid'),
          'deposits_paid', (select count(*) from public.bookings k where k.business_id = b.id and k.deposit_paid_at is not null),
          'last_paid_at', greatest(
            (select max(l.paid_at) from public.pay_links l where l.business_id = b.id and l.status = 'paid'),
            (select max(k.deposit_paid_at) from public.bookings k where k.business_id = b.id))) as x
        from public.businesses b
        left join public.business_payments p on p.business_id = b.id
        left join public.business_payouts o on o.business_id = b.id
        left join public.booking_settings s on s.business_id = b.id
        where coalesce(p.enabled, false) or o.business_id is not null
      ) q), '[]'::jsonb));
end;
$$;

create or replace function public.platform_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  with real_b as (select id, name, city from public.businesses where not is_demo and not suspended and not internal),
  real_d as (select d.* from public.drops d join real_b b on b.id = d.business_id where d.status in ('published', 'ended_early')),
  real_c as (
    select c.claimed_at, c.redeemed_at, c.bill_amount_kobo, coalesce(r.tier, 'common') as tier, b.name, b.city, c.id
    from public.claims c
    join real_d d on d.id = c.drop_id
    join real_b b on b.id = d.business_id
    left join public.cards k on k.id = c.card_id
    left join public.rewards r on r.id = k.reward_id
    where c.kind = 'drop'
  ),
  bk as (select b.id, b.claim_id, b.deposit_mode, b.deposit_paid_kobo from public.bookings b join real_b r on r.id = b.business_id where b.status not in ('held', 'cancelled')),
  bk_money as (
    select b.id, b.claim_id,
      case when b.deposit_mode = 'test' then 0 else coalesce(b.deposit_paid_kobo, 0) end
      + coalesce((select sum(sp.kobo) from public.sales s join public.sale_payments sp on sp.sale_id = s.id where s.booking_id = b.id), 0) as kobo
    from bk b
  ),
  dep_links as (select b.deposit_pay_link as id from public.bookings b join real_b r on r.id = b.business_id where b.deposit_pay_link is not null
    union select x.pay_link from public.booking_payments x where x.pay_link is not null),
  -- Every payment once: (kobo, is it drop money).
  money as (
    -- Deposits on bookings that weren't cancelled.
    select b.deposit_paid_kobo as kobo,
      (b.claim_id is not null or exists (select 1 from public.pay_links l where l.id = b.deposit_pay_link and l.claim_id is not null)) as is_drop
    from public.bookings b join real_b r on r.id = b.business_id
    where b.status not in ('held', 'cancelled') and b.deposit_mode is distinct from 'test' and coalesce(b.deposit_paid_kobo, 0) > 0
    union all
    -- Payments on sales: cash, transfer, card and payment links.
    select sp.kobo,
      (exists (select 1 from public.bookings k where k.id = s.booking_id and k.claim_id is not null)
       or exists (select 1 from public.pay_links l where l.sale_id = s.id and l.claim_id is not null))
    from public.sale_payments sp
    join public.sales s on s.id = sp.sale_id
    join real_b r on r.id = s.business_id
    where not exists (select 1 from public.pay_links l join dep_links d on d.id = l.id where l.sale_id = s.id)
      and not (sp.method = 'pay_link' and exists (select 1 from public.pay_links l where l.sale_id = s.id and l.paystack_mode = 'test'))
    union all
    -- Paid payment links from before links made sales.
    select l.paid_kobo, l.claim_id is not null
    from public.pay_links l join real_b r on r.id = l.business_id
    where l.status = 'paid' and l.paystack_mode = 'live' and l.sale_id is null and coalesce(l.paid_kobo, 0) > 0
      and not exists (select 1 from dep_links d where d.id = l.id)
    union all
    -- Bills typed at the counter for used Tikkas.
    select bill_amount_kobo, true from real_c where redeemed_at is not null and coalesce(bill_amount_kobo, 0) > 0
  )
  select jsonb_build_object(
    'businesses', (select count(*) from real_b),
    'drops_live', (select count(*) from real_d where status = 'published' and now() between starts_at and ends_at),
    'tikkas_claimed', (select count(*) from real_c),
    'recorded_sales_kobo', (select coalesce(sum(bill_amount_kobo), 0) from real_c where redeemed_at is not null),
    'bookings', (select count(*) from bk),
    'booking_kobo', (select coalesce(sum(kobo), 0) from bk_money),
    'drop_kobo', (select coalesce(sum(kobo), 0) from money where is_drop),
    'other_kobo', (select coalesce(sum(kobo), 0) from money where not is_drop),
    'total_kobo', (select coalesce(sum(kobo), 0) from money),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'city', x.city, 'tier', x.tier, 'business_name', x.name, 'at', x.claimed_at) order by x.claimed_at desc)
      from (select * from real_c where claimed_at > now() - interval '1 day' order by claimed_at desc limit 12) x), '[]')
  );
$$;

create or replace function public.mark_job(p_business uuid, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('owed', 'tomorrow', 'quiet', 'status', 'setup', 'report', 'part') or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.job_marks (business_id, kind, ref, skipped)
  values (p_business, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, kind, ref) do update set skipped = excluded.skipped, done_at = now();
  return true;
end;
$$;
