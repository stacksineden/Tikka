-- Customers the business adds, and past visits (20261231240000): a new number is added with its
-- name; a number that's already a customer answers 'exists' and nothing changes; an added customer's
-- name can change but not be cleared; past visits are one per day, never in the future, editable and
-- removable only by the owner of that business; staff and other owners can't; a past customer isn't
-- a "new friend"; forgetting the person deletes it all.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c123-000000000001', 'owner123@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c123-000000000002', 'staff123@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c123-000000000003', 'admin123@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c123-000000000004', 'other123@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c123-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Added', 'added123', 'AD', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c123-000000000004","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other', 'other123', 'OT', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c123-000000000002', 'staff');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c123-000000000003';
-- A walk-in sale for +2348031230002: already a customer.
insert into public.sales (business_id, name, phone, item, total_kobo) values ((select v from t where k = 'biz'), 'Bisi', '+2348031230002', 'Wash', 300000);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c123-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  n jsonb;
  r jsonb;
  v1 uuid;
  today date := (now() at time zone 'Africa/Lagos')::date;
begin
  -- Added, with the name tidied and the date.
  assert public.add_client(biz, '+2348031230001', '  Ada   Obi ') ->> 'kind' = 'added', 'added';
  n := public.get_client_notes(biz);
  assert n -> '+2348031230001' ->> 'name' = 'Ada Obi' and n -> '+2348031230001' ? 'added_at', 'saved: ' || n::text;
  -- Already a customer: by an earlier add, or a sale. Nothing changes.
  assert public.add_client(biz, '+2348031230001', 'Someone') ->> 'kind' = 'exists', 'exists after add';
  assert public.get_client_notes(biz) -> '+2348031230001' ->> 'name' = 'Ada Obi', 'name kept';
  assert public.add_client(biz, '+2348031230002', 'Bisi') ->> 'kind' = 'exists', 'exists from a sale';
  -- Bad ones.
  assert public.add_client(biz, '0803', 'Ada') ->> 'kind' = 'bad', 'number';
  assert public.add_client(biz, '+2348031230009', 'A') ->> 'kind' = 'bad', 'name';

  -- An added customer's name changes, but clearing it keeps them.
  assert public.save_client_name(biz, '+2348031230001', 'Adaeze'), 'renamed';
  assert public.save_client_name(biz, '+2348031230001', ''), 'clear asked';
  n := public.get_client_notes(biz);
  assert n -> '+2348031230001' ->> 'name' = 'Adaeze', 'not cleared: ' || n::text;

  -- Past visits.
  r := public.add_past_visit(biz, '+2348031230001', today - 40, '  Knotless   braids ', 1500000);
  assert r ->> 'kind' = 'saved', 'past visit: ' || r::text;
  v1 := (r ->> 'id')::uuid;
  assert public.add_past_visit(biz, '+2348031230001', today - 40, 'Wash', null) ->> 'kind' = 'same_day', 'one a day';
  assert public.add_past_visit(biz, '+2348031230001', today + 1, 'Wash', null) ->> 'kind' = 'bad_day', 'not ahead';
  assert public.add_past_visit(biz, '+2348031230001', today - 4000, 'Wash', null) ->> 'kind' = 'bad_day', 'not 10+ years';
  assert public.add_past_visit(biz, '+2348031230001', today - 10, 'W', null) ->> 'kind' = 'bad', 'title';
  assert public.add_past_visit(biz, '+2348031230001', today - 10, 'Wash', -1) ->> 'kind' = 'bad', 'amount';
  assert public.add_past_visit(biz, '+2348031230001', today - 10, 'Wash', null) ->> 'kind' = 'saved', 'no amount is fine';
  r := public.get_past_visits(biz);
  assert jsonb_array_length(r) = 2, 'two: ' || r::text;
  assert r -> 1 ->> 'title' = 'Knotless braids' and (r -> 1 ->> 'paid_kobo')::int = 1500000, 'tidied, oldest last: ' || r::text;

  -- Edit and remove.
  assert public.edit_past_visit(biz, v1, today - 41, 'Knotless', 1200000) ->> 'kind' = 'saved', 'edited';
  assert public.edit_past_visit(biz, v1, today - 10, 'Knotless', null) ->> 'kind' = 'same_day', 'edit onto a taken day';
  assert public.edit_past_visit(biz, gen_random_uuid(), today - 5, 'Knotless', null) ->> 'kind' = 'not_found', 'unknown';
  assert exists (select 1 from jsonb_array_elements(public.get_past_visits(biz)) e where (e ->> 'id')::uuid = v1 and (e ->> 'day')::date = today - 41), 'moved';

  -- Past visits make a customer too.
  assert public.add_past_visit(biz, '+2348031230003', today - 3, 'Pedicure', null) ->> 'kind' = 'saved', 'number with no other record';
  assert public.add_client(biz, '+2348031230003', 'Chi') ->> 'kind' = 'exists', 'known by a past visit';
end $$;

reset role;
insert into t select 'v1', id from public.past_visits where phone = '+2348031230001' limit 1;
insert into t select 'v3', id from public.past_visits where phone = '+2348031230003';
set local role authenticated;

-- Another owner can't read or touch them.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c123-000000000004","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  other uuid := (select v from t where k = 'other');
  v1 uuid := (select v from t where k = 'v1');
begin
  begin
    perform public.get_past_visits(biz);
    assert false, 'other owner must not read';
  exception when insufficient_privilege then null;
  end;
  -- Through their own business, the id isn't theirs: nothing happens.
  assert not public.remove_past_visit(other, v1), 'not theirs';
  assert public.edit_past_visit(other, v1, (now() at time zone 'Africa/Lagos')::date - 2, 'Hacked', null) ->> 'kind' = 'not_found', 'not theirs to edit';
end $$;

-- Staff can't add customers or visits (rule 4).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c123-000000000002","role":"authenticated"}', true);
do $$
begin
  perform public.add_client((select v from t where k = 'biz'), '+2348031230005', 'Eko');
  assert false, 'staff must not add customers';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.add_past_visit((select v from t where k = 'biz'), '+2348031230001', (now() at time zone 'Africa/Lagos')::date - 2, 'Wash', null);
  assert false, 'staff must not add visits';
exception when insufficient_privilege then null;
end $$;

-- Nobody reads the table directly.
do $$
begin
  perform 1 from public.past_visits;
  assert false, 'no direct read';
exception when insufficient_privilege then null;
end $$;

-- Remove works for the owner.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c123-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  v uuid := (select v from t where k = 'v3');
begin
  assert public.remove_past_visit(biz, v), 'removed';
  assert not public.remove_past_visit(biz, v), 'gone';
end $$;

-- Forgetting the person deletes the added customer and their past visits.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c123-000000000003","role":"authenticated"}', true);
do $$
declare
  c jsonb;
begin
  c := public.admin_forget_person('+2348031230001');
  assert (c ->> 'past_visits')::int = 2 and (c ->> 'client_notes')::int = 1, 'counts: ' || c::text;
end $$;
reset role;
do $$
begin
  assert not exists (select 1 from public.client_notes where phone = '+2348031230001'), 'notes gone';
  assert not exists (select 1 from public.past_visits where phone = '+2348031230001'), 'visits gone';
end $$;

rollback;
