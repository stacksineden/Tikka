-- Direct transfers for one business (20261231410000_transfer_test.sql): with the main switch off,
-- Tikka admin's test turns transfers on for that business only; everyone else stays on Paystack,
-- only admins can set it, and turning it off goes back to Paystack.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c139-000000000001', 'owner139@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c139-000000000002', 'staff139@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c139-000000000003', 'admin139@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c139-000000000004', 'other139@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c139-000000000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c139-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Transfer Glam', 'transfer139', 'TG', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'),
  '[{"name":"Full glam","price_kobo":2000000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 1, 0, 92, '{}');
update public.businesses set hours = '{"weekdays":{"open":true,"from":"08:00","to":"20:00"},"saturday":{"open":true,"from":"08:00","to":"20:00"},"sunday":{"open":true,"from":"08:00","to":"20:00"}}'
where id = (select v from t where k = 'biz');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c139-000000000002', 'staff');
insert into t select 'glam', id from public.business_services where business_id = (select v from t where k = 'biz');

-- The ID is sent (not yet approved), a 50% deposit, an account with a Paystack subaccount too.
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status)
values ((select v from t where k = 'biz'), 'nin', 'Ronke Ade', '00000000-0000-4000-c139-000000000001/kyc/id.webp', 'no', 'submitted');
update public.booking_settings set deposit_mode = 'percent', deposit_percent = 50 where business_id = (select v from t where k = 'biz');


do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  -- The owner saves the account with its full number (server only, owner checked by id).
  r := public.save_payout_account(biz, '00000000-0000-4000-c139-000000000001', '50515', 'Moniepoint', '8123456789', 'RONKE ADE BEAUTY', 'ACCT_tr139', 'test');
  assert r ->> 'kind' = 'saved' and (r ->> 'changed')::boolean and not (r ->> 'needs_check')::boolean, 'saved before approval: ' || r::text;
  assert public.save_payout_account(biz, '00000000-0000-4000-c139-000000000001', '50515', 'Moniepoint', '81234', 'X', null, 'test') ->> 'kind' = 'bad_number',
    'ten digits only';
  begin
    perform public.save_payout_account(biz, '00000000-0000-4000-c139-000000000002', '50515', 'Moniepoint', '8123456789', 'X', null, 'test');
    assert false, 'staff can''t save the account';
  exception when insufficient_privilege then null;
  end;
  assert (select account_last4 = '6789' and account_number = '8123456789' and account_checked_at is null from public.business_payouts where business_id = biz),
    'the full number and its last 4, not checked yet';
end $$;

-- Tikka admin approves the ID: payments on, the account checked with it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c139-000000000003","role":"authenticated"}', true);
select public.admin_review_kyc((select v from t where k = 'biz'), true, null, 5000000);
reset role;

-- Another business, never in the test.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c139-000000000004","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other Glam', 'other139', 'OG', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert not public.direct_transfers_on(), 'main switch off';
  assert not private.transfers_on(biz), 'no test yet';
  assert private.pay_route(biz, 'test') = 'paystack', 'Paystack as before';
end $$;

-- The owner can't switch the test on.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c139-000000000001","role":"authenticated"}', true);
do $$
begin
  perform public.admin_set_transfer_test((select v from t where k = 'biz'), true);
  assert false, 'only Tikka admin';
exception when others then null;
end $$;

-- Tikka admin switches it on for this business.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c139-000000000003","role":"authenticated"}', true);
select public.admin_set_transfer_test((select v from t where k = 'biz'), true);
select set_config('test.settings', public.admin_payment_settings()::text, true);
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  other uuid := (select v from t where k = 'other');
  s jsonb := current_setting('test.settings')::jsonb;
begin
  assert (s -> biz::text ->> 'transfer_test')::boolean and (s -> biz::text ->> 'has_number')::boolean, 'admin sees the test: ' || (s -> biz::text)::text;
  assert not public.direct_transfers_on(), 'the main switch stays off';
  assert private.transfers_on(biz), 'on for this business';
  assert private.pay_route(biz, 'test') = 'transfer', 'this business is paid by transfer';
  assert not private.transfers_on(other), 'not for anyone else';
end $$;

-- Get paid shows it to the owner.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c139-000000000001","role":"authenticated"}', true);
do $$
begin
  assert (public.transfer_state((select v from t where k = 'biz')) ->> 'on')::boolean, 'transfer_state on';
  assert (public.payout_state((select v from t where k = 'biz')) -> 'transfer' ->> 'on')::boolean, 'payout_state on';
end $$;

-- Off again: back to Paystack.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c139-000000000003","role":"authenticated"}', true);
select public.admin_set_transfer_test((select v from t where k = 'biz'), false);
reset role;
do $$
begin
  assert private.pay_route((select v from t where k = 'biz'), 'test') = 'paystack', 'off: Paystack again';
end $$;

rollback;
