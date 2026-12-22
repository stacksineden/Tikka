-- Spark's saved answers (20261231690000_spark_replies.sql): owners only, Tikka Plus to write, up to 20.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c165-000000000001', 'owner165@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c165-000000000002', 'stranger165@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c165-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Saved Glam', 'savedglam165', 'SG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
insert into res select 'free', public.save_spark_reply((select v from t where k = 'biz'), null, 'Home service', 'Yes, I come to you.');
reset role;
update public.businesses set plus_until = now() + interval '30 days' where id = (select v from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c165-000000000001","role":"authenticated"}', true);
insert into res select 'one', public.save_spark_reply((select v from t where k = 'biz'), null, '  Home service ', 'Yes, I come to you in Lekki and VI.');
insert into res select 'bad', public.save_spark_reply((select v from t where k = 'biz'), null, 'x', 'Too short a title');
insert into t select 'r1', ((select v from res where k = 'one') ->> 'id')::uuid;
insert into res select 'edit', public.save_spark_reply((select v from t where k = 'biz'), (select v from t where k = 'r1'), 'Home service', 'Yes, anywhere in Lagos.');
insert into res select 'list', public.my_spark_replies((select v from t where k = 'biz'));
do $$
begin
  assert (select v from res where k = 'free') ->> 'kind' = 'needs_plus', 'writing needs Tikka Plus';
  assert (select v from res where k = 'one') ->> 'kind' = 'saved', 'saved: ' || (select v from res where k = 'one')::text;
  assert (select v from res where k = 'bad') ->> 'kind' = 'bad', 'a title of 2 to 40 characters';
  assert (select v from res where k = 'edit') ->> 'kind' = 'saved', 'changed';
  assert jsonb_array_length((select v from res where k = 'list')) = 1, 'one answer';
  assert (select v from res where k = 'list') -> 0 ->> 'title' = 'Home service', 'tidied';
  assert (select v from res where k = 'list') -> 0 ->> 'body' = 'Yes, anywhere in Lagos.', 'the new words';
end $$;

-- 20 at most.
do $$
begin
  for i in 2..20 loop
    perform public.save_spark_reply((select v from t where k = 'biz'), null, 'Answer ' || i, 'Words ' || i);
  end loop;
  assert public.save_spark_reply((select v from t where k = 'biz'), null, 'One more', 'Too many') ->> 'kind' = 'too_many', '20 at most';
end $$;

-- Someone else's business: refused, and they can't read or remove it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c165-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.my_spark_replies((select v from t where k = 'biz'));
    assert false, 'a stranger read the answers';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.remove_spark_reply((select v from t where k = 'biz'), (select v from t where k = 'r1'));
    assert false, 'a stranger removed an answer';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Plus ended: reading and removing still work.
reset role;
update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'biz');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c165-000000000001","role":"authenticated"}', true);
do $$
begin
  assert public.remove_spark_reply((select v from t where k = 'biz'), (select v from t where k = 'r1')), 'removed without Plus';
  assert jsonb_array_length(public.my_spark_replies((select v from t where k = 'biz'))) = 19, 'the rest stay';
  assert public.save_spark_reply((select v from t where k = 'biz'), null, 'New', 'Needs Plus') ->> 'kind' = 'needs_plus', 'adding needs Plus again';
end $$;

-- Nobody reads the table directly.
do $$
begin
  begin
    perform 1 from public.spark_replies limit 1;
    assert false, 'the table was readable';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
rollback;
