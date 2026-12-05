-- "ID checked by Tikka" (20261231170000): id_checked follows the ID check's status, and the owner
-- can't set it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c117-000000000001', 'owner117@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c117-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Checked Studio', 'checkedstudio117', 'CS', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
do $$
begin
  begin
    update public.businesses set id_checked = true where id = (select v from t where k = 'biz');
    assert false, 'owners cannot set id_checked';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$
declare biz uuid := (select v from t where k = 'biz');
begin
  assert not (select id_checked from public.businesses where id = biz), 'not checked yet';
  insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status)
  values (biz, 'nin', 'Ada Obi', biz || '/kyc/id.jpg', 'no', 'submitted');
  assert not (select id_checked from public.businesses where id = biz), 'sent is not checked';
  update public.business_kyc set status = 'approved' where business_id = biz;
  assert (select id_checked from public.businesses where id = biz), 'approved is checked';
  update public.business_kyc set status = 'again' where business_id = biz;
  assert not (select id_checked from public.businesses where id = biz), 'asked again is not checked';
end $$;

rollback;
