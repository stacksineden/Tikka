-- Things to do (20261231560000): owners mark jobs done or skipped and undo them; marking again moves
-- the date on; unknown kinds are refused; staff, other owners and visitors can't read or write.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c153-000000000001', 'owner153@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c153-000000000002', 'other153@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c153-000000000003', 'staff153@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c153-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Jobs Studio', 'jobsstudio153', 'JS', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c153-000000000002","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other Jobs', 'otherjobs153', 'OJ', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c153-000000000003', 'staff');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c153-000000000001","role":"authenticated"}', true);
do $$
declare m jsonb; first_at timestamptz;
begin
  assert public.mark_job((select v from t where k = 'biz'), 'owed', 'sale-1'), 'owed marked';
  assert public.mark_job((select v from t where k = 'biz'), 'tomorrow', 'booking-1', true), 'tomorrow skipped';
  assert not public.mark_job((select v from t where k = 'biz'), 'gossip', 'x'), 'unknown kind';
  assert not public.mark_job((select v from t where k = 'biz'), 'quiet', ''), 'empty ref';
  m := public.job_marks((select v from t where k = 'biz'));
  assert jsonb_array_length(m) = 2, 'two marks: ' || m::text;
  assert m @> '[{"kind":"tomorrow","ref":"booking-1","skipped":true}]', 'skipped kept: ' || m::text;
  -- Marking again records it as sent (the date moves on; within one test transaction now() stays put).
  first_at := (select (e ->> 'at')::timestamptz from jsonb_array_elements(m) e where e ->> 'ref' = 'booking-1');
  assert public.mark_job((select v from t where k = 'biz'), 'tomorrow', 'booking-1'), 'sent after all';
  m := public.job_marks((select v from t where k = 'biz'));
  assert (select (e ->> 'at')::timestamptz >= first_at and not (e ->> 'skipped')::boolean from jsonb_array_elements(m) e where e ->> 'ref' = 'booking-1'), 'sent, not skipped: ' || m::text;
  assert public.unmark_job((select v from t where k = 'biz'), 'owed', 'sale-1'), 'undone';
  assert jsonb_array_length(public.job_marks((select v from t where k = 'biz'))) = 1, 'one left';
end $$;

-- Another owner, staff and visitors can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c153-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.job_marks((select v from t where k = 'biz'));
    assert false, 'not another owner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.mark_job((select v from t where k = 'biz'), 'owed', 'sale-2');
    assert false, 'not another owner';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c153-000000000003","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.job_marks((select v from t where k = 'biz'));
    assert false, 'staff never see jobs';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.job_marks((select v from t where k = 'biz'));
    assert false, 'visitors can''t';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
