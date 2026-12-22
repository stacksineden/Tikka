-- "When are customers due back?" (20261231720000_rebook_by_name.sql): kept by the service's name, so
-- a page save (save_services() deletes and re-adds every service) doesn't wipe it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c168-000000000001', 'owner168@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c168-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Due Back', 'dueback168', 'DB', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Knotless braids","price_kobo":2500000,"price_kind":"fixed","minutes":240}]');
reset role;
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c168-000000000001","role":"authenticated"}', true);
do $$ begin
  assert public.set_rebook_days((select v from t where k = 'biz'), (select v from t where k = 'svc'), 42), 'saved';
end $$;
-- The owner saves their page: the service gets a new id.
select public.save_services((select v from t where k = 'biz'), '[{"name":"Knotless braids","price_kobo":2800000,"price_kind":"fixed","minutes":240}]');
do $$ begin
  assert (public.follow_up_data((select v from t where k = 'biz')) -> 'rebook' ->> 'knotless braids')::int = 42, 'still 6 weeks after the page save';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.business_services where id = (select v from t where k = 'svc')), 'the old id is gone';
end $$;

-- The new id works the same.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c168-000000000001","role":"authenticated"}', true);
do $$
declare
  s uuid := (select id from public.business_services where business_id = (select v from t where k = 'biz'));
begin
  assert public.set_rebook_days((select v from t where k = 'biz'), s, 0), 'never';
  assert (public.follow_up_data((select v from t where k = 'biz')) -> 'rebook' ->> 'knotless braids')::int = 0, 'one row per name';
  assert not public.set_rebook_days((select v from t where k = 'biz'), (select v from t where k = 'svc'), 14), 'an old id is refused';
end $$;

reset role;
rollback;
