-- Vendor circle, Bring a team (20261231850000_vendor_circle.sql): the circle and a new team need Tikka
-- Plus; the customer pays one price and never sees an amount, a number or a name the owner hides; each
-- person sees only their own job and amount; I'm in and I can't make it reach the owner; a change of
-- amount or day is asked again; a replacement keeps the customer's price; a connected business gets the
-- day on its calendar once it's booked, and gets it back when it isn't; paying shows on Money, once;
-- strangers reach nothing; forgetting a person takes them off every circle.
begin;

create temp table t (k text primary key, v uuid);
create temp table tok (k text primary key, v text);
grant all on t, tok to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c181-000000000001', 'lead181@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c181-000000000002', 'gele181@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c181-000000000003', 'other181@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000001","role":"authenticated"}', true);
insert into t select 'lead', public.create_business('Kemi Glam', 'kemi181', 'KG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000002","role":"authenticated"}', true);
insert into t select 'gele', public.create_business('Ada Gele', 'ada181', 'AG', 'Beauty', 'Lagos', 'Lagos', 'Ikeja', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000003","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other', 'other181', 'OT', 'Beauty', 'Lagos', 'Lagos', 'Ikeja', '#9C3B5C', '#FFFFFF');

-- The circle.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'lead');
begin
  assert public.save_circle_member(biz, null, 'Ada', 'Gele', '+2348031810001') ->> 'kind' = 'needs_plus', 'Plus first';
end $$;
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'lead');
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead'); r jsonb;
begin
  assert public.save_circle_member(biz, null, 'A', 'Gele', '+2348031810001') ->> 'kind' = 'bad_name', 'a name';
  assert public.save_circle_member(biz, null, 'Ada', '', '+2348031810001') ->> 'kind' = 'bad_does', 'what they do';
  assert public.save_circle_member(biz, null, 'Ada', 'Gele', '0803') ->> 'kind' = 'bad_phone', 'a number';
  r := public.save_circle_member(biz, null, 'Ada', 'Gele', '+2348031810001');
  insert into t values ('ada', (r ->> 'id')::uuid);
  assert public.save_circle_member(biz, null, 'Ada again', 'Gele', '+2348031810001') ->> 'kind' = 'already', 'one per number';
  r := public.save_circle_member(biz, null, 'Dayo', 'Photos', '+2348031810002');
  insert into t values ('dayo', (r ->> 'id')::uuid);
  r := public.save_circle_member(biz, null, 'Femi', 'Photos', '+2348031810003');
  insert into t values ('femi', (r ->> 'id')::uuid);
  assert jsonb_array_length(public.my_circle(biz)) = 3, 'three people';
end $$;

-- The quote.
do $$
declare
  biz uuid := (select v from t where k = 'lead');
  base jsonb := jsonb_build_object('first_name', 'Bisi', 'phone', '+2348031810009', 'title', 'Wedding makeup',
    'starts_at', (((now() at time zone 'Africa/Lagos')::date + 40)::timestamp + time '07:00') at time zone 'Africa/Lagos', 'whole_day', true, 'place', 'Ikeja',
    'lines', '[{"label":"Bridal makeup","kobo":22000000}]'::jsonb, 'deposit_kobo', 25000000);
  team jsonb;
  r jsonb; q jsonb; x jsonb;
begin
  team := jsonb_build_array(jsonb_build_object('member_id', (select v from t where k = 'ada'), 'kobo', 8000000), jsonb_build_object('member_id', (select v from t where k = 'dayo'), 'kobo', 20000000));
  assert public.save_quote(biz, null, base || jsonb_build_object('team', jsonb_build_array(team -> 0, team -> 0))) ->> 'kind' = 'bad_team', 'once each';
  assert public.save_quote(biz, null, base || jsonb_build_object('team', jsonb_build_array(jsonb_build_object('member_id', gen_random_uuid(), 'kobo', 100000)))) ->> 'kind' = 'bad_team', 'only from the circle';
  r := public.save_quote(biz, null, base || jsonb_build_object('team', team));
  assert r ->> 'kind' = 'saved', r::text;
  insert into t values ('q', (r ->> 'id')::uuid);
  insert into tok values ('q', r ->> 'token');
  q := public.my_quotes(biz) -> 0;
  assert (q ->> 'total_kobo')::int = 50000000, 'she pays for everyone: ' || (q ->> 'total_kobo');
  assert jsonb_array_length(q -> 'team') = 2 and q -> 'team' -> 0 ->> 'name' = 'Ada' and q -> 'team' -> 1 ->> 'name' = 'Dayo', 'in order';
  for x in select * from jsonb_array_elements(q -> 'team') loop
    insert into t values ('row_' || lower(x ->> 'name'), (x ->> 'id')::uuid);
    insert into tok values (lower(x ->> 'name'), x ->> 'token');
    assert public.mark_team_sent(biz, (x ->> 'id')::uuid, 'ask'), 'asked';
  end loop;
  assert public.pay_team_member(biz, (select v from t where k = 'row_ada'), true) = 'not_in', 'nobody is paid before they say yes';
  -- Code from before (no team in the data) keeps the team and the total.
  assert public.save_quote(biz, (r ->> 'id')::uuid, base || '{"note":"Touch-ups"}') ->> 'kind' = 'saved', 'old code still saves';
  q := public.my_quotes(biz) -> 0;
  assert (q ->> 'total_kobo')::int = 50000000 and jsonb_array_length(q -> 'team') = 2, 'team kept';
end $$;

-- Ada's link: her own job and amount only.
set local role service_role;
do $$
declare j jsonb; p jsonb;
begin
  j := public.team_job((select v from tok where k = 'ada'), null);
  assert (j ->> 'kobo')::int = 8000000 and j ->> 'does' = 'Gele' and j ->> 'job' = 'waiting', j::text;
  assert j::text not like '%Bisi%' and j::text not like '%2348031810009%' and j::text not like '%50000000%' and j::text not like '%Dayo%', 'nothing else: ' || j::text;
  p := public.quote_page((select v from tok where k = 'q'), 'live');
  assert (p ->> 'total_kobo')::int = 50000000 and (p ->> 'one_price')::boolean, 'one price';
  assert p::text not like '%8000000%' and p::text not like '%22000000%' and p::text not like '%23480318100%', 'no amounts or numbers: ' || p::text;
  assert p -> 'team' -> 0 ->> 'does' = 'Gele' and p -> 'team' -> 0 ->> 'name' is null, 'no name before a yes';
  assert public.answer_team_job((select v from tok where k = 'ada'), true) ->> 'kind' = 'answered', 'in';
  assert public.answer_team_job((select v from tok where k = 'ada'), true) ->> 'kind' = 'same', 'twice is once';
  assert public.answer_team_job((select v from tok where k = 'dayo'), true) ->> 'kind' = 'answered', 'dayo in';
  assert public.answer_team_job('nope', true) ->> 'kind' = 'not_found', 'no such link';
  p := public.quote_page((select v from tok where k = 'q'), 'live');
  assert p -> 'team' -> 0 ->> 'name' = 'Ada', 'named once in';
  assert public.team_answer_alert((select v from t where k = 'row_ada')) ->> 'answer' = 'in', 'the owner is told';
end $$;

-- A new amount is asked again; nobody else is.
set local role authenticated;
do $$
declare
  biz uuid := (select v from t where k = 'lead'); q jsonb; d jsonb;
begin
  q := public.my_quotes(biz) -> 0;
  d := jsonb_build_object('first_name', 'Bisi', 'phone', '+2348031810009', 'title', 'Wedding makeup', 'starts_at', q ->> 'starts_at', 'whole_day', true, 'place', 'Ikeja',
    'lines', '[{"label":"Bridal makeup","kobo":22000000}]'::jsonb, 'deposit_kobo', 25000000, 'show_team', false,
    'team', jsonb_build_array(jsonb_build_object('member_id', (select v from t where k = 'ada'), 'kobo', 9000000), jsonb_build_object('member_id', (select v from t where k = 'dayo'), 'kobo', 20000000)));
  assert public.save_quote(biz, (q ->> 'id')::uuid, d) ->> 'kind' = 'saved', 'changed';
  q := public.my_quotes(biz) -> 0;
  assert (q ->> 'total_kobo')::int = 51000000, 'the total follows';
  assert q -> 'team' -> 0 ->> 'answer' is null and q -> 'team' -> 1 ->> 'answer' = 'in', 'only Ada is asked again';
  assert q -> 'team' -> 0 ->> 'token' = (select v from tok where k = 'ada'), 'same link';
end $$;
set local role service_role;
do $$
begin
  assert public.quote_page((select v from tok where k = 'q'), 'live') -> 'team' -> 1 ->> 'name' is null, 'names off for this job';
  assert public.answer_team_job((select v from tok where k = 'ada'), true) ->> 'kind' = 'answered', 'in again';
end $$;

-- Ada has a business on Tikka: she connects from her link, and nobody else can take her place.
set local role authenticated;
do $$
declare lead uuid := (select v from t where k = 'lead');
begin
  assert public.connect_team_job(lead, (select v from tok where k = 'ada'), true) = 'not_found', 'not the lead';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000002","role":"authenticated"}', true);
  assert public.connect_team_job((select v from t where k = 'gele'), (select v from tok where k = 'ada'), true) = 'done', 'connected';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000003","role":"authenticated"}', true);
  assert public.connect_team_job((select v from t where k = 'other'), (select v from tok where k = 'ada'), true) = 'not_found', 'already hers';
  begin
    perform public.connect_team_job((select v from t where k = 'gele'), (select v from tok where k = 'dayo'), true);
    assert false, 'only the owner connects a business';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from public.booking_blocks where business_id = (select v from t where k = 'gele')), 'not before it is booked';
end $$;

-- Booked: the day goes on Ada's calendar, and the pass lists what's included without prices.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000001","role":"authenticated"}', true);
do $$
declare r jsonb;
begin
  r := public.book_quote((select v from t where k = 'q'), 25000000, 'transfer', null);
  assert r ->> 'kind' = 'booked', r::text;
  insert into t values ('bk', (r ->> 'id')::uuid);
end $$;
reset role;
do $$
declare bl public.booking_blocks%rowtype; b public.bookings%rowtype; j jsonb;
begin
  select * into bl from public.booking_blocks where business_id = (select v from t where k = 'gele');
  assert bl.note = 'Gele for Kemi Glam' and bl.ends_at - bl.starts_at = interval '1 day', 'her day is kept';
  select * into b from public.bookings where id = (select v from t where k = 'bk');
  assert b.detail = 'Bridal makeup · Gele · Photos', b.detail;
  j := public.team_job((select v from tok where k = 'ada'), (select v from t where k = 'gele'));
  assert j ->> 'job' = 'booked' and (j ->> 'mine')::boolean and (j ->> 'clashes')::int = 0, j::text;
  assert public.team_job((select v from tok where k = 'ada'), (select v from t where k = 'other')) -> 'clashes' = 'null'::jsonb, 'only she sees her clashes';
end $$;
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token)
select (select v from t where k = 'gele'), 'Gele', 60, starts_at + interval '5 hours', starts_at + interval '6 hours', 'Zee', '+2348031810010', 'owner', 'BK-CJTAAH', 'tok181clash'
from public.bookings where id = (select v from t where k = 'bk');
do $$
begin
  assert (public.team_job((select v from tok where k = 'ada'), (select v from t where k = 'gele')) ->> 'clashes')::int = 1, 'a clash, for her to see';
end $$;

-- Dayo drops out; Femi replaces Dayo; the customer's price stays.
set local role service_role;
do $$
begin
  assert public.answer_team_job((select v from tok where k = 'dayo'), false) ->> 'kind' = 'answered', 'out';
end $$;
reset role;
update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'lead');
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead'); q jsonb;
begin
  assert public.add_to_team(biz, (select v from t where k = 'q'), (select v from t where k = 'femi'), 20000000, null) = 'needs_plus', 'one more is Plus';
  assert public.add_to_team(biz, (select v from t where k = 'q'), (select v from t where k = 'femi'), 49000000, (select v from t where k = 'row_dayo')) = 'too_much', 'never more than she pays';
  assert public.add_to_team(biz, (select v from t where k = 'q'), (select v from t where k = 'femi'), 21000000, (select v from t where k = 'row_dayo')) = 'added', 'a replacement never needs Plus';
  assert public.save_circle_member(biz, null, 'Gbenga', 'Photos', '+2348031810004') ->> 'kind' = 'saved', 'nor someone new for a booked job';
  q := public.my_quotes(biz) -> 0;
  assert (q ->> 'total_kobo')::int = 51000000 and (q -> 'job' ->> 'price_kobo')::int = 51000000, 'same price';
  assert (q -> 'job' ->> 'paid_kobo')::int = 25000000, 'what she has paid';
  assert (select string_agg(x ->> 'name', ',') from jsonb_array_elements(q -> 'team') x) = 'Ada,Femi', 'Femi is on it';
  insert into tok select 'femi', x ->> 'token' from jsonb_array_elements(q -> 'team') x where x ->> 'name' = 'Femi';
end $$;
set local role service_role;
do $$
begin
  assert (public.team_job((select v from tok where k = 'dayo'), null) ->> 'removed')::boolean, 'Dayo is told';
  assert public.answer_team_job((select v from tok where k = 'dayo'), true) ->> 'kind' = 'removed', 'and can''t come back alone';
end $$;

-- Paying Ada: on Money as hers, once; undo takes it away.
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'lead'); l jsonb; ada uuid := (select v from t where k = 'row_ada');
begin
  assert public.pay_team_member(biz, ada, true) = 'paid' and public.pay_team_member(biz, ada, true) = 'paid', 'paid';
  l := public.get_ledger(biz);
  assert jsonb_array_length(l -> 'expenses') = 1 and (l -> 'expenses' -> 0 ->> 'kobo')::int = 9000000 and l -> 'expenses' -> 0 ->> 'pay_to' = 'Ada', l::text;
  assert public.remove_from_team(biz, ada) = 'team_paid', 'paid people stay';
  assert public.pay_team_member(biz, ada, false) = 'unpaid', 'undo';
  assert jsonb_array_length(public.get_ledger(biz) -> 'expenses') = 0, 'and it is off Money';
  assert public.pay_team_member(biz, ada, true) = 'paid', 'paid for good';
  -- Ada counts it in her own Money, once, and it isn't a customer.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000002","role":"authenticated"}', true);
  assert public.team_pay_to_money((select v from t where k = 'gele'), (select v from tok where k = 'ada')) = 'done', 'added';
  assert public.team_pay_to_money((select v from t where k = 'gele'), (select v from tok where k = 'ada')) = 'done', 'twice is once';
  l := public.get_ledger((select v from t where k = 'gele'));
  assert jsonb_array_length(l -> 'sales') = 1 and (l -> 'sales' -> 0 ->> 'team_job')::boolean and l -> 'sales' -> 0 ->> 'name' = 'Kemi Glam', l::text;
  assert public.team_pay_to_money((select v from t where k = 'gele'), (select v from tok where k = 'femi')) = 'not_found', 'only her own';
  -- Strangers.
  begin
    perform public.my_circle((select v from t where k = 'lead'));
    assert false, 'nobody sees her circle';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.team_job('x', null);
    assert false, 'server only';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The day moves: whoever isn't paid is asked again. Cancelled: Ada gets her day back.
reset role;
update public.quote_team set paid_at = null where id = (select v from t where k = 'row_ada');
update public.bookings set starts_at = starts_at + interval '7 days', ends_at = ends_at + interval '7 days' where id = (select v from t where k = 'bk');
do $$
begin
  assert (select answer from public.quote_team where id = (select v from t where k = 'row_ada')) is null, 'asked again';
  assert not exists (select 1 from public.booking_blocks where business_id = (select v from t where k = 'gele')), 'the old day is free';
  assert public.answer_team_job((select v from tok where k = 'ada'), true) ->> 'kind' = 'answered', 'yes to the new day';
  assert (select x.starts_at::date - now()::date from public.booking_blocks x where business_id = (select v from t where k = 'gele')) between 45 and 48, 'the new day is kept';
end $$;
update public.bookings set status = 'cancelled' where id = (select v from t where k = 'bk');
do $$
begin
  assert not exists (select 1 from public.booking_blocks where business_id = (select v from t where k = 'gele')), 'given back';
end $$;

-- Forgetting someone takes them off the circle and their jobs.
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c181-000000000003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c181-000000000003","role":"authenticated"}', true);
do $$
begin
  assert jsonb_array_length(public.admin_person_lookup('+2348031810001') -> 'circles') = 1, 'seen';
  assert (public.admin_forget_person('+2348031810001') ->> 'circles')::int = 1, 'gone';
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from public.quote_team where id = (select v from t where k = 'row_ada')), 'with the job';
end $$;

rollback;
