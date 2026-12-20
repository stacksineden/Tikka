-- 142: page_status() (20261231450000_page_status.sql): a suspended business's link answers
-- 'unavailable' to anyone, a live one or an unknown link answers null, and nothing else comes back.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c142-000000000001', 'owner142@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c142-000000000001","role":"authenticated"}', true);
insert into t select 'b', public.create_business('Paused', 'paused142', 'PZ', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

set local role anon;
do $$ begin
  assert public.page_status('paused142') is null, 'a live business is not unavailable';
  assert public.page_status('nobody142') is null, 'an unknown link is just not found';
end $$;
reset role;

update public.businesses set suspended = true where id = (select v from t where k = 'b');
-- A visitor: nobody signed in (the owner's claims above would let them see their own business).
select set_config('request.jwt.claims', '{"role":"anon"}', true);

set local role anon;
do $$ begin
  assert public.page_status('paused142') = 'unavailable', 'a suspended business says unavailable';
  assert public.page_status('PAUSED142') = 'unavailable', 'any letter case';
  -- Visitors still can't read the business itself.
  assert not exists (select 1 from public.businesses where slug = 'paused142'), 'still hidden from visitors';
end $$;
reset role;

rollback;
