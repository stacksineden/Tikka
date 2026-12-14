-- 141: setup's finish marker (20261231440000_setup_done.sql). A new business isn't set up until
-- finish_setup(); only its owner can read or set it; the first moment is kept.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c141-000000000001', 'owner141@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c141-000000000002', 'other141@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c141-000000000001","role":"authenticated"}', true);
insert into t select 'b', public.create_business('Glow', 'glow141', 'GW', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');

do $$ begin assert not public.setup_done((select v from t where k = 'b')), 'a new business is still in setup'; end $$;
select public.finish_setup((select v from t where k = 'b'));
do $$ begin assert public.setup_done((select v from t where k = 'b')), 'finished'; end $$;
reset role;

do $$
declare first timestamptz;
begin
  select setup_done_at into first from public.businesses where id = (select v from t where k = 'b');
  update public.businesses set setup_done_at = first - interval '1 day' where id = (select v from t where k = 'b');
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c141-000000000001","role":"authenticated"}', true);
select public.finish_setup((select v from t where k = 'b'));
reset role;
do $$ begin
  assert (select setup_done_at < now() - interval '23 hours' from public.businesses where id = (select v from t where k = 'b')), 'the first moment is kept';
end $$;

-- Someone else can't read or set it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c141-000000000002","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.setup_done((select v from t where k = 'b'));
    raise exception 'another account read it';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.finish_setup((select v from t where k = 'b'));
    raise exception 'another account set it';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Owners can't write the column directly.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c141-000000000001","role":"authenticated"}', true);
do $$ begin
  begin
    update public.businesses set setup_done_at = null where id = (select v from t where k = 'b');
    raise exception 'owner wrote setup_done_at directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
