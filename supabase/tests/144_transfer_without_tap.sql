-- Transfers without the customer's tap (20261231470000_transfer_without_tap.sql): the owner sees and
-- confirms transfers the customer never marked as sent; a copied account number is recorded once and
-- nudges the owner once after 10 minutes; strangers see nothing.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c144-000000000001', 'owner144@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c144-000000000002', 'stranger144@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c144-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('No Tap Glam', 'notap144', 'NT', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2000000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into t select 'bk', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '2 days', 'Bisi', '+2348029144001', true) ->> 'id')::uuid;
reset role;

-- A booking held for a transfer deposit, and two transfer payment links, none marked as sent.
update public.bookings set status = 'held', pay_by = 'transfer', deposit_kobo = 600000, hold_expires_at = now() + interval '30 minutes', source = 'page'
where id = (select v from t where k = 'bk');
insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, status, pay_by)
values ((select v from t where k = 'biz'), 'notap14401', 2000000, 'Soft glam', 'Ada', '+2348029144002', 'open', 'transfer'),
       ((select v from t where k = 'biz'), 'notap14402', 500000, 'Lashes', 'Kemi', '+2348029144003', 'open', 'transfer');
insert into t select 'l1', id from public.pay_links where token = 'notap14401';
insert into t select 'l2', id from public.pay_links where token = 'notap14402';

-- The customer copies the account number: recorded once (the first copy), server only.
do $$
declare
  first_copy timestamptz;
begin
  assert public.mark_transfer_copied('link', 'notap14401') = 'ok', 'copy recorded';
  first_copy := (select transfer_copied_at from public.pay_links where id = (select v from t where k = 'l1'));
  assert first_copy is not null, 'copied_at set';
  assert public.mark_transfer_copied('link', 'notap14401') = 'ok', 'a second copy is fine';
  assert (select transfer_copied_at from public.pay_links where id = (select v from t where k = 'l1')) = first_copy, 'keeps the first copy';
  assert public.mark_transfer_copied('booking', (select view_token from public.bookings where id = (select v from t where k = 'bk'))) = 'ok', 'booking copy';
  assert public.mark_transfer_copied('link', 'nosuchlink') = 'not_found', 'unknown link';
  assert public.mark_transfer_copied('other', 'notap14401') = 'not_found', 'unknown kind';
end $$;

-- Nudge: only once 10 minutes have passed since the copy, then only once.
do $$
begin
  assert jsonb_array_length(public.transfers_to_nudge()) = 0, 'not yet';
  update public.pay_links set transfer_copied_at = now() - interval '11 minutes' where id = (select v from t where k = 'l1');
  assert exists (select 1 from jsonb_array_elements(public.transfers_to_nudge()) x where (x ->> 'id')::uuid = (select v from t where k = 'l1')), 'due after 10 minutes';
  perform public.transfer_nudged('link', (select v from t where k = 'l1'));
  assert not exists (select 1 from jsonb_array_elements(public.transfers_to_nudge()) x where (x ->> 'id')::uuid = (select v from t where k = 'l1')), 'once';
end $$;

-- The owner sees all three, copied ones first, and confirms without the customer's tap.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c144-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  rows jsonb := public.unsent_transfers((select v from t where k = 'biz'));
  r jsonb;
begin
  assert jsonb_array_length(rows) = 3, 'two links and the booking';
  assert rows -> 2 ->> 'copied_at' is null, 'the one never copied is last';
  assert (rows -> 2 ->> 'id')::uuid = (select v from t where k = 'l2'), 'Kemi last';
  assert jsonb_array_length(public.waiting_transfers(biz)) = 0, 'none said sent';
  assert (select x ->> 'pay_by' from jsonb_array_elements(public.get_pay_links(biz)) x where (x ->> 'id')::uuid = (select v from t where k = 'l1')) = 'transfer', 'Money knows it is a transfer';

  r := public.answer_link_transfer((select v from t where k = 'l1'), true, null);
  assert r ->> 'kind' = 'received', 'confirmed without the tap';
  r := public.answer_transfer((select v from t where k = 'bk'), true, null);
  assert r ->> 'kind' = 'received', 'booking confirmed without the tap';
  assert jsonb_array_length(public.unsent_transfers(biz)) = 1, 'only Kemi left';

end $$;
reset role;

-- Not received keeps it on the list, in case the money comes later.
update public.pay_links set transfer_sent_at = now(), transfer_answer = 'not_received' where id = (select v from t where k = 'l2');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c144-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert jsonb_array_length(public.unsent_transfers(biz)) = 1, 'Kemi still there after Not received';
  assert (public.unsent_transfers(biz) -> 0 ->> 'not_received')::boolean, 'marked as not received';
end $$;
reset role;
do $$
begin
  assert (select status from public.bookings where id = (select v from t where k = 'bk')) = 'booked', 'booked';
end $$;

-- The customer taps I've sent it after the owner confirmed: no alert, the link is already paid.
do $$
begin
  assert public.mark_link_sent('notap14401') ->> 'kind' = 'paid', 'already paid';
end $$;

-- Strangers and visitors see nothing; the customer steps are server only.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c144-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.unsent_transfers((select v from t where k = 'biz'));
    raise exception 'a stranger saw transfers';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.mark_transfer_copied('link', 'notap14402');
    raise exception 'a signed-in user recorded a copy directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.transfers_to_nudge();
    raise exception 'a signed-in user read the nudges';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
