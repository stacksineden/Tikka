-- Quotes: the owner sends one, the bride accepts it from its link and it becomes a booking; a
-- whole day can't go to two brides; without payments the bride is told to message the owner;
-- "They paid me directly" books it with the deposit by hand; only the owner sees or changes quotes,
-- and the page and accepting are server only. Forgetting the person deletes their quotes.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;
create temp table tok (k text primary key, v text);
grant all on tok to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c156-000000000001', 'owner156@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c156-000000000002', 'other156@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c156-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Quote Glam', 'quoteglam156', 'QG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  base jsonb := jsonb_build_object('first_name', 'Ada', 'phone', '+2348031560001', 'title', 'Wedding makeup',
    'starts_at', (now() + interval '40 days')::text, 'whole_day', true, 'place', 'Ikoyi',
    'lines', '[{"label":"Bride: glam + gele + lashes","kobo":15000000},{"label":"Mum: glam + gele","kobo":4000000},{"label":"Transport","kobo":2000000}]'::jsonb,
    'deposit_kobo', 10000000);
  r jsonb;
begin
  assert public.save_quote(biz, null, base || '{"first_name":""}') ->> 'kind' = 'bad_name', 'needs a name';
  assert public.save_quote(biz, null, base || '{"phone":"0803"}') ->> 'kind' = 'bad_phone', 'needs a number';
  assert public.save_quote(biz, null, base || jsonb_build_object('starts_at', (now() - interval '1 day')::text)) ->> 'kind' = 'bad_time', 'not in the past';
  assert public.save_quote(biz, null, base || '{"lines":[]}') ->> 'kind' = 'bad_lines', 'needs a line';
  assert public.save_quote(biz, null, base || '{"lines":[{"label":"","kobo":500000}]}') ->> 'kind' = 'bad_lines', 'a price needs a label';
  assert public.save_quote(biz, null, base || '{"deposit_kobo":50000}') ->> 'kind' = 'bad_deposit', 'at least ₦1,000';
  assert public.save_quote(biz, null, base || '{"deposit_kobo":30000000}') ->> 'kind' = 'bad_deposit', 'never above the total';
  r := public.save_quote(biz, null, base);
  assert r ->> 'kind' = 'saved', r::text;
  insert into t values ('q1', (r ->> 'id')::uuid);
  insert into tok values ('q1', r ->> 'token');
  -- The server adds up the total.
  assert (select (x ->> 'total_kobo')::int from jsonb_array_elements(public.my_quotes(biz)) x where x ->> 'id' = r ->> 'id') = 21000000, 'total ₦210,000';
  -- Changing keeps the link.
  r := public.save_quote(biz, (r ->> 'id')::uuid, base || '{"note":"Touch-up kit included"}');
  assert r ->> 'token' = (select v from tok where k = 'q1'), 'same link after a change';
  perform public.mark_quote_sent((select v from t where k = 'q1'));
  r := public.my_quotes(biz);
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'status' = 'waiting' and r -> 0 ->> 'sent_at' is not null, r::text;

  -- A second bride, same day, no deposit.
  r := public.save_quote(biz, null, base || '{"first_name":"Bisi","phone":"+2348031560002","deposit_kobo":0}');
  insert into t values ('q2', (r ->> 'id')::uuid);
  insert into tok values ('q2', r ->> 'token');
  -- A third, the same day, with a deposit.
  r := public.save_quote(biz, null, base || '{"first_name":"Chi","phone":"+2348031560003"}');
  insert into t values ('q3', (r ->> 'id')::uuid);
  insert into tok values ('q3', r ->> 'token');
end $$;

-- The page and accepting are server only.
do $$
begin
  begin
    perform public.quote_page((select v from tok where k = 'q1'), 'test');
    assert false, 'owners call the page through the server only';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Someone else can't see or change them.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c156-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.my_quotes((select v from t where k = 'biz'));
    assert false, 'not the owner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cancel_quote((select v from t where k = 'q1'));
    assert false, 'not the owner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.quotes;
    assert false, 'no direct access';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$
declare
  p jsonb;
  r jsonb;
begin
  -- Never the number on the page.
  p := public.quote_page((select v from tok where k = 'q1'), 'test');
  assert p ->> 'phone' is null and p ->> 'first_name' = 'Ada' and (p ->> 'total_kobo')::int = 21000000, p::text;
  assert p ->> 'status' = 'waiting' and not (p ->> 'taken')::boolean, p::text;
  -- No payments set up: the bride messages the owner to pay.
  assert p ->> 'pay_by' is null, 'no way to pay online: ' || p::text;
  assert public.accept_quote((select v from tok where k = 'q1'), 'test', null) ->> 'kind' = 'no_pay', 'no_pay';

  -- No deposit: booked straight away, the day is hers.
  r := public.accept_quote((select v from tok where k = 'q2'), 'test', null);
  assert r ->> 'kind' = 'booked', r::text;
  assert (select event_day and source = 'owner' and price_kobo = 21000000 and status = 'booked' and quote_id = (select v from t where k = 'q2')
          from public.bookings where id = (r ->> 'id')::uuid), 'a whole-day owner booking at the quote''s price';
  assert public.accept_quote((select v from tok where k = 'q2'), 'test', null) ->> 'token' = r ->> 'token', 'accepting again answers the same booking';
  -- The other brides find the day taken.
  p := public.quote_page((select v from tok where k = 'q3'), 'test');
  assert (p ->> 'taken')::boolean, 'taken: ' || p::text;
  assert public.accept_quote((select v from tok where k = 'q3'), 'test', null) ->> 'kind' = 'taken', 'taken';
  -- A lead for the bride.
  assert exists (select 1 from public.leads where business_id = (select v from t where k = 'biz') and phone = '+2348031560002'), 'a lead';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c156-000000000001","role":"authenticated"}', true);
do $$
declare
  r jsonb;
begin
  -- A booked quote can't change or be cancelled here.
  assert public.save_quote((select v from t where k = 'biz'), (select v from t where k = 'q2'),
    (select jsonb_build_object('first_name', 'Bisi', 'phone', '+2348031560002', 'title', 'Wedding', 'starts_at', (now() + interval '41 days')::text,
       'lines', '[{"label":"Glam","kobo":100000}]'::jsonb))) ->> 'kind' = 'locked', 'locked';
  assert public.cancel_quote((select v from t where k = 'q2')) = 'booked', 'booked';
  -- "They paid me directly": the owner books Ada anyway, ₦100,000 by transfer.
  assert public.book_quote((select v from t where k = 'q1'), 30000000, 'transfer', null) ->> 'kind' = 'bad_amount', 'not above the total';
  r := public.book_quote((select v from t where k = 'q1'), 10000000, 'transfer', null);
  assert r ->> 'kind' = 'booked', r::text;
  assert public.book_quote((select v from t where k = 'q1'), 10000000, 'transfer', null) ->> 'kind' = 'already', 'once';
  -- The owner sees Chi's day is taken before sending.
  assert (select (x ->> 'taken')::boolean from jsonb_array_elements(public.my_quotes((select v from t where k = 'biz'))) x
          where x ->> 'id' = (select v from t where k = 'q3')::text), 'taken shows on the owner''s list';
  assert public.cancel_quote((select v from t where k = 'q3')) = 'cancelled', 'cancel';
  r := public.my_quotes((select v from t where k = 'biz'));
  assert (select count(*) from jsonb_array_elements(r) x where x ->> 'status' = 'booked') = 2
     and (select count(*) from jsonb_array_elements(r) x where x ->> 'status' = 'cancelled') = 1, r::text;
end $$;
reset role;

do $$
begin
  assert (select deposit_paid_kobo = 10000000 and deposit_method = 'transfer' from public.bookings
          where quote_id = (select v from t where k = 'q1')), 'deposit by hand';
  assert public.accept_quote((select v from tok where k = 'q3'), 'test', null) ->> 'kind' = 'cancelled', 'a cancelled quote';
end $$;

-- Forgetting the person deletes their quotes.
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c156-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c156-000000000002","role":"authenticated"}', true);
select public.admin_forget_person('+2348031560003');
reset role;
do $$
begin
  assert not exists (select 1 from public.quotes where phone = '+2348031560003'), 'quotes forgotten';
end $$;

rollback;
