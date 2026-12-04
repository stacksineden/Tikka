-- One name per customer (20261230100000): the owner saves the name for a number; notes and the name
-- live side by side (clearing one keeps the other); empty goes back; staff can't; forgetting the
-- person deletes it.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c111-000000000001', 'owner111@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c111-000000000002', 'staff111@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c111-000000000003', 'admin111@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c111-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Names', 'names111', 'NM', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c111-000000000002', 'staff');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c111-000000000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c111-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  n jsonb;
begin
  assert public.save_client_name(biz, '+2348031110001', '  Mofinyinfoluwa   Adeyemi '), 'saved';
  n := public.get_client_notes(biz);
  assert n -> '+2348031110001' ->> 'name' = 'Mofinyinfoluwa Adeyemi', 'tidied: ' || n::text;
  -- Notes next to the name; clearing the notes keeps the name.
  assert public.save_client_note(biz, '+2348031110001', 'Likes it short', null), 'note';
  n := public.get_client_notes(biz);
  assert n -> '+2348031110001' ->> 'name' = 'Mofinyinfoluwa Adeyemi' and n -> '+2348031110001' ->> 'notes' = 'Likes it short', 'both: ' || n::text;
  assert public.save_client_note(biz, '+2348031110001', '', ''), 'notes cleared';
  n := public.get_client_notes(biz);
  assert n -> '+2348031110001' ->> 'name' = 'Mofinyinfoluwa Adeyemi' and not (n -> '+2348031110001' ? 'notes'), 'name kept: ' || n::text;
  -- Renaming changes it; empty removes the row when nothing else is left.
  assert public.save_client_name(biz, '+2348031110001', 'Mofyn'), 'renamed';
  assert public.get_client_notes(biz) -> '+2348031110001' ->> 'name' = 'Mofyn', 'renamed';
  assert public.save_client_name(biz, '+2348031110001', ''), 'cleared';
  assert not (public.get_client_notes(biz) ? '+2348031110001'), 'row gone';
  -- Clearing the name keeps notes.
  assert public.save_client_note(biz, '+2348031110002', 'VIP', null), 'note';
  assert public.save_client_name(biz, '+2348031110002', 'Bisi'), 'name';
  assert public.save_client_name(biz, '+2348031110002', null), 'name cleared';
  n := public.get_client_notes(biz);
  assert n -> '+2348031110002' ->> 'notes' = 'VIP' and not (n -> '+2348031110002' ? 'name'), 'notes kept: ' || n::text;
  begin
    perform public.save_client_name(biz, '+2348031110003', 'A');
    assert false, 'too short';
  exception when check_violation then null;
  end;
  begin
    perform public.save_client_name(biz, '0803', 'Ada');
    assert false, 'a real number';
  exception when check_violation then null;
  end;
  assert public.save_client_name(biz, '+2348031110004', 'Kemi'), 'for forgetting';
end $$;

-- Staff can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c111-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.save_client_name((select v from t where k = 'biz'), '+2348031110001', 'x y');
  assert false, 'staff must not save names';
exception when insufficient_privilege then null;
end $$;

-- Forgetting the person deletes the saved name.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c111-000000000003","role":"authenticated"}', true);
do $$
begin
  perform public.admin_forget_person('+2348031110004');
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from public.client_notes where phone = '+2348031110004'), 'forgotten';
end $$;

rollback;
