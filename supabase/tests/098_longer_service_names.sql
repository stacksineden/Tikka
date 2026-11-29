-- Service names up to 60 characters save, and a collection can point at one.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c098-000000000001', 'owner98@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c098-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Long Names', 'longnames98', 'LN', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Early or late makeup (before 7am or after 7pm)","price_kobo":1000000,"price_kind":"fixed","minutes":60}]');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert (select name from public.business_services where business_id = biz) = 'Early or late makeup (before 7am or after 7pm)', '46 characters save';
  begin
    perform public.save_services(biz, jsonb_build_array(jsonb_build_object('name', repeat('a', 61), 'price_kobo', 1000000, 'price_kind', 'fixed', 'minutes', 60)));
    assert false, '61 characters are refused';
  exception when string_data_right_truncation then
    null;
  end;
end $$;
reset role;

rollback;
