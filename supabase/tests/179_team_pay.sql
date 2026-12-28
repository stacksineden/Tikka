-- Team pay (20261231830000_team_pay.sql): owner only, Tikka Plus to set and mark pay, a job is paid
-- once and only to the person who did it, the spending shows on Money with whose pay it was, and undo
-- brings the jobs back and takes the spending away.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to authenticated;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c179-000000000001', 'owner179@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c179-000000000002', 'staff179@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c179-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Braids 179', 'braids179', 'BQ', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_booking_settings((select v from t where k = 'biz'), true, 3, 0, 30, '{}');
reset role;
update public.businesses set plus_until = now() + interval '20 days', pro_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c179-000000000002', 'staff');
set local role authenticated;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
  n text;
begin
  insert into t values ('tola', (public.save_booking_person(biz, null, 'Tola') ->> 'id')::uuid), ('bisi', (public.save_booking_person(biz, null, 'Bisi') ->> 'id')::uuid);
  foreach n in array array['a', 'b', 'c'] loop
    r := public.add_booking(biz, null, now(), 'Ada', '+2348031790001', true, null, null, '{"name":"Knotless","price_kobo":2000000,"minutes":60}');
    insert into t values (n, (r ->> 'id')::uuid);
    perform public.mark_booking(biz, (r ->> 'id')::uuid, 'arrived');
    perform public.set_booking_person(biz, (r ->> 'id')::uuid, (select v from t where k = case when n = 'c' then 'bisi' else 'tola' end), true);
  end loop;
end $$;
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  tola uuid := (select v from t where k = 'tola');
  a uuid := (select v from t where k = 'a');
  b uuid := (select v from t where k = 'b');
  c uuid := (select v from t where k = 'c');
  jobs jsonb := jsonb_build_array(jsonb_build_object('id', a, 'kobo', 800000), jsonb_build_object('id', b, 'kobo', 800000));
  r jsonb;
begin
  assert public.set_person_pay(biz, tola, 'share', 0) = 'bad_pay', '0%';
  assert public.set_person_pay(biz, tola, 'share', 101) = 'bad_pay', '101%';
  assert public.set_person_pay(biz, tola, 'job', null) = 'bad_pay', 'no amount';
  assert public.set_person_pay(biz, tola, 'salary', 5) = 'bad_pay', 'no such kind';
  assert public.set_person_pay(biz, tola, 'job', 500000) = 'saved', 'per job';
  assert public.set_person_pay(biz, tola, 'share', 40) = 'saved', 'a share';
  r := public.team_pay(biz);
  assert (select x ->> 'kind' = 'share' and (x ->> 'percent')::int = 40 and x ->> 'kobo' is null from jsonb_array_elements(r -> 'people') x where x ->> 'name' = 'Tola'), r::text;
  assert public.set_person_pay(biz, gen_random_uuid(), 'share', 40) = 'not_found', 'unknown';

  assert public.pay_person(biz, tola, '[]', 1600000, true) ->> 'kind' = 'no_jobs', 'nothing';
  assert public.pay_person(biz, tola, jobs, 0, true) ->> 'kind' = 'bad_amount', 'no amount';
  assert public.pay_person(biz, tola, jsonb_build_array(jsonb_build_object('id', c, 'kobo', 1)), 1600000, true) ->> 'kind' = 'changed', 'someone else''s job';
  assert public.pay_person(biz, tola, jsonb_build_array(jobs -> 0, jobs -> 0), 1600000, true) ->> 'kind' = 'changed', 'the same job twice';
  r := public.pay_person(biz, tola, jobs, 1600000, true);
  assert r ->> 'kind' = 'paid', r::text; insert into t values ('pay', (r ->> 'id')::uuid);
  assert public.pay_person(biz, tola, jobs, 1600000, true) ->> 'kind' = 'changed', 'never twice';
  r := public.team_pay(biz);
  assert jsonb_array_length(r -> 'paid') = 2 and r -> 'payouts' -> 0 ->> 'name' = 'Tola' and (r -> 'payouts' -> 0 ->> 'spent')::boolean, r::text;
  r := public.get_ledger(biz) -> 'expenses';
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'pay_to' = 'Tola' and (r -> 0 ->> 'kobo')::int = 1600000, r::text;
  -- Given to Bisi afterwards: still paid.
  perform public.set_booking_person(biz, a, (select v from t where k = 'bisi'), true);
  assert public.pay_person(biz, (select v from t where k = 'bisi'), jsonb_build_array(jobs -> 0), 800000, true) ->> 'kind' = 'changed', 'paid once, whoever has it now';
  perform public.set_booking_person(biz, a, tola, true);

  -- Undo: jobs unpaid, spending gone. Then paid without counting it on Money.
  assert public.undo_team_pay(biz, (select v from t where k = 'pay')), 'undone';
  assert not public.undo_team_pay(biz, (select v from t where k = 'pay')), 'only once';
  assert jsonb_array_length(public.get_ledger(biz) -> 'expenses') = 0, 'spending gone';
  assert jsonb_array_length(public.team_pay(biz) -> 'paid') = 0, 'unpaid again';
  assert public.pay_person(biz, tola, jsonb_build_array(jobs -> 0), 500000, false) ->> 'kind' = 'paid', 'their own amount';
  assert jsonb_array_length(public.get_ledger(biz) -> 'expenses') = 0, 'not on Money';
  -- Taken off the list: still there to be paid.
  perform public.remove_booking_person(biz, tola);
  assert (select (x ->> 'removed')::boolean from jsonb_array_elements(public.team_pay(biz) -> 'people') x where x ->> 'name' = 'Tola'), 'still shown';
  assert public.pay_person(biz, tola, jsonb_build_array(jobs -> 1), 800000, true) ->> 'kind' = 'paid', 'and paid';
  begin perform 1 from public.team_payouts; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c179-000000000002","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  begin perform public.team_pay(biz); assert false, 'staff: no pay'; exception when insufficient_privilege then null; end;
  begin perform public.set_person_pay(biz, (select v from t where k = 'bisi'), 'share', 90); assert false, 'staff: no setting'; exception when insufficient_privilege then null; end;
  begin perform public.pay_person(biz, (select v from t where k = 'bisi'), '[]', 100, true); assert false, 'staff: no paying'; exception when insufficient_privilege then null; end;
  begin perform public.undo_team_pay(biz, gen_random_uuid()); assert false, 'staff: no undoing'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'biz');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c179-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert public.set_person_pay(biz, (select v from t where k = 'bisi'), 'share', 50) = 'needs_plus', 'needs Plus';
  assert public.pay_person(biz, (select v from t where k = 'bisi'), jsonb_build_array(jsonb_build_object('id', (select v from t where k = 'c'), 'kobo', 1)), 100, true) ->> 'kind' = 'needs_plus', 'needs Plus';
  assert public.undo_team_pay(biz, (public.team_pay(biz) -> 'payouts' -> 0 ->> 'id')::uuid), 'undo always works';
end $$;
reset role;
rollback;
