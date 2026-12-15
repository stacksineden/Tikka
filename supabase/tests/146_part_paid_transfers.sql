-- Part-paid transfers (20261231490000_part_paid_transfers.sql): the customer says how much they sent;
-- less than the deposit keeps the time on hold for the rest (24 hours, never later than 2 hours
-- before); top-ups add up and book it; Book them anyway; a lapsed part-paid time asks the owner to
-- send the money back; over the price books at the price; short payment links leave the rest owed;
-- strangers see nothing.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c146-000000000001', 'owner146@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c146-000000000002', 'stranger146@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c146-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Part Paid Glam', 'partpaid146', 'PP', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2500000,"price_kind":"fixed","minutes":60}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 3, 0, 30, '{}');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');
insert into t select 'a', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '3 days', 'Ada', '+2348029146001', true) ->> 'id')::uuid;
insert into t select 'b', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '3 days 2 hours', 'Bisi', '+2348029146002', true) ->> 'id')::uuid;
insert into t select 'c', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '4 days', 'Chi', '+2348029146003', true) ->> 'id')::uuid;
insert into t select 'd', (public.add_booking((select v from t where k = 'biz'), (select v from t where k = 'svc'),
  date_trunc('hour', now()) + interval '5 hours', 'Dayo', '+2348029146004', true) ->> 'id')::uuid;
reset role;

-- Four website bookings held for a ₦12,500 transfer deposit on a ₦25,000 soft glam.
update public.bookings set status = 'held', pay_by = 'transfer', deposit_kobo = 1250000, price_kobo = 2500000,
       hold_expires_at = now() + interval '30 minutes', source = 'page'
where id in (select v from t where k in ('a', 'b', 'c', 'd'));
insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, status, pay_by)
values ((select v from t where k = 'biz'), 'partpd1461', 2000000, 'Soft glam', 'Eki', '+2348029146005', 'open', 'transfer');
insert into t select 'l', id from public.pay_links where token = 'partpd1461';

-- The customer says how much they sent (server only).
do $$
declare
  tok text := (select view_token from public.bookings where id = (select v from t where k = 'a'));
  r jsonb;
begin
  assert public.mark_transfer_sent(tok, 50) ->> 'kind' = 'bad_amount', 'too small an amount';
  r := public.mark_transfer_sent(tok, 500000);
  assert r ->> 'kind' = 'sent' and (r ->> 'alert')::boolean, 'sent with an amount';
  assert (select transfer_said_kobo from public.bookings where id = (select v from t where k = 'a')) = 500000, 'said kept';
  assert (public.transfer_alert('booking', (select v from t where k = 'a')) ->> 'kobo')::int = 500000, 'alert says what they sent';
  assert public.mark_transfer_sent((select view_token from public.bookings where id = (select v from t where k = 'c'))) ->> 'kind' = 'sent', 'the old call still works';
  assert public.mark_link_sent('partpd1461', 1500000) ->> 'kind' = 'sent', 'link with an amount';
end $$;

create temp table res (k text primary key, j jsonb);
grant all on res to authenticated;

-- ₦5,000 of ₦12,500: not booked, the time waits for the rest.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c146-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  a uuid := (select v from t where k = 'a');
begin
  insert into res values ('w1', (select x from jsonb_array_elements(public.waiting_transfers(biz)) x where (x ->> 'id')::uuid = a));
  insert into res values ('a1', public.answer_transfer(a, true, 500000));
  insert into res values ('waiting1', public.waiting_transfers(biz));
  insert into res values ('part1', public.part_paid_transfers(biz));
  insert into res values ('unsent1', public.unsent_transfers(biz));
end $$;
reset role;
do $$
declare
  a uuid := (select v from t where k = 'a');
  bk public.bookings%rowtype;
begin
  assert ((select j from res where k = 'w1') ->> 'said_kobo')::int = 500000, 'owner sees what they said';
  assert ((select j from res where k = 'w1') ->> 'kobo')::int = 1250000, 'and what was asked';
  assert (select j ->> 'kind' from res where k = 'a1') = 'part', 'part-paid';
  assert ((select j from res where k = 'a1') ->> 'left_kobo')::int = 750000, '₦7,500 left';
  select * into bk from public.bookings where id = a;
  assert bk.status = 'held' and bk.transfer_answer = 'part' and bk.transfer_received_kobo = 500000, 'held, part';
  assert bk.hold_expires_at between now() + interval '23 hours 59 minutes' and now() + interval '24 hours 1 minute', '24 hours';
  assert bk.deposit_paid_at is null, 'no deposit yet';
  assert not exists (select 1 from jsonb_array_elements((select j from res where k = 'waiting1')) x where (x ->> 'id')::uuid = a), 'off the waiting list';
  assert (select x ->> 'state' from jsonb_array_elements((select j from res where k = 'part1')) x where (x ->> 'id')::uuid = a) = 'waiting', 'waiting for the rest';
  assert not exists (select 1 from jsonb_array_elements((select j from res where k = 'unsent1')) x where (x ->> 'id')::uuid = a), 'not on the unsent list';

  -- Ada sends the rest: a new transfer for the owner, asking ₦7,500.
  assert public.mark_transfer_sent((select view_token from public.bookings where id = a), 700000) ->> 'alert' = 'true', 'top-up alerts the owner';
  assert (public.booking_pass((select view_token from public.bookings where id = a)) ->> 'transfer_received_kobo')::int = 500000, 'pass shows what came in';
  insert into res values ('until_a', to_jsonb((select transfer_part_until from public.bookings where id = a)));
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c146-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  a uuid := (select v from t where k = 'a');
begin
  insert into res values ('w2', (select x from jsonb_array_elements(public.waiting_transfers(biz)) x where (x ->> 'id')::uuid = a));
  insert into res values ('a2', public.answer_transfer(a, true, 700000));
  insert into res values ('anyway', public.book_part_paid(a));
  insert into res values ('anyway2', public.book_part_paid(a));
  insert into res values ('b1', public.answer_transfer((select v from t where k = 'b'), true, 500000));
  insert into res values ('b2', public.answer_transfer((select v from t where k = 'b'), true, 750000));
  insert into res values ('c1', public.answer_transfer((select v from t where k = 'c'), true, 3000000));
  insert into res values ('part2', public.part_paid_transfers(biz));
  insert into res values ('c_back', to_jsonb(public.transfer_refund_done((select v from t where k = 'c'))));
  insert into res values ('d1', public.answer_transfer((select v from t where k = 'd'), true, 200000));
  insert into res values ('d2', public.answer_transfer((select v from t where k = 'd'), false));
  insert into res values ('l1', public.answer_link_transfer((select v from t where k = 'l'), true, 1500000));
end $$;
reset role;
do $$
declare
  a uuid := (select v from t where k = 'a');
  d uuid := (select v from t where k = 'd');
begin
  assert ((select j from res where k = 'w2') ->> 'kobo')::int = 750000 and ((select j from res where k = 'w2') ->> 'received_kobo')::int = 500000, 'still asked ₦7,500';
  assert ((select j from res where k = 'w2') ->> 'said_kobo')::int = 700000, 'they said ₦7,000';
  -- ₦7,000 came in: ₦12,000 of ₦12,500, still part-paid, same deadline.
  assert (select j ->> 'kind' from res where k = 'a2') = 'part' and ((select j from res where k = 'a2') ->> 'left_kobo')::int = 50000, '₦500 left';
  assert (select count(*) from public.transfer_parts where booking_id = a) = 2, 'both kept';
  -- Book them anyway: booked with ₦12,000, the rest at the appointment.
  assert (select j ->> 'kind' from res where k = 'anyway') = 'received', 'booked anyway';
  assert (select j ->> 'kind' from res where k = 'anyway2') = 'already', 'once';
  assert (select status from public.bookings where id = a) = 'booked', 'booked';
  assert (select deposit_paid_kobo from public.bookings where id = a) = 1200000, '₦12,000 paid';

  -- Bisi: ₦5,000 then the rest; reaching the deposit books it by itself.
  assert (select j ->> 'kind' from res where k = 'b1') = 'part', 'Bisi part';
  assert (select j ->> 'kind' from res where k = 'b2') = 'received', 'deposit reached: booked';
  assert (select deposit_paid_kobo from public.bookings where id = (select v from t where k = 'b')) = 1250000, '₦12,500';

  -- Chi sends ₦30,000 for a ₦25,000 service: booked at the price, ₦5,000 to send back.
  assert (select j ->> 'kind' from res where k = 'c1') = 'received' and ((select j from res where k = 'c1') ->> 'back_kobo')::int = 500000, 'over the price';
  assert (select deposit_paid_kobo from public.bookings where id = (select v from t where k = 'c')) = 2500000, 'kept at the price';
  assert (select x ->> 'state' from jsonb_array_elements((select j from res where k = 'part2')) x where (x ->> 'id')::uuid = (select v from t where k = 'c')) = 'refund', 'send back the difference';
  assert (select j #>> '{}' from res where k = 'c_back') = 'done', 'sent back';
  assert (select status from public.bookings where id = (select v from t where k = 'c')) = 'booked', 'still booked';

  -- Dayo's appointment is in 5 hours: the wait ends 2 hours before it.
  assert (select j ->> 'kind' from res where k = 'd1') = 'part', 'Dayo part';
  assert (select transfer_part_until from public.bookings where id = d)
         between (select starts_at from public.bookings where id = d) - interval '2 hours 1 minute'
             and (select starts_at from public.bookings where id = d) - interval '1 hour 59 minutes', '2 hours before';
  -- Nothing came in for a top-up: still part-paid, the customer is told.
  assert (select transfer_answer from public.bookings where id = d) = 'part', 'still part';
  assert (select transfer_missing_at from public.bookings where id = d) is not null, 'customer is told';

  -- A short payment link: paid with what came in, the rest owed on the sale.
  assert (select j ->> 'kind' from res where k = 'l1') = 'received' and ((select j from res where k = 'l1') ->> 'left_kobo')::int = 500000, 'link short';
  assert (select total_kobo from public.sales where id = (select sale_id from public.pay_links where id = (select v from t where k = 'l'))) = 2000000, 'sale keeps the full amount';

  -- Dayo's wait runs out: the time is free again, the pass says so, and there's nothing to pay into.
  update public.bookings set hold_expires_at = now() - interval '1 minute' where id = d;
  assert (public.booking_pass((select view_token from public.bookings where id = d)) ->> 'transfer_lapsed')::boolean, 'pass says the time was not kept';
  assert public.booking_pass((select view_token from public.bookings where id = d)) -> 'account' = 'null'::jsonb, 'no account to pay into';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c146-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d uuid := (select v from t where k = 'd');
begin
  insert into res values ('part3', (select x from jsonb_array_elements(public.part_paid_transfers(biz)) x where (x ->> 'id')::uuid = d));
  insert into res values ('holds', public.unpaid_holds(biz));
  insert into res values ('d_back', to_jsonb(public.transfer_refund_done(d)));
  insert into res values ('part4', public.part_paid_transfers(biz));
end $$;
reset role;
do $$
declare
  d uuid := (select v from t where k = 'd');
begin
  assert (select j ->> 'state' from res where k = 'part3') = 'refund' and ((select j from res where k = 'part3') ->> 'refund_kobo')::int = 200000, 'send back ₦2,000';
  assert not exists (select 1 from jsonb_array_elements((select j from res where k = 'holds')) h where (h ->> 'id')::uuid = d), 'not under Didn''t finish paying';
  assert (select j #>> '{}' from res where k = 'd_back') = 'done', 'sent back';
  assert (select status from public.bookings where id = d) = 'cancelled', 'cancelled with it';
  assert not exists (select 1 from jsonb_array_elements((select j from res where k = 'part4')) x where (x ->> 'id')::uuid = d), 'off the list';
end $$;

-- Strangers see nothing; the customer step is server only.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c146-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.part_paid_transfers((select v from t where k = 'biz'));
    raise exception 'a stranger saw part payments';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.book_part_paid((select v from t where k = 'a'));
    raise exception 'a stranger booked one';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.mark_transfer_sent('x', 500000);
    raise exception 'a signed-in user marked a transfer directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
