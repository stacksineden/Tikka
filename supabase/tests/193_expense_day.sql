-- Something spent on an earlier day counts on that day; never ahead, never over a year back; owners only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c193-000000000001', 'owner193@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c193-000000000002', 'other193@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c193-000000000003', 'staff193@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c193-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Fuel It', 'fuelit193', 'FI', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c193-000000000003', 'staff');
set local role authenticated;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  today date := (now() at time zone 'Africa/Lagos')::date;
  l jsonb;
  x uuid;
  was timestamptz;
begin
  assert public.add_expense(biz, 'Light / fuel', 1500000, null, today - 2), 'two days ago';
  l := public.get_ledger(biz) -> 'expenses';
  assert jsonb_array_length(l) = 1 and ((l -> 0 ->> 'at')::timestamptz at time zone 'Africa/Lagos') = (today - 2) + time '12:00', 'noon that day: ' || l::text;
  x := (l -> 0 ->> 'id')::uuid;

  assert not public.add_expense(biz, 'Transport', 100, null, today + 1), 'never ahead';
  assert not public.add_expense(biz, 'Transport', 100, null, today - 366), 'never over a year back';
  assert public.add_expense(biz, 'Transport', 100, null, today - 365), 'a year back';
  assert not public.add_expense(biz, 'Transport', 0, null, today - 1), 'never ₦0';
  assert public.add_expense(biz, 'Data', 200, null, today), 'today';
  assert public.add_expense(biz, 'Other', 300, null, null), 'no day is today';
  assert (select count(*) from jsonb_array_elements(public.get_ledger(biz) -> 'expenses') e where (e ->> 'at')::timestamptz = now()) = 2, 'today keeps the time';
  assert public.add_expense(biz, 'Rent', 5000000, 'month', today - 3), 'a regular cost';
  assert (public.get_ledger(biz) -> 'regular' -> 0 ->> 'from')::timestamptz = now(), 'counts from today as before';

  -- Changing the amount keeps the time; a new day moves it; a bad day changes nothing.
  was := (l -> 0 ->> 'at')::timestamptz;
  assert public.edit_expense(biz, x, 'Light / fuel', 1600000, today - 2), 'same day';
  select (e ->> 'at')::timestamptz into was from jsonb_array_elements(public.get_ledger(biz) -> 'expenses') e where e ->> 'id' = x::text and (e ->> 'kobo')::int = 1600000;
  assert was = (l -> 0 ->> 'at')::timestamptz, 'time kept';
  assert not public.edit_expense(biz, x, 'Transport', 1, today + 1), 'not ahead';
  assert exists (select 1 from jsonb_array_elements(public.get_ledger(biz) -> 'expenses') e where e ->> 'id' = x::text and (e ->> 'kobo')::int = 1600000), 'nothing changed';
  assert public.edit_expense(biz, x, 'Light / fuel', 1600000, today - 5), 'moved';
  assert exists (select 1 from jsonb_array_elements(public.get_ledger(biz) -> 'expenses') e
    where e ->> 'id' = x::text and ((e ->> 'at')::timestamptz at time zone 'Africa/Lagos')::date = today - 5), 'on its new day';
  assert public.edit_expense(biz, x, 'Light / fuel', 1700000, null), 'no day keeps it';
  assert exists (select 1 from jsonb_array_elements(public.get_ledger(biz) -> 'expenses') e
    where e ->> 'id' = x::text and ((e ->> 'at')::timestamptz at time zone 'Africa/Lagos')::date = today - 5), 'day kept';
  insert into t values ('exp', x);
end $$;

-- Another owner and staff can't.
do $$
declare who text;
begin
  foreach who in array array['2', '3'] loop
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c193-00000000000' || who || '","role":"authenticated"}', true);
    begin
      perform public.add_expense((select v from t where k = 'biz'), 'Data', 100, null, null::date);
      assert false, 'add refused for ' || who;
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.edit_expense((select v from t where k = 'biz'), (select v from t where k = 'exp'), 'Data', 100, null::date);
      assert false, 'edit refused for ' || who;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
reset role;

rollback;
