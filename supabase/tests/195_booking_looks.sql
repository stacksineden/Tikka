-- A picture of the look (20261231990000_booking_looks.sql): only one that was sent to us, once, on a
-- booking still to come; the owner sees it, staff only on bookings they can see, strangers never; gone
-- with its booking.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c195-000000000001', 'own195@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c195-000000000002', 'staff195@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c195-000000000003', 'oth195@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c195-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Kemi Glam', 'kemi195', 'KG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c195-000000000002', 'staff');
with x (k, days, st, tok) as (values ('soon', 3, 'booked', 'aaaaaaaaaaaaaaaaaaaaa195'), ('held', 4, 'held', 'bbbbbbbbbbbbbbbbbbbbb195'), ('past', -1, 'arrived', 'ccccccccccccccccccccc195')),
     i as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
           select (select v from t where k = 'biz'), 'Soft glam', 60, now() + days * interval '1 day', now() + days * interval '1 day' + interval '1 hour', 'Bisi', '+2348031950001', 'page', st,
                  'BK-ACDE' || case k when 'soon' then '33' when 'held' then '44' else '66' end, tok from x returning id, view_token)
insert into t select x.k, i.id from i join x on x.tok = i.view_token;
do $$
declare a text := 'looks/00000000000000000000000000195001.webp'; b text := 'looks/00000000000000000000000000195002.webp';
begin
  assert not public.attach_look('aaaaaaaaaaaaaaaaaaaaa195', a), 'never sent to us';
  perform public.stage_look(a);
  perform public.stage_look(b);
  assert not public.attach_look('ccccccccccccccccccccc195', a), 'too late';
  assert public.attach_look('aaaaaaaaaaaaaaaaaaaaa195', a), 'on the booking';
  assert not public.attach_look('bbbbbbbbbbbbbbbbbbbbb195', a), 'used once';
  assert not public.attach_look('aaaaaaaaaaaaaaaaaaaaa195', b), 'one each';
  assert public.attach_look('bbbbbbbbbbbbbbbbbbbbb195', b), 'while they pay';
end $$;
set local role authenticated;
do $$
begin
  assert cardinality(public.booking_looks_for((select v from t where k = 'biz'))) = 2, 'the owner sees them';
  assert public.booking_look((select v from t where k = 'soon')) like 'looks/%', 'and opens one';
  begin perform public.stage_look('x'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.attach_look('x', 'y'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.looks_to_delete(); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.booking_looks; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c195-000000000002","role":"authenticated"}', true);
do $$ begin
  assert public.booking_looks_for((select v from t where k = 'biz')) = '{}' and public.booking_look((select v from t where k = 'soon')) is null, 'not their booking';
end $$;
reset role;
insert into public.booking_people (business_id, name, user_id) values ((select v from t where k = 'biz'), 'Tola', '00000000-0000-4000-c195-000000000002');
update public.bookings set person_id = (select id from public.booking_people where user_id = '00000000-0000-4000-c195-000000000002') where id = (select v from t where k = 'soon');
set local role authenticated;
do $$ begin
  assert public.booking_looks_for((select v from t where k = 'biz')) = array[(select v from t where k = 'soon')], 'theirs';
  assert public.booking_look((select v from t where k = 'soon')) is not null, 'and opens it';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c195-000000000003","role":"authenticated"}', true);
do $$ begin
  assert public.booking_looks_for((select v from t where k = 'biz')) = '{}' and public.booking_look((select v from t where k = 'soon')) is null, 'strangers never';
end $$;
reset role;
do $$ begin
  delete from public.bookings where id = (select v from t where k = 'soon');
  assert not exists (select 1 from public.looks_to_delete() k where k like 'looks/%195001.webp'), 'a day later';
  update public.look_trash set at = now() - interval '2 days' where key like 'looks/%195001.webp';
  assert exists (select 1 from public.looks_to_delete() k where k like 'looks/%195001.webp'), 'then deleted';
  perform public.looks_deleted(array['looks/00000000000000000000000000195001.webp']);
  assert not exists (select 1 from public.look_trash where key like 'looks/%195001.webp'), 'gone';
end $$;
rollback;
