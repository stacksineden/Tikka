-- A client's picture and photos (20261231997000_client_photos.sql): one picture per WhatsApp number, only
-- the owner's own photos, and a deleted photo or booking takes it along.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c202-000000000001', 'a202@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c202-000000000002', 'b202@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c202-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Glow 202', 'glow202', 'GS', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
with k as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
  select (select v from t where k = 'biz'), x.s, 60, now() - x.ago, now() - x.ago + interval '1 hour', x.n, x.p, 'page', 'arrived', x.c, x.c
  from (values ('Bridal', interval '40 days', 'Bisi', '+2348032020001', 'BK-ACDEG4'), ('Glam', interval '1 day', 'Bisi', '+2348032020001', 'BK-ACDEG7'), ('Lashes', interval '2 days', 'Tolu', '+2348032020002', 'BK-ACDEG9')) x(s, ago, n, p, c)
  returning id, code) insert into t select code, id from k;
with d as (insert into public.client_deliveries (business_id, booking_id, token)
  select (select v from t where k = 'biz'), v, left(md5(k), 24) from t where k like 'BK-%' returning id, booking_id)
insert into t select 'd-' || (select k from t where v = d.booking_id), id from d;
with f as (insert into public.client_files (delivery_id, business_id, name, kind, mime, bytes, fingerprint, preview, done_at)
  select (select v from t where k = 'd-' || x.d), (select v from t where k = 'biz'), x.n, x.kind, 'image/jpeg', 100, x.n, x.kind = 'photo', now()
  from (values ('BK-ACDEG4', 'a', 'photo'), ('BK-ACDEG7', 'b', 'photo'), ('BK-ACDEG7', 'v', 'video'), ('BK-ACDEG9', 'c', 'photo')) x(d, n, kind) returning id, name)
insert into t select name, id from f;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); a uuid := (select v from t where k = 'a'); b uuid := (select v from t where k = 'b'); c uuid := (select v from t where k = 'c'); r jsonb;
begin
  assert public.client_photos(biz) = '{}'::jsonb, 'none until picked';
  assert public.set_client_photo(a, true) and public.set_client_photo(c, true), 'picked';
  assert public.set_client_photo(b, true), 'another visit''s photo of the same client';
  assert public.client_photos(biz) = jsonb_build_object('+2348032020001', b, '+2348032020002', c), 'one each: ' || public.client_photos(biz)::text;
  assert not public.set_client_photo((select v from t where k = 'v'), true), 'a video is no picture';
  assert public.set_client_photo(c, false), 'taken off';
  assert not public.client_photos(biz) ? '+2348032020002', 'and gone';
  r := public.client_looks(biz, array['+2348032020001']);
  assert jsonb_array_length(r -> '+2348032020001') = 2 and r #>> '{+2348032020001,0,id}' = b::text and r #>> '{+2348032020001,1,service}' = 'Bridal' and not r ? '+2348032020002', r::text;
  perform public.delete_client_files(array[b]);
  assert public.client_photos(biz) = '{}'::jsonb and jsonb_array_length(public.client_looks(biz, array['+2348032020001']) -> '+2348032020001') = 1, 'deleted photos go from both';
  assert public.set_client_photo(a, true), 'the other one instead';
end $$;
-- Nobody else.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c202-000000000002","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'biz');
begin
  assert not public.set_client_photo((select v from t where k = 'a'), false), 'not theirs to change';
  begin perform public.client_photos(biz); assert false, 'not theirs to see'; exception when assert_failure then raise; when others then null; end;
  begin perform public.client_looks(biz, array['+2348032020001']); assert false, 'nor the photos'; exception when assert_failure then raise; when others then null; end;
end $$;
reset role;
do $$ begin
  assert (select face from public.client_files where id = (select v from t where k = 'a')), 'still the picture';
  assert not has_function_privilege('anon', 'public.client_photos(uuid)', 'execute'), 'never signed out';
end $$;
-- Their booking gone (a forgotten person): nothing left that says whose picture it was.
delete from public.bookings where id = (select v from t where k = 'BK-ACDEG4');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c202-000000000001","role":"authenticated"}', true);
do $$ begin assert public.client_photos((select v from t where k = 'biz')) = '{}'::jsonb, 'gone with the booking'; end $$;
rollback;
