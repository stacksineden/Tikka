-- CAC papers added later (20261231390000_cac_later.sql): owner only, only while the ID check says
-- "not registered", the number checked like lib/kyc.ts, the certificate the owner's own upload, and
-- the ID check's status never changes (approved stays approved, waiting keeps waiting).
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c137-000000000001', 'owner137@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c137-000000000002', 'staff137@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c137-000000000003', 'admin137@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c137-000000000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c137-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Papers Glam', 'papers137', 'PG', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c137-000000000002', 'staff');
insert into storage.objects (bucket_id, name) values
  ('kyc', '00000000-0000-4000-c137-000000000001/kyc/cac.webp'),
  ('kyc', '00000000-0000-4000-c137-000000000002/kyc/cac.webp');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  mine text := '00000000-0000-4000-c137-000000000001/kyc/cac.webp';
begin
  -- No ID sent yet: nothing to add to.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c137-000000000001","role":"authenticated"}', true);
  set local role authenticated;
  assert public.add_cac_papers(biz, 'bn', '1234567', mine) ->> 'kind' = 'no_id', 'no ID yet';
  reset role;

  insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status)
  values (biz, 'nin', 'Ronke Ade', '00000000-0000-4000-c137-000000000001/kyc/id.webp', 'no', 'approved');

  -- Staff can't.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c137-000000000002","role":"authenticated"}', true);
  set local role authenticated;
  begin
    perform public.add_cac_papers(biz, 'bn', '1234567', '00000000-0000-4000-c137-000000000002/kyc/cac.webp');
    assert false, 'staff can''t add papers';
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c137-000000000001","role":"authenticated"}', true);
  set local role authenticated;
  assert public.add_cac_papers(biz, 'no', '1234567', mine) ->> 'kind' = 'bad', 'bn or rc only';
  assert public.add_cac_papers(biz, 'bn', '12', mine) ->> 'kind' = 'bad_number', 'too short';
  assert public.add_cac_papers(biz, 'bn', 'RC 1234567', mine) ->> 'kind' = 'bad_number', 'RC typed for a BN';
  assert public.add_cac_papers(biz, 'bn', '1234567', '00000000-0000-4000-c137-000000000002/kyc/cac.webp') ->> 'kind' = 'missing_file', 'someone else''s file';
  assert public.add_cac_papers(biz, 'bn', '1234567', '00000000-0000-4000-c137-000000000001/kyc/nope.webp') ->> 'kind' = 'missing_file', 'not uploaded';
  assert public.add_cac_papers(biz, 'bn', 'bn  1234567', mine) ->> 'number' = 'BN 1234567', 'saved and tidied';
  assert public.add_cac_papers(biz, 'rc', '7654321', mine) ->> 'kind' = 'already_added', 'once; changes go through Tikka';
  reset role;

  assert (select registered = 'bn' and cac_number = 'BN 1234567' and cac_photo_path = mine and status = 'approved' and cac_added_at is not null
          from public.business_kyc where business_id = biz), 'saved, still approved';

  -- Tikka admin sees papers added after approval until "Looked at"; owners can't see the list.
  set local role authenticated;
  assert public.admin_cac_added() is null, 'not for owners';
  begin
    perform public.admin_cac_seen(biz);
    assert false, 'owners can''t mark it';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c137-000000000003","role":"authenticated"}', true);
  set local role authenticated;
  assert jsonb_path_exists(public.admin_cac_added(), '$[*] ? (@.cac_number == "BN 1234567")'), 'admin sees it';
  assert public.admin_cac_seen(biz) = 'seen', 'looked at';
  assert not jsonb_path_exists(public.admin_cac_added(), '$[*] ? (@.slug == "papers137")'), 'gone once looked at';
  reset role;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c137-000000000001","role":"authenticated"}', true);

  -- Waiting for review keeps waiting; asked again must send the ID again first.
  update public.business_kyc set registered = 'no', cac_number = null, cac_photo_path = null, status = 'submitted' where business_id = biz;
  set local role authenticated;
  assert public.add_cac_papers(biz, 'rc', 'RC 7654321', mine) ->> 'number' = 'RC 7654321', 'while waiting';
  reset role;
  assert (select status from public.business_kyc where business_id = biz) = 'submitted', 'still waiting';
  update public.business_kyc set registered = 'no', cac_number = null, cac_photo_path = null, status = 'again' where business_id = biz;
  set local role authenticated;
  assert public.add_cac_papers(biz, 'rc', '7654321', mine) ->> 'kind' = 'no_id', 'asked again: send the ID first';
  reset role;
end $$;

-- Anonymous visitors can't call it at all.
set local role anon;
do $$
begin
  perform public.add_cac_papers((select v from t where k = 'biz'), 'bn', '1234567', 'x');
  assert false, 'anon can''t call it';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
