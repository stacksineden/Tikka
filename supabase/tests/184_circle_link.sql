-- Your circle's link (20261231880000_circle_link.sql): one per business, owners with Tikka Plus only;
-- people join by themselves; a number already in looks the same and changes nothing; a business is
-- connected only on a new row; a swapped link stops working; closed without Plus or when full.
begin;
create temp table t (k text primary key, v uuid);
create temp table tok (k text primary key, v text);
grant all on t, tok to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c184-000000000001', 'lead184@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c184-000000000002', 'gele184@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c184-000000000002","role":"authenticated"}', true);
insert into t select 'gele', public.create_business('Ada Gele', 'ada184', 'AG', 'Beauty', 'Lagos', 'Lagos', 'Ikeja', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c184-000000000001","role":"authenticated"}', true);
insert into t select 'lead', public.create_business('Kemi Glam', 'kemi184', 'KG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
do $$ begin assert public.circle_link((select v from t where k = 'lead')) is null, 'Plus first'; end $$;
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'lead');
set local role authenticated;
insert into tok select 'a', public.circle_link((select v from t where k = 'lead'));
do $$
begin
  assert (select v from tok where k = 'a') ~ '^[a-f0-9]{16}$', 'a link';
  assert public.circle_link((select v from t where k = 'lead')) = (select v from tok where k = 'a'), 'the same one each time';
  begin perform public.circle_invite('x'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.join_circle('x', 'Ada', 'Gele', '+2348031840001'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.circle_links; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c184-000000000002","role":"authenticated"}', true);
do $$ begin
  begin perform public.circle_link((select v from t where k = 'lead')); assert false, 'owner only'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare a text := (select v from tok where k = 'a'); lead uuid := (select v from t where k = 'lead'); gele uuid := (select v from t where k = 'gele'); r jsonb; m public.circle_members%rowtype; n text;
begin
  r := public.circle_invite(a);
  assert r ->> 'slug' = 'kemi184' and (r ->> 'open')::boolean, r::text;
  assert public.circle_invite('0000000000000000') is null, 'no such link';
  assert public.join_circle(a, 'A', 'Gele', '+2348031840001') ->> 'kind' = 'bad_name', 'a name';
  assert public.join_circle(a, 'Ada', '', '+2348031840001') ->> 'kind' = 'bad_does', 'what they do';
  assert public.join_circle(a, 'Ada', 'Gele', '0803') ->> 'kind' = 'bad_phone', 'a number';
  assert public.join_circle(a, 'Kemi', 'Makeup', '+2348031840009', lead) ->> 'kind' = 'own', 'not their own';
  r := public.join_circle(a, '  Ada   Obi ', 'Gele', '+2348031840001');
  assert r ->> 'kind' = 'joined' and r ? 'id', r::text;
  select * into m from public.circle_members where id = (r ->> 'id')::uuid;
  assert m.business_id = lead and m.name = 'Ada Obi' and m.joined_at is not null and m.member_business is null, 'in the circle';
  assert public.circle_joined_alert(m.id) ->> 'name' = 'Ada Obi' and public.circle_joined_alert(m.id)::text not like '%840001%', 'the push, no number';
  -- Someone else typing Ada's number: nothing changes, and nobody gets connected to her.
  r := public.join_circle(a, 'Someone', 'Photos', '+2348031840001', gele);
  assert r = '{"kind":"joined"}'::jsonb, 'looks the same, says nothing: ' || r::text;
  select * into m from public.circle_members where id = m.id;
  assert m.name = 'Ada Obi' and m.member_business is null, 'unchanged';
  -- Signed in to their own business, joining new.
  r := public.join_circle(a, 'Ada Gele', 'Gele', '+2348031840002', gele);
  assert (select member_business from public.circle_members where id = (r ->> 'id')::uuid) = gele, 'connected';
  -- Full, then no Plus.
  insert into public.circle_members (business_id, name, does, phone) select lead, 'Person', 'Help', '+23480318410' || lpad(g::text, 2, '0') from generate_series(1, 48) g;
  assert not (public.circle_invite(a) ->> 'open')::boolean and public.join_circle(a, 'Late', 'Gele', '+2348031840003') ->> 'kind' = 'closed', 'full';
  delete from public.circle_members where phone like '+23480318410%';
  update public.businesses set plus_until = now() - interval '1 day' where id = lead;
  assert not (public.circle_invite(a) ->> 'open')::boolean and public.join_circle(a, 'Late', 'Gele', '+2348031840003') ->> 'kind' = 'closed', 'no Plus';
  update public.businesses set plus_until = now() + interval '20 days', suspended = true where id = lead;
  assert public.circle_invite(a) is null and public.join_circle(a, 'Late', 'Gele', '+2348031840003') ->> 'kind' = 'not_found', 'suspended';
  update public.businesses set suspended = false where id = lead;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c184-000000000001","role":"authenticated"}', true);
do $$
declare lead uuid := (select v from t where k = 'lead'); c jsonb;
begin
  c := public.my_circle(lead);
  assert jsonb_array_length(c) = 2 and c -> 0 ->> 'joined_at' is not null and (select count(*) from jsonb_array_elements(c) x where (x ->> 'on_tikka')::boolean) = 1, c::text;
  assert public.circle_link(lead, true) <> (select v from tok where k = 'a'), 'a new link';
end $$;
reset role;
do $$ begin assert public.circle_invite((select v from tok where k = 'a')) is null, 'the old one stopped'; end $$;
rollback;
