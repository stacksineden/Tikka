-- A stopped regular cost leaves the running ones and stays in the ledger, with when it stopped.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;
insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-c177-000000000001', 'owner177@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c177-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Stop Rent', 'stoprent177', 'SR', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.add_expense((select v from t where k = 'biz'), 'Rent', 5000000, 'month');
select public.add_expense((select v from t where k = 'biz'), 'Helper', 500000, 'week');
reset role;
insert into t select 'rent', id from public.regular_costs where business_id = (select v from t where k = 'biz') and kind = 'Rent';
update public.regular_costs set starts_at = now() - interval '90 days' where id = (select v from t where k = 'rent');

set local role authenticated;
do $$
declare l jsonb;
begin
  l := public.get_ledger((select v from t where k = 'biz'));
  assert jsonb_array_length(l -> 'regular') = 2 and jsonb_array_length(l -> 'stopped') = 0, 'both running';
  assert public.stop_regular_cost((select v from t where k = 'biz'), (select v from t where k = 'rent')), 'stopped';
  l := public.get_ledger((select v from t where k = 'biz'));
  assert jsonb_array_length(l -> 'regular') = 1 and l -> 'regular' -> 0 ->> 'kind' = 'Helper', 'only the helper runs on';
  assert jsonb_array_length(l -> 'stopped') = 1 and l -> 'stopped' -> 0 ->> 'kind' = 'Rent' and (l -> 'stopped' -> 0 ->> 'until')::timestamptz <= now(), 'the rent is kept with when it stopped: ' || l::text;
end $$;
reset role;
-- Too long ago to matter to any screen: left out.
update public.regular_costs set ended_at = now() - interval '401 days' where id = (select v from t where k = 'rent');
set local role authenticated;
do $$
begin
  assert jsonb_array_length(public.get_ledger((select v from t where k = 'biz')) -> 'stopped') = 0, 'old ones are left out';
end $$;
reset role;

rollback;
