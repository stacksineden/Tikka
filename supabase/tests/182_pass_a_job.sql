-- Pass a job (20261231860000_pass_a_job.sql): only the owner, with Tikka Plus, and only a priced booking
-- still to come; the person passed to never sees the customer before they agree; the customer agrees
-- before anything moves; a new time asks everyone again; the deposit stays with the first business and
-- who owes whom is right both ways; it lands on a connected business's calendar with what's left to pay;
-- settling shows on Money once and can be undone; strangers reach nothing.
begin;

create temp table t (k text primary key, v uuid);
create temp table tok (k text primary key, v text);
grant all on t, tok to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c182-000000000001', 'lead182@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c182-000000000002', 'ada182@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000001","role":"authenticated"}', true);
insert into t select 'lead', public.create_business('Kemi Glam', 'kemi182', 'KG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000002","role":"authenticated"}', true);
insert into t select 'ada', public.create_business('Ada Beauty', 'ada182', 'AB', 'Beauty', 'Lagos', 'Lagos', 'Ikeja', '#9C3B5C', '#FFFFFF');
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'lead');

-- Three bookings: b1 at the customer's place with ₦30,000 of ₦100,000 paid; b2 at the shop, nothing paid; b3 paid in full.
create function pg_temp.bk(k text, p_code text, p_days int, price int, paid int, home text, ans text) returns void language sql as $$
  with x as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token,
      price_kobo, price_kind, deposit_paid_kobo, deposit_paid_at, deposit_method, deposit_counts, home_area, answers, detail)
    values ((select v from t where t.k = 'lead'), 'Bridal makeup', 120, now() + make_interval(days => p_days), now() + make_interval(days => p_days, mins => 120), 'Bisi', '+2348031820009', 'page',
      p_code, 'tok182' || k, price, 'fixed', nullif(paid, 0), case when paid > 0 then now() end, case when paid > 0 then 'transfer' end, true, home, ans,
      nullif(concat_ws(' · ', 'Full glam', ans), '')) returning id)
  insert into t select k, id from x;
$$;
select pg_temp.bk('b1', 'BK-CJTACA', 10, 10000000, 3000000, '5 Secret Close, Ikoyi', 'Call me on arrival, Bisi');
select pg_temp.bk('b2', 'BK-CJTACC', 11, 5000000, 0, null, null);
select pg_temp.bk('b3', 'BK-CJTACD', 12, 4000000, 4000000, null, null);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'lead'); b1 uuid := (select v from t where k = 'b1'); r jsonb; j jsonb;
begin
  r := public.save_circle_member(biz, null, 'Ada', 'Makeup', '+2348031820001');
  insert into t values ('m_ada', (r ->> 'id')::uuid);
  r := public.save_circle_member(biz, null, 'Tolu', 'Makeup', '+2348031820002');
  insert into t values ('m_tolu', (r ->> 'id')::uuid);
  assert public.start_pass(biz, b1, (select v from t where k = 'm_ada'), 60) ->> 'kind' = 'bad_percent', 'half at most';
  assert public.start_pass(biz, b1, gen_random_uuid(), 10) ->> 'kind' = 'not_found', 'only the circle';
  r := public.start_pass(biz, b1, (select v from t where k = 'm_ada'), 10);
  assert r ->> 'kind' = 'started', r::text;
  insert into t values ('p1', (r ->> 'id')::uuid);
  j := public.my_passes(biz) -> 0;
  assert j ->> 'state' = 'new' and (j ->> 'total_kobo')::int = 10000000 and (j ->> 'share_kobo')::int = 1000000 and (j ->> 'owed_kobo')::int = 2000000
     and (j ->> 'left_kobo')::int = 7000000, 'the sums: ' || j::text;
  insert into tok values ('p1', j ->> 'token');
  assert public.mark_pass_sent(biz, (select v from t where k = 'p1'), 'ask'), 'sent';
  assert public.settle_pass(biz, (select v from t where k = 'p1'), true) = 'not_found', 'nothing to settle yet';
  begin
    perform public.pass_job('x', null); assert false, 'server only';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.job_passes; assert false, 'no direct reads';
  exception when insufficient_privilege then null; end;
end $$;
-- A stranger.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.my_passes((select v from t where k = 'lead')); assert false, 'owner only';
  exception when insufficient_privilege then null; end;
  begin
    perform public.start_pass((select v from t where k = 'lead'), (select v from t where k = 'b1'), (select v from t where k = 'm_ada'), 10); assert false, 'owner only';
  exception when insufficient_privilege then null; end;
  -- Their own business, someone else's booking: they have no Plus either, and it isn't theirs.
  assert not public.cancel_pass((select v from t where k = 'ada'), (select v from t where k = 'p1')), 'not theirs to stop';
end $$;

reset role;
set local role service_role;
do $$
declare tk text := (select v from tok where k = 'p1'); j jsonb;
begin
  j := public.pass_job(tk, null);
  assert j::text !~ 'Bisi' and j::text !~ '820009' and j::text !~ 'Secret', 'nothing about the customer: ' || j::text;
  assert j ->> 'place' = 'Ikoyi' and j ->> 'detail' = 'Full glam' and j ->> 'state' = 'asked' and j -> 'customer' = 'null'::jsonb, j::text;
  assert public.pass_offer('tok182b1') is null, 'the customer sees nothing yet';
  assert public.answer_pass_offer('tok182b1', true) ->> 'kind' = 'off', 'nor can they agree yet';
  assert public.answer_pass(tk, true, null, null) ->> 'kind' = 'bad_link', 'their work first';
  assert public.answer_pass(tk, true, 'javascript:alert(1)', null) ->> 'kind' = 'bad_link', 'a real link';
  assert public.answer_pass(tk, true, 'https://instagram.com/adaglam', null) ->> 'kind' = 'answered', 'yes';
  j := public.pass_offer('tok182b1');
  assert j ->> 'state' = 'ask' and j ->> 'name' = 'Ada' and j ->> 'work_link' = 'https://instagram.com/adaglam' and j ->> 'phone' is null and not j ? 'share_kobo', 'the offer: ' || j::text;
  assert public.pass_alert((select v from t where k = 'p1')) ->> 'state' = 'accepted', 'the push';
end $$;
reset role;

-- A new time asks everyone again.
update public.bookings set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where id = (select v from t where k = 'b1');
do $$
begin
  assert public.pass_offer('tok182b1') is null, 'asked again';
  assert public.answer_pass((select v from tok where k = 'p1'), false, null, null) ->> 'kind' = 'answered', 'this day she can''t';
end $$;

-- Someone else, no: the booking stays. Then Ada, connected to her own business.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'lead'); r jsonb;
begin
  assert public.my_passes(biz) -> 0 ->> 'state' = 'declined', 'the owner sees it';
  r := public.start_pass(biz, (select v from t where k = 'b1'), (select v from t where k = 'm_tolu'), 0);
  assert jsonb_array_length(public.my_passes(biz)) = 1, 'one at a time';
  insert into tok select 'p_tolu', public.my_passes(biz) -> 0 ->> 'token';
end $$;
reset role;
do $$
declare tk text := (select v from tok where k = 'p_tolu');
begin
  assert public.pass_job((select v from tok where k = 'p1'), null) ->> 'state' = 'cancelled', 'the first link says so';
  assert public.answer_pass(tk, true, 'https://instagram.com/tolu', null) ->> 'kind' = 'answered', 'in';
  assert public.answer_pass_offer('tok182b1', false) ->> 'kind' = 'refused', 'no thanks';
  assert public.answer_pass_offer('tok182b1', true) ->> 'kind' = 'off', 'once';
  assert (select status from public.bookings where id = (select v from t where k = 'b1')) = 'booked', 'still hers';
  assert public.pass_job(tk, null) ->> 'state' = 'refused', 'Tolu sees';
end $$;
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead'); r jsonb;
begin
  r := public.start_pass(biz, (select v from t where k = 'b1'), (select v from t where k = 'm_ada'), 10);
  update tok set v = (select x ->> 'token' from jsonb_array_elements(public.my_passes(biz)) x) where k = 'p1';
  update t set v = (r ->> 'id')::uuid where k = 'p1';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000002","role":"authenticated"}', true);
do $$
begin
  assert public.connect_team_job((select v from t where k = 'ada'), (select v from tok where k = 'p1'), true) = 'done', 'connected from the link';
  assert public.pass_to_money((select v from t where k = 'ada'), (select v from tok where k = 'p1')) = 'not_found', 'nothing yet';
end $$;
reset role;
do $$
declare tk text := (select v from tok where k = 'p1'); ada uuid := (select v from t where k = 'ada'); r jsonb; j jsonb; n public.bookings%rowtype;
begin
  j := public.pass_job(tk, ada);
  assert (j ->> 'mine')::boolean and (j ->> 'clashes')::int = 0, 'mine: ' || j::text;
  assert public.answer_pass(tk, true, null, null) ->> 'kind' = 'answered', 'her Tikka page shows her work';
  assert public.pass_offer('tok182b1') ->> 'slug' = 'ada182', 'her page';
  insert into public.pay_links (business_id, booking_id, token, amount_kobo, note, status, paystack_mode)
  values ((select v from t where k = 'lead'), (select v from t where k = 'b1'), 'pass182lnk', 100000, 'Balance', 'open', 'test');
  r := public.answer_pass_offer('tok182b1', true);
  assert r ->> 'kind' = 'moved', r::text;
  select * into n from public.bookings where id = (r ->> 'new_booking')::uuid;
  assert n.business_id = ada and n.price_kobo = 7000000 and n.phone = '+2348031820009' and n.home_area = '5 Secret Close, Ikoyi' and n.status = 'booked'
     and n.detail like '%From Kemi Glam, ₦30,000 already paid to them', 'on her calendar: ' || n.detail;
  assert (select status from public.bookings where id = (select v from t where k = 'b1')) = 'cancelled', 'off the first';
  assert (select status from public.pay_links where token = 'pass182lnk') = 'cancelled', 'no more paying the first';
  assert (select deposit_paid_kobo from public.bookings where id = (select v from t where k = 'b1')) = 3000000, 'the deposit stays recorded';
  assert public.answer_pass_offer('tok182b1', true) ->> 'kind' = 'moved', 'twice is once';
  assert (select count(*) from public.bookings where business_id = ada) = 1, 'one booking';
  j := public.pass_offer('tok182b1');
  assert j ->> 'state' = 'moved' and j ->> 'phone' = '+2348031820001' and j ->> 'new_token' = n.view_token, 'the customer finds her: ' || j::text;
  assert public.pass_job(tk, null) -> 'customer' ->> 'phone' = '+2348031820009', 'and she finds the customer';
end $$;

-- Who owes whom.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'lead'); p uuid := (select v from t where k = 'p1'); r jsonb;
begin
  assert public.start_pass(biz, (select v from t where k = 'b1'), (select v from t where k = 'm_tolu'), 0) ->> 'kind' = 'not_booked', 'gone';
  assert not public.cancel_pass(biz, p), 'too late to stop';
  assert public.settle_pass(biz, p, true) = 'settled' and public.settle_pass(biz, p, true) = 'settled', 'sent, once';
end $$;
reset role;
do $$
declare biz uuid := (select v from t where k = 'lead'); e jsonb;
begin
  e := private.ledger_json(biz) -> 'expenses';
  assert jsonb_array_length(e) = 1 and (e -> 0 ->> 'kobo')::int = 2000000 and e -> 0 ->> 'pay_to' = 'Ada', 'on Money: ' || e::text;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000002","role":"authenticated"}', true);
do $$
declare ada uuid := (select v from t where k = 'ada'); tk text := (select v from tok where k = 'p1');
begin
  assert public.pass_to_money(ada, tk) = 'done' and public.pass_to_money(ada, tk) = 'done', 'in hers, once';
end $$;
reset role;
do $$
declare s jsonb := private.ledger_json((select v from t where k = 'ada')) -> 'sales';
begin
  assert jsonb_array_length(s) = 1 and (s -> 0 ->> 'total_kobo')::int = 2000000 and (s -> 0 ->> 'team_job')::boolean, 'not a customer: ' || s::text;
end $$;

-- Nothing paid: the new person owes the share. At the shop, they say where they work.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'lead'); r jsonb;
begin
  r := public.start_pass(biz, (select v from t where k = 'b2'), (select v from t where k = 'm_tolu'), 15);
  insert into t values ('p2', (r ->> 'id')::uuid);
  insert into tok select 'p2', x ->> 'token' from jsonb_array_elements(public.my_passes(biz)) x where x ->> 'id' = r ->> 'id';
end $$;
reset role;
do $$
declare tk text := (select v from tok where k = 'p2'); j jsonb;
begin
  assert public.pass_job(tk, null) ->> 'work_link' = 'https://instagram.com/tolu', 'remembered';
  assert public.answer_pass(tk, true, 'https://instagram.com/tolu', null) ->> 'kind' = 'bad_area', 'where do you work';
  assert public.answer_pass(tk, true, 'https://instagram.com/tolu', 'Yaba, Lagos') ->> 'kind' = 'answered', 'in';
  assert public.pass_offer('tok182b2') ->> 'area' = 'Yaba, Lagos', 'the customer sees where';
  assert public.answer_pass_offer('tok182b2', true) -> 'new_booking' = 'null'::jsonb, 'no Tikka business: the link has it all';
  j := public.pass_job(tk, null);
  assert (j ->> 'owed_kobo')::int = -750000 and j -> 'customer' ->> 'name' = 'Bisi', j::text;
end $$;
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead');
begin
  assert public.settle_pass(biz, (select v from t where k = 'p2'), true) = 'settled', 'she sent it';
end $$;
reset role;
do $$
declare biz uuid := (select v from t where k = 'lead'); s jsonb;
begin
  s := private.ledger_json(biz) -> 'sales';
  assert jsonb_array_length(s) = 1 and (s -> 0 ->> 'total_kobo')::int = 750000 and (s -> 0 ->> 'team_job')::boolean, 'money in: ' || s::text;
end $$;
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead');
begin
  assert public.settle_pass(biz, (select v from t where k = 'p2'), false) = 'open', 'undone';
end $$;
reset role;
do $$
begin
  assert jsonb_array_length(private.ledger_json((select v from t where k = 'lead')) -> 'sales') = 0, 'and off Money';
end $$;

-- Paid in full already: nothing left for the customer to pay, all but the share goes on.
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead'); r jsonb;
begin
  r := public.start_pass(biz, (select v from t where k = 'b3'), (select v from t where k = 'm_ada'), 0);
  insert into tok select 'p3', x ->> 'token' from jsonb_array_elements(public.my_passes(biz)) x where x ->> 'id' = r ->> 'id';
end $$;
reset role;
do $$
declare r jsonb;
begin
  assert public.answer_pass((select v from tok where k = 'p3'), true, null, null) ->> 'kind' = 'answered', 'in';
  r := public.answer_pass_offer('tok182b3', true);
  assert (select paid_in_full and price_kobo = 0 from public.bookings where id = (r ->> 'new_booking')::uuid), 'nothing to collect';
end $$;

-- What can't be passed, and forgetting the customer takes it all with it.
update public.businesses set plus_until = null where id = (select v from t where k = 'lead');
select pg_temp.bk('b4', 'BK-CJTACE', 13, null, 0, null, null);
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead');
begin
  assert public.start_pass(biz, (select v from t where k = 'b4'), (select v from t where k = 'm_ada'), 0) ->> 'kind' = 'needs_plus', 'Plus';
end $$;
reset role;
update public.businesses set plus_until = now() + interval '9 days' where id = (select v from t where k = 'lead');
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead');
begin
  assert public.start_pass(biz, (select v from t where k = 'b4'), (select v from t where k = 'm_ada'), 0) ->> 'kind' = 'no_price', 'a price first';
end $$;
reset role;
insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-c182-000000000009', 'admin182@test.tikka', 'authenticated', 'authenticated');
insert into public.profiles (user_id, is_admin) values ('00000000-0000-4000-c182-000000000009', true) on conflict (user_id) do update set is_admin = true;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c182-000000000009","role":"authenticated"}', true);
select public.admin_forget_person('+2348031820009');
reset role;
do $$
begin
  assert not exists (select 1 from public.bookings where phone = '+2348031820009'), 'both bookings';
  assert not exists (select 1 from public.job_passes where business_id = (select v from t where k = 'lead')), 'and the passes';
end $$;

rollback;
