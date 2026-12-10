-- Payment tries (20261231270000_payment_tries.sql): the server logs each checkout with its business
-- and kind, a refused start keeps Paystack's message, Paystack's answer updates it (paid is final),
-- only server and admins touch it; pay in full holds the whole price when it fits the maximum, never
-- above it; "Didn't finish paying" lists unpaid holds once per number for the owner only, not after
-- the number booked since or the owner said Done.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c126-000000000001', 'owner126@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c126-000000000002', 'staff126@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c126-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Paytry', 'paytry126', 'PT', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'),
  '[{"name":"Full glam","price_kobo":2500000,"price_kind":"fixed","minutes":60},{"name":"Bridal","price_kobo":9000000,"price_kind":"fixed","minutes":120}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 92, '{}');
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c126-000000000002', 'staff');
insert into t select 'glam', id from public.business_services where business_id = (select v from t where k = 'biz') and name = 'Full glam';
insert into t select 'bridal', id from public.business_services where business_id = (select v from t where k = 'biz') and name = 'Bridal';

-- Payments ready, a 50% deposit, at most ₦50,000 a payment.
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Mary Aremu', '00000000-0000-4000-c126-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.businesses set verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 5000000);
select public.save_payout((select v from t where k = 'biz'), '00000000-0000-4000-c126-000000000001', '044', 'Access Bank', '6335', 'MARY AREMU', 'ACCT_paytry126', 'test');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 50 where business_id = (select v from t where k = 'biz');

create function pg_temp.at(p_days int, p_hour int default 10) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days) + make_time(p_hour, 0, 0)) at time zone 'Africa/Lagos';
$$;
grant execute on function pg_temp.at(int, int) to anon, authenticated, service_role;

set local role service_role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  glam uuid := (select v from t where k = 'glam');
  bridal uuid := (select v from t where k = 'bridal');
  r jsonb;
  tok text;
  tr public.payment_tries;
begin
  -- Pay in full: the whole ₦25,000 fits the ₦50,000 maximum; ₦90,000 doesn't.
  assert public.full_pay_kobo(biz, glam, 2500000, 'test') = 2500000, 'full glam can be paid in full';
  assert public.full_pay_kobo(biz, bridal, 9000000, 'test') = 0, 'above the maximum: no paying in full';
  assert public.full_pay_kobo(biz, glam, 2500000, 'live') = 0, 'no account of that mode: no paying in full';

  r := public.book_time_v2(biz, glam, pg_temp.at(3), 'Mannie', '+2348143800001', '{}', null, null, null, false, null, 'test', 'mannie@example.com');
  assert r ->> 'kind' = 'pay' and (r ->> 'deposit_kobo')::int = 1250000, 'the normal 50% deposit is held: ' || r::text;
  tok := r ->> 'token';
  r := public.hold_pay_full(tok, 'test');
  assert r ->> 'kind' = 'full' and (r ->> 'deposit_kobo')::int = 2500000, 'paying in full holds the whole price: ' || r::text;
  assert (select deposit_kobo = 2500000 and deposit_counts from public.bookings where view_token = tok), 'the full payment counts towards the bill';
  assert (public.booking_checkout(tok) ->> 'deposit_kobo')::int = 2500000, 'the checkout charges the whole price';
  insert into t select 'tok1', id from public.bookings where view_token = tok;

  r := public.book_time_v2(biz, bridal, pg_temp.at(4), 'Bimpe', '+2348143800002', '{}', null, null, null, false, null, 'test', 'bimpe@example.com');
  assert public.hold_pay_full(r ->> 'token', 'test') ->> 'kind' = 'no', 'above the maximum: the deposit stays';
  assert (select deposit_kobo = 4500000 from public.bookings where view_token = r ->> 'token'), 'the deposit is unchanged';

  -- Tries: logged with their business and kind; a second log of the same reference changes nothing.
  perform public.log_payment_try('bk_' || tok || '_aa11bb22', 'test', 2575000, 'mannie@example.com', true, null);
  perform public.log_payment_try('bk_' || tok || '_aa11bb22', 'test', 1, null, false, 'again');
  select * into tr from public.payment_tries where reference = 'bk_' || tok || '_aa11bb22';
  assert tr.business_id = biz and tr.kind = 'deposit' and tr.outcome = 'started' and tr.amount_kobo = 2575000, 'logged once: ' || row_to_json(tr)::text;
  perform public.log_payment_try('pl_zzzzzzzzzz_00000000', 'test', 500000, null, false, 'Invalid key');
  select * into tr from public.payment_tries where reference = 'pl_zzzzzzzzzz_00000000';
  assert tr.outcome = 'start_failed' and tr.message = 'Invalid key' and tr.kind = 'other' and tr.business_id is null, 'a refused start keeps Paystack''s words';

  -- Checking: only tries 20+ minutes old; abandoned is looked at again, paid is final.
  assert not exists (select 1 from public.payment_tries_to_check('test') x where x = 'bk_' || tok || '_aa11bb22'), 'too new to ask about';
  update public.payment_tries set created_at = now() - interval '40 minutes' where reference = 'bk_' || tok || '_aa11bb22';
  assert exists (select 1 from public.payment_tries_to_check('test') x where x = 'bk_' || tok || '_aa11bb22'), 'asked about after 20 minutes';
  assert not exists (select 1 from public.payment_tries_to_check('live') x where x = 'bk_' || tok || '_aa11bb22'), 'only with a key of its own mode';
  perform public.save_payment_check('bk_' || tok || '_aa11bb22', 'abandoned', 'The transaction was not completed', 'bank_transfer', 0, 0, '[{"type":"open","message":"Opened"}]');
  select * into tr from public.payment_tries where reference = 'bk_' || tok || '_aa11bb22';
  assert tr.outcome = 'abandoned' and tr.channel = 'bank_transfer' and tr.attempts = 0 and jsonb_array_length(tr.history) = 1, 'Paystack''s answer saved';
  perform public.save_payment_check('bk_' || tok || '_aa11bb22', 'success', 'Approved', 'card', 1, 0, null);
  perform public.save_payment_check('bk_' || tok || '_aa11bb22', 'failed', 'Declined', 'card', 2, 1, null);
  select * into tr from public.payment_tries where reference = 'bk_' || tok || '_aa11bb22';
  assert tr.outcome = 'paid' and tr.paid_at is not null and tr.message = 'Approved' and tr.history is not null, 'paid stays paid';
end $$;

-- Owners and staff can't touch tries; admins only read them.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c126-000000000001","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.admin_payment_tries(null, 14);
    assert false, 'an owner can''t read the payment log';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.payment_tries;
    assert false, 'no direct reading';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.log_payment_try('x', 'test', 1, null, true, null);
    assert false, 'no logging from the browser';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.hold_pay_full('x', 'test');
    assert false, 'paying in full is set by the server';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Didn't finish paying: two unpaid holds for one number (shown once, 2 tries), one that booked since.
update public.bookings set hold_expires_at = now() - interval '5 minutes' where business_id = (select v from t where k = 'biz') and status = 'held';
insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token,
                             status, hold_expires_at, deposit_kobo, price_kobo, created_at)
select (select v from t where k = 'biz'), (select v from t where k = 'glam'), 'Full glam', 60, pg_temp.at(5), pg_temp.at(5) + interval '1 hour',
       who, ph, 'page', code, md5('t126' || code), st, case when st = 'held' then now() - interval '1 hour' end, 1250000, 2500000, made
from (values ('Mannie', '+2348143800001', 'BK-PTRYAA', 'held', now() - interval '2 hours'),
             ('Tolu', '+2348143800003', 'BK-PTRYAC', 'held', now() - interval '3 hours'),
             ('Tolu', '+2348143800003', 'BK-PTRYAD', 'booked', now() - interval '1 hour'),
             ('Old', '+2348143800004', 'BK-PTRYAE', 'held', now() - interval '4 days')) x(who, ph, code, st, made);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c126-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  u jsonb := public.unpaid_holds((select v from t where k = 'biz'));
  m jsonb;
begin
  select e into m from jsonb_array_elements(u) e where e ->> 'first_name' = 'Mannie';
  assert m is not null and (m ->> 'tries')::int = 2 and m ->> 'phone' = '+2348143800001' and m ->> 'service' = 'Full glam', 'Mannie once, with her 2 tries: ' || u::text;
  assert (m ->> 'paid_kobo')::int = 2575000, 'with the amount the last try asked for';
  assert not exists (select 1 from jsonb_array_elements(u) e where e ->> 'first_name' in ('Tolu', 'Old')), 'not after booking since, not older than 3 days';
  assert (select count(*) from jsonb_array_elements(u) e where e ->> 'first_name' = 'Bimpe') = 1, 'Bimpe too';

  perform public.dismiss_unpaid_hold(biz, (m ->> 'id')::uuid);
  u := public.unpaid_holds(biz);
  assert not exists (select 1 from jsonb_array_elements(u) e where e ->> 'first_name' = 'Mannie'), 'Done hides every hold of that number';
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c126-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.unpaid_holds((select v from t where k = 'biz'));
    assert false, 'staff never see the numbers';
  exception when insufficient_privilege or raise_exception then null;
  end;
end $$;
reset role;

-- An admin reads them, with the booking's service and price and the email shortened.
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c126-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c126-000000000002","role":"authenticated"}', true);
do $$
declare
  a jsonb := public.admin_payment_tries((select v from t where k = 'biz'), 14);
  e jsonb := a -> 0;
begin
  assert jsonb_array_length(a) = 1 and e ->> 'service' = 'Full glam' and (e ->> 'price_kobo')::int = 2500000, 'the admin sees the try: ' || a::text;
  assert e ->> 'email' = 'ma***@example.com' and e ->> 'business_slug' = 'paytry126', 'email shortened';
  assert jsonb_array_length(public.admin_payment_tries(null, 14)) >= 2, 'everyone''s, including tries with no business';
end $$;
reset role;

rollback;
