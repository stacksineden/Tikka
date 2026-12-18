-- Owners change what they spent (amount and what for); never another business's; staff can't.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c150-000000000001', 'owner150@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c150-000000000002', 'other150@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c150-000000000003', 'staff150@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c150-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Fix It', 'fixit150', 'FI', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.add_expense((select v from t where k = 'biz'), 'Products', 24000000, null);
select public.add_expense((select v from t where k = 'biz'), 'Rent', 5000000, 'month');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c150-000000000002","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other Shop', 'othershop150', 'OS', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;
insert into t select 'exp', id from public.expenses where business_id = (select v from t where k = 'biz');
insert into t select 'reg', id from public.regular_costs where business_id = (select v from t where k = 'biz');
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c150-000000000003', 'staff');

set local role authenticated;
-- Another owner can't, even naming their own business.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c150-000000000002","role":"authenticated"}', true);
do $$
begin
  assert not public.edit_expense((select v from t where k = 'other'), (select v from t where k = 'exp'), 'Transport', 2400000), 'not another business''s expense';
  begin
    perform public.edit_expense((select v from t where k = 'biz'), (select v from t where k = 'exp'), 'Transport', 2400000);
    assert false, 'not as the other owner';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Staff can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c150-000000000003","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.edit_regular_cost((select v from t where k = 'biz'), (select v from t where k = 'reg'), 'Rent', 1);
    assert false, 'staff must not change money';
  exception when insufficient_privilege then null;
  end;
end $$;
-- The owner can; the day stays; bad input changes nothing.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c150-000000000001","role":"authenticated"}', true);
do $$
declare l jsonb; e jsonb;
begin
  begin
    perform public.edit_expense((select v from t where k = 'biz'), (select v from t where k = 'exp'), 'Shoes', 100);
    assert false, 'only the known kinds';
  exception when check_violation then null;
  end;
  assert not public.edit_expense((select v from t where k = 'biz'), (select v from t where k = 'exp'), 'Transport', 0), 'never ₦0';
  assert public.edit_expense((select v from t where k = 'biz'), (select v from t where k = 'exp'), 'Transport', 2400000), 'changed';
  assert public.edit_regular_cost((select v from t where k = 'biz'), (select v from t where k = 'reg'), 'Helper', 3000000), 'regular changed';
  l := public.get_ledger((select v from t where k = 'biz'));
  e := l -> 'expenses' -> 0;
  assert e ->> 'kind' = 'Transport' and (e ->> 'kobo')::int = 2400000, 'the ledger follows: ' || e::text;
  assert (l -> 'regular' -> 0 ->> 'kind') = 'Helper' and (l -> 'regular' -> 0 ->> 'kobo')::int = 3000000, 'regular follows: ' || l::text;
  -- A stopped regular cost can't be changed.
  perform public.stop_regular_cost((select v from t where k = 'biz'), (select v from t where k = 'reg'));
  assert not public.edit_regular_cost((select v from t where k = 'biz'), (select v from t where k = 'reg'), 'Rent', 100), 'not once stopped';
end $$;
reset role;

rollback;
