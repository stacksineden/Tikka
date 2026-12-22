-- The status calendar (20261231730000_status_job.sql): "Today's status" is a job mark of its own;
-- only the owner marks it, once per day, and it reads back with the others.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c169-000000000001', 'owner169@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c169-000000000002', 'staff169@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c169-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Status Studio', 'statusstudio169', 'SS', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c169-000000000002', 'staff');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c169-000000000001","role":"authenticated"}', true);
do $$ begin
  assert public.mark_job((select v from t where k = 'biz'), 'status', '2026-12-23'), 'status marked';
  assert public.mark_job((select v from t where k = 'biz'), 'status', '2026-12-23'), 'marking again is fine';
  assert public.mark_job((select v from t where k = 'biz'), 'owed', 'sale-1'), 'the old kinds still work';
  assert (select count(*) from jsonb_array_elements(public.job_marks((select v from t where k = 'biz'))) e where e ->> 'kind' = 'status') = 1, 'one a day';
  assert public.unmark_job((select v from t where k = 'biz'), 'status', '2026-12-23'), 'undo';
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c169-000000000002","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.mark_job((select v from t where k = 'biz'), 'status', '2026-12-24');
    assert false, 'staff marked it';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
rollback;
