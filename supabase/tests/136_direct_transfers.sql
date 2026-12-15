-- Pay the business directly (20261231380000_direct_transfers.sql): with the switch off nothing
-- changes (Paystack as before); with it on, a business paid by transfer shows its account only once
-- Tikka admin checked it, holds the time 30 minutes, keeps it after "I've sent it", and only the owner
-- answers: Got it books it with the deposit by transfer (once), Not received keeps it 2 more hours.
-- The account a customer was shown never changes; a new number waits for Tikka's check again.
-- Payment links the same. The reminders, the owner's list, the old save_payout and the backfill.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c136-000000000001', 'owner136@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c136-000000000002', 'staff136@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c136-000000000003', 'admin136@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c136-000000000004', 'other136@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c136-000000000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Transfer Glam', 'transfer136', 'TG', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'),
  '[{"name":"Full glam","price_kobo":2000000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 1, 0, 92, '{}');
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c136-000000000002', 'staff');
insert into t select 'glam', id from public.business_services where business_id = (select v from t where k = 'biz');

-- The ID is sent (not yet approved), a 50% deposit, an account with a Paystack subaccount too.
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status)
values ((select v from t where k = 'biz'), 'nin', 'Ronke Ade', '00000000-0000-4000-c136-000000000001/kyc/id.webp', 'no', 'submitted');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 50 where business_id = (select v from t where k = 'biz');

create function pg_temp.at(p_days int, p_hour int default 10) returns timestamptz language sql as $$
  select (((now() at time zone 'Africa/Lagos')::date + p_days) + make_time(p_hour, 0, 0)) at time zone 'Africa/Lagos';
$$;
grant execute on function pg_temp.at(int, int) to anon, authenticated, service_role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  -- The owner saves the account with its full number (server only, owner checked by id).
  r := public.save_payout_account(biz, '00000000-0000-4000-c136-000000000001', '50515', 'Moniepoint', '8123456789', 'RONKE ADE BEAUTY', 'ACCT_tr136', 'test');
  assert r ->> 'kind' = 'saved' and (r ->> 'changed')::boolean and not (r ->> 'needs_check')::boolean, 'saved before approval: ' || r::text;
  assert public.save_payout_account(biz, '00000000-0000-4000-c136-000000000001', '50515', 'Moniepoint', '81234', 'X', null, 'test') ->> 'kind' = 'bad_number',
    'ten digits only';
  begin
    perform public.save_payout_account(biz, '00000000-0000-4000-c136-000000000002', '50515', 'Moniepoint', '8123456789', 'X', null, 'test');
    assert false, 'staff can''t save the account';
  exception when insufficient_privilege then null;
  end;
  assert (select account_last4 = '6789' and account_number = '8123456789' and account_checked_at is null from public.business_payouts where business_id = biz),
    'the full number and its last 4, not checked yet';
end $$;

-- Tikka admin approves the ID: payments on, the account checked with it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000003","role":"authenticated"}', true);
select public.admin_review_kyc((select v from t where k = 'biz'), true, null, 5000000);
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  glam uuid := (select v from t where k = 'glam');
  r jsonb;
begin
  assert (select account_checked_at is not null from public.business_payouts where business_id = biz), 'approving the ID checks the account';
  assert (select method = 'transfer' from public.business_payments where business_id = biz), 'new businesses are paid by transfer';

  -- Switch off: exactly as before. Transfer-only can't take cards, so Paystack only if the method
  -- allows it; with the switch off the old rule (a subaccount of the mode) still applies.
  assert not public.direct_transfers_on(), 'off until Tikka admin turns it on';
  assert private.pay_route(biz, 'test') = 'paystack', 'switch off: Paystack as before';
  r := public.book_time_v2(biz, glam, pg_temp.at(3, 9), 'Ola', '+2348150000001', '{}', null, null, null, false, null, 'test', null);
  assert r ->> 'kind' = 'bad_email', 'switch off: Paystack still needs the email';

  update public.app_switches set direct_transfers = true;
  assert private.pay_route(biz, 'test') = 'transfer', 'switch on: transfer';
  assert private.pay_route(biz, 'live') = 'transfer', 'transfer doesn''t care about the Paystack mode';
end $$;

-- A customer books (server): held 30 minutes, the account shown, no email needed.
set local role service_role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  glam uuid := (select v from t where k = 'glam');
  r jsonb;
  b public.bookings;
begin
  r := public.book_time_v2(biz, glam, pg_temp.at(3, 10), 'Ada', '+2348150000002', '{}', null, null, null, false, null, 'test', null);
  assert r ->> 'kind' = 'pay' and r ->> 'pay_by' = 'transfer' and (r ->> 'deposit_kobo')::int = 1000000, 'a transfer deposit: ' || r::text;
  assert r -> 'account' ->> 'account_number' = '8123456789' and r -> 'account' ->> 'account_name' = 'RONKE ADE BEAUTY', 'the account to send to';
  assert not (r ->> 'card_too')::boolean, 'no cards unless the owner switched them on';
  select * into b from public.bookings where view_token = r ->> 'token';
  assert b.status = 'held' and b.hold_expires_at between now() + interval '29 minutes' and now() + interval '31 minutes', '30 minutes to send';
  assert b.deposit_subaccount is null and b.deposit_email is null, 'nothing for Paystack';
  insert into t select 'ada', b.id;

  -- The time is taken while it's held (capacity 1).
  r := public.book_time_v2(biz, glam, pg_temp.at(3, 10), 'Bisi', '+2348150000003', '{}', null, null, null, false, null, 'test', null);
  assert r ->> 'kind' <> 'pay' and r ->> 'kind' <> 'booked', 'the held time can''t go twice: ' || r::text;

  -- The pass shows the account while held.
  r := public.booking_pass(b.view_token);
  assert r ->> 'pay_by' = 'transfer' and r -> 'account' ->> 'bank_name' = 'Moniepoint' and (r ->> 'hold_live')::boolean, 'the pass: ' || r::text;

  -- I've sent it: kept until the owner answers; the owner's alert only the first time.
  r := public.mark_transfer_sent(b.view_token);
  assert r ->> 'kind' = 'sent' and (r ->> 'alert')::boolean, 'sent: ' || r::text;
  assert (select hold_expires_at > now() + interval '6 days' from public.bookings where id = b.id), 'held until the owner answers';
  assert not (public.mark_transfer_sent(b.view_token) ->> 'alert')::boolean, 'a second tap doesn''t alert again';
  r := public.transfer_alert('booking', b.id);
  assert r ->> 'first_name' = 'Ada' and (r ->> 'kobo')::int = 1000000 and r ->> 'ref' = b.code and not (r ? 'phone'), 'the alert: ' || r::text;
end $$;

-- Only the owner answers.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.answer_transfer((select v from t where k = 'ada'), true);
  assert false, 'staff can''t confirm money';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.waiting_transfers((select v from t where k = 'biz'));
  assert false, 'staff never see the list';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000004","role":"authenticated"}', true);
do $$
begin
  perform public.answer_transfer((select v from t where k = 'ada'), true);
  assert false, 'a stranger can''t confirm';
exception when insufficient_privilege then null;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  ada uuid := (select v from t where k = 'ada');
  r jsonb;
  b public.bookings;
begin
  r := public.waiting_transfers(biz);
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'first_name' = 'Ada' and r -> 0 ->> 'kind' = 'booking', 'the owner''s list: ' || r::text;
  assert (public.transfer_state(biz) ->> 'waiting')::int = 1 and (public.transfer_state(biz) ->> 'checked')::boolean, 'Get paid''s state';

  r := public.answer_transfer(ada, true);
  assert r ->> 'kind' = 'received' and (r ->> 'kobo')::int = 1000000, 'Got it: ' || r::text;
  assert public.answer_transfer(ada, false) ->> 'kind' = 'already', 'the first answer stands';
  assert jsonb_array_length(public.waiting_transfers(biz)) = 0, 'off the list';
end $$;
reset role;
do $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = (select v from t where k = 'ada');
  assert b.status = 'booked' and b.deposit_paid_kobo = 1000000 and b.deposit_method = 'transfer' and b.deposit_paid_at is not null
         and b.deposit_tikka_kobo = 0 and b.hold_expires_at is null and b.transfer_answer = 'received', 'booked with the deposit by transfer';
end $$;

-- Not received, then sent again; a hold that ran out; a different amount.
set local role service_role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  glam uuid := (select v from t where k = 'glam');
  r jsonb;
begin
  r := public.book_time_v2(biz, glam, pg_temp.at(4, 10), 'Chi', '+2348150000004', '{}', null, null, null, false, null, 'test', null);
  insert into t select 'chi', id from public.bookings where view_token = r ->> 'token';
  perform public.mark_transfer_sent(r ->> 'token');

  -- Never sent, ran out, and someone else took the time: "I've sent it" can't bring it back.
  r := public.book_time_v2(biz, glam, pg_temp.at(5, 10), 'Dupe', '+2348150000005', '{}', null, null, null, false, null, 'test', null);
  insert into t select 'dupe', id from public.bookings where view_token = r ->> 'token';
  update public.bookings set hold_expires_at = now() - interval '1 minute' where view_token = r ->> 'token';
  perform public.book_time_v2(biz, glam, pg_temp.at(5, 10), 'Efe', '+2348150000006', '{}', null, null, null, false, null, 'test', null);
  assert public.mark_transfer_sent(r ->> 'token') ->> 'kind' = 'taken', 'the time went to someone else';
  assert (select status = 'cancelled' from public.bookings where view_token = r ->> 'token'), 'so the hold is cancelled';

  -- Ran out, never sent, time still free: the owner can still say Got it.
  r := public.book_time_v2(biz, glam, pg_temp.at(6, 10), 'Femi', '+2348150000007', '{}', null, null, null, false, null, 'test', null);
  insert into t select 'femi', id from public.bookings where view_token = r ->> 'token';
  update public.bookings set hold_expires_at = now() - interval '1 hour' where view_token = r ->> 'token';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000001","role":"authenticated"}', true);
do $$
declare
  chi uuid := (select v from t where k = 'chi');
  r jsonb;
begin
  r := public.answer_transfer(chi, false);
  assert r ->> 'kind' = 'not_received', 'Not received: ' || r::text;
  r := public.answer_transfer((select v from t where k = 'femi'), true, 600000);
  -- Less than the deposit waits for the rest (test 146); Book them anyway books it with what came in.
  assert r ->> 'kind' = 'part' and (r ->> 'left_kobo')::int > 0, 'an expired hold with the time free, and less than the deposit: ' || r::text;
  assert public.book_part_paid((select v from t where k = 'femi')) ->> 'kind' = 'received', 'booked anyway';
  assert public.answer_transfer((select v from t where k = 'femi'), true, 50) ->> 'kind' = 'already', 'answered already';
end $$;
reset role;
do $$
begin
  assert (select hold_expires_at between now() + interval '119 minutes' and now() + interval '121 minutes' and transfer_answer = 'not_received'
          from public.bookings where id = (select v from t where k = 'chi')), '2 more hours';
  assert (select status = 'booked' and deposit_paid_kobo = 600000 from public.bookings where id = (select v from t where k = 'femi')), 'what they really sent';
end $$;

set local role service_role;
do $$
declare
  chi uuid := (select v from t where k = 'chi');
  r jsonb;
begin
  r := public.mark_transfer_sent((select view_token from public.bookings where id = chi));
  assert r ->> 'kind' = 'sent' and (r ->> 'alert')::boolean, 'sent again after Not received alerts again';
  assert (select transfer_answer is null and hold_expires_at > now() + interval '6 days' from public.bookings where id = chi), 'waiting again';

  -- Reminders: none yet; after 30 minutes the first; marked, then not again until 3 hours.
  assert not exists (select 1 from jsonb_array_elements(public.transfers_to_remind()) x where (x ->> 'id')::uuid = chi), 'too soon';
  update public.bookings set transfer_sent_at = now() - interval '31 minutes' where id = chi;
  assert exists (select 1 from jsonb_array_elements(public.transfers_to_remind()) x where (x ->> 'id')::uuid = chi), 'the 30-minute reminder';
  perform public.transfer_reminded('booking', chi);
  assert not exists (select 1 from jsonb_array_elements(public.transfers_to_remind()) x where (x ->> 'id')::uuid = chi), 'not again yet';
end $$;

-- A new account number: the shown account never changes, and the new one waits for Tikka.
reset role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  glam uuid := (select v from t where k = 'glam');
  r jsonb;
begin
  -- (The check happened earlier than this change; one transaction shares one now().)
  update public.business_payouts set account_checked_at = account_checked_at - interval '1 minute' where business_id = biz;
  r := public.save_payout_account(biz, '00000000-0000-4000-c136-000000000001', '058', 'GTBank', '0123456789', 'RONKE ADE', null, 'test');
  assert (r ->> 'needs_check')::boolean, 'a changed account after approval needs Tikka''s check';
  assert (select transfer_account ->> 'account_number' = '8123456789' from public.bookings where id = (select v from t where k = 'chi')),
    'what Chi was shown stays';
  assert private.pay_route(biz, 'test') is null, 'no deposits until Tikka checks it';
  r := public.book_time_v2(biz, glam, pg_temp.at(7, 10), 'Gbemi', '+2348150000008', '{}', null, null, null, false, null, 'test', null);
  assert r ->> 'kind' = 'booked', 'meanwhile customers book and pay at the shop: ' || r::text;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000003","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert exists (select 1 from jsonb_array_elements(public.admin_accounts_to_check()) x where (x ->> 'business_id')::uuid = biz
                 and x ->> 'id_name' = 'Ronke Ade' and x ->> 'account_number' = '0123456789'), 'admin sees it with the ID name';
  assert public.admin_check_account(biz) = 'checked', 'admin checks it';
end $$;
reset role;
do $$
begin
  assert private.pay_route((select v from t where k = 'biz'), 'test') = 'transfer', 'transfers again, to the new account';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000001","role":"authenticated"}', true);
do $$
begin
  perform public.admin_check_account((select v from t where k = 'biz'));
  assert false, 'only Tikka admin checks accounts';
exception when others then null;
end $$;

-- Payment links: made by the owner, paid by transfer, confirmed by the owner.
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  r := public.create_pay_link(biz, 1500000, 'Balance for bridal trial', 'Halima', null, 'test', null, '+2348150000009');
  assert r ->> 'kind' = 'created' and r ->> 'pay_by' = 'transfer', 'a transfer link: ' || r::text;
  perform set_config('tikka.linktok', r ->> 'token', true);
end $$;
reset role;
insert into t select 'link', id from public.pay_links where token = current_setting('tikka.linktok');
do $$
begin
  assert (select subaccount_code is null and transfer_account ->> 'account_number' = '0123456789' from public.pay_links where id = (select v from t where k = 'link')),
    'the current account, no Paystack';
end $$;

set local role service_role;
do $$
declare
  r jsonb := public.pay_link_page(current_setting('tikka.linktok'));
begin
  assert r ->> 'pay_by' = 'transfer' and r -> 'account' ->> 'bank_name' = 'GTBank' and (r ->> 'id_checked') is not null, 'the pay page: ' || r::text;
end $$;
set local role anon;
do $$
begin
  perform public.mark_link_sent(current_setting('tikka.linktok'));
  assert false, 'only the server marks a link sent';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.mark_transfer_sent('nope');
  assert false, 'only the server marks a booking sent';
exception when insufficient_privilege then null;
end $$;

set local role service_role;
select public.mark_link_sent(current_setting('tikka.linktok'));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  link uuid := (select v from t where k = 'link');
  r jsonb;
  p public.pay_links;
begin
  assert exists (select 1 from jsonb_array_elements(public.waiting_transfers(biz)) x where x ->> 'kind' = 'link' and (x ->> 'id')::uuid = link), 'the link is on the list';
  r := public.answer_link_transfer(link, true);
  assert r ->> 'kind' = 'received', 'Got it on a link: ' || r::text;
  assert public.answer_link_transfer(link, false) ->> 'kind' = 'already', 'answered once';
end $$;
reset role;
do $$
declare
  p public.pay_links;
begin
  select * into p from public.pay_links where id = (select v from t where k = 'link');
  assert p.status = 'paid' and p.paid_kobo = 1500000 and p.tikka_kobo = 0 and p.fee_kobo = 0 and p.sale_id is not null, 'paid, ₦0 to Tikka';
  assert exists (select 1 from public.sale_payments where sale_id = p.sale_id and kobo = 1500000), 'the payment is on the sale';
  assert jsonb_typeof(coalesce(public.pay_link_page(p.token) -> 'account', 'null'::jsonb)) = 'null', 'a paid link no longer shows the account';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c136-000000000001","role":"authenticated"}', true);

-- Cards too: "Pay by card instead" turns a transfer booking into a Paystack one.
do $$
begin
  assert public.set_pay_method((select v from t where k = 'biz'), 'both') = 'saved', 'owner takes cards too';
  assert public.set_pay_method((select v from t where k = 'biz'), 'card') = 'bad_method', 'transfer stays on';
end $$;
reset role;
update public.business_payouts set subaccount_code = 'ACCT_tr136b', paystack_mode = 'test' where business_id = (select v from t where k = 'biz');
set local role service_role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  glam uuid := (select v from t where k = 'glam');
  r jsonb;
begin
  r := public.book_time_v2(biz, glam, pg_temp.at(8, 10), 'Ife', '+2348150000010', '{}', null, null, null, false, null, 'test', null);
  assert r ->> 'pay_by' = 'transfer' and (r ->> 'card_too')::boolean, 'transfer first, card offered: ' || r::text;
  assert public.switch_to_card(r ->> 'token', 'nope', 'test') ->> 'kind' = 'bad_email', 'cards need the email';
  assert public.switch_to_card(r ->> 'token', 'ife@example.com', 'test') ->> 'kind' = 'card', 'switched to card';
  assert (select pay_by = 'paystack' and deposit_subaccount = 'ACCT_tr136b' from public.bookings where view_token = r ->> 'token'), 'a Paystack booking now';
  assert public.mark_transfer_sent(r ->> 'token') ->> 'kind' = 'not_found', 'no "I''ve sent it" on a card booking';
end $$;

-- The old save_payout (code deployed before): a different account forgets the full number.
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  perform public.save_payout(biz, '00000000-0000-4000-c136-000000000001', '058', 'GTBank', '1111', 'RONKE ADE', 'ACCT_tr136c', 'test');
  assert (select account_number is null from public.business_payouts where business_id = biz), 'a different account: no stale number shown';
end $$;

-- The backfill: a card business gets its number from Paystack, checked, and keeps cards.
reset role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  update public.business_payouts set account_last4 = '4321', account_number = null where business_id = biz;
  update public.business_payments set method = 'card' where business_id = biz;
end $$;
set local role service_role;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert public.backfill_account_number(biz, '9999999999') = 'skipped', 'the number must end in the last 4 on file';
  assert public.backfill_account_number(biz, '0987654321') = 'filled', 'filled';
  assert (select account_number = '0987654321' and account_checked_at >= number_set_at from public.business_payouts where business_id = biz), 'checked';
  assert (select method = 'both' from public.business_payments where business_id = biz), 'transfer first, cards kept';
  assert public.backfill_account_number(biz, '0987654321') = 'skipped', 'once';
end $$;

rollback;
