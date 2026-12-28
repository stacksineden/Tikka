-- Changing the files on a sent link (20261231950000_change_files.sql): owner only; the same link and last
-- day; half-uploaded and taken-out files never reach the customer; never left empty; the month still
-- counts what was sent; adding needs Tikka Plus, taking out doesn't.
begin;
create temp table t (k text primary key, v uuid);
create temp table tok (k text primary key, v text);
grant all on t, tok to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c191-000000000001', 'a191@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c191-000000000002', 'b191@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c191-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Lens Studio', 'lens191', 'LS', 'Photography', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
with k as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
  values ((select v from t where k = 'biz'), 'Birthday shoot', 60, now() - interval '1 day', now() - interval '23 hours', 'Bimpe', '+2348031910001', 'page', 'arrived', 'BK-ACDEG3', 'pass191a') returning id)
insert into t select 'bk', id from k;
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.open_delivery((select v from t where k = 'biz'), (select v from t where k = 'bk'));
  insert into t values ('d', (r #>> '{delivery,id}')::uuid);
  insert into tok values ('d', r #>> '{delivery,token}');
  insert into t select 'f1', (public.add_client_file((select v from t where k = 'd'), 'wrong.jpg', 'photo', 'image/jpeg', 1000, 'm1') ->> 'id')::uuid;
  insert into t select 'f0', (public.add_client_file((select v from t where k = 'd'), 'draft.jpg', 'photo', 'image/jpeg', 700, 'm0') ->> 'id')::uuid;
  assert public.take_out_client_file((select v from t where k = 'f0')) ->> 'kind' = 'removed', 'before sending';
  assert (public.open_delivery((select v from t where k = 'biz'), (select v from t where k = 'bk')) ->> 'used')::int = 1000, 'before sending its room comes back';
end $$;
reset role;
do $$ begin assert public.client_file_done((select v from t where k = 'f1'), 1000); end $$;
set local role authenticated;
do $$
declare d uuid := (select v from t where k = 'd'); r jsonb;
begin
  assert public.send_delivery(d) ->> 'kind' = 'sent', 'sent';
  assert public.take_out_client_file((select v from t where k = 'f1')) ->> 'kind' = 'last', 'never left empty';
  r := public.add_client_file(d, 'right.jpg', 'photo', 'image/jpeg', 2000, 'm2');
  assert r ->> 'kind' = 'added', r::text;
  insert into t values ('f2', (r ->> 'id')::uuid);
  assert public.my_client_file((select v from t where k = 'f2')) is not null, 'can be uploaded';
  assert public.take_out_client_file((select v from t where k = 'f1')) ->> 'kind' = 'last', 'the new one is not up yet';
end $$;
reset role;
do $$
declare key text := (select v from tok where k = 'd'); d uuid := (select v from t where k = 'd'); f1 uuid := (select v from t where k = 'f1'); f2 uuid := (select v from t where k = 'f2'); e timestamptz;
begin
  select ends_at into e from public.client_deliveries where id = d;
  assert jsonb_array_length(public.delivery_page(key) -> 'files') = 1 and public.delivery_file(key, f2) is null, 'not while it is uploading';
  assert public.delivery_file(key, f1, true) is not null, 'saved';
  update public.client_deliveries set warned_at = now() where id = d;
  assert public.client_file_done(f2, 2000), 'up';
  assert jsonb_array_length(public.delivery_page(key) -> 'files') = 1 and public.delivery_file(key, f2) is null, 'in the gallery, not on the link until it is picked';
end $$;
set local role authenticated;
do $$ begin
  assert public.send_delivery((select v from t where k = 'd'), array[(select v from t where k = 'f1'), (select v from t where k = 'f2')]) ->> 'kind' = 'sent', 'both on it';
end $$;
reset role;
do $$
declare key text := (select v from tok where k = 'd'); d uuid := (select v from t where k = 'd'); f2 uuid := (select v from t where k = 'f2');
begin
  assert (select downloaded_at is null and warned_at is null and changed_at is not null and ends_at = (date_trunc('day', now() at time zone 'Africa/Lagos') + interval '15 days') at time zone 'Africa/Lagos' from public.client_deliveries where id = d), 'news, same last day';
  assert jsonb_array_length(public.delivery_page(key) -> 'files') = 2, 'both now';
  assert public.delivery_file(key, f2, true) is not null, 'saves the new one';
  assert public.client_file_done(f2, 2000) and (select downloaded_at from public.client_deliveries where id = d) is not null, 'asking again changes nothing';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c191-000000000002","role":"authenticated"}', true);
do $$ begin
  assert public.take_out_client_file((select v from t where k = 'f1')) ->> 'kind' = 'not_found', 'not theirs';
  assert public.add_client_file((select v from t where k = 'd'), 'x.jpg', 'photo', 'image/jpeg', 10, 'z') ->> 'kind' = 'not_found', 'not theirs';
end $$;
reset role;
update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'biz');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c191-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'biz'); d uuid := (select v from t where k = 'd'); f1 uuid := (select v from t where k = 'f1'); r jsonb;
begin
  assert public.add_client_file(d, 'y.jpg', 'photo', 'image/jpeg', 10, 'm9') ->> 'kind' = 'needs_plus', 'adding needs a paid plan';
  r := public.take_out_client_file(f1);
  assert r ->> 'kind' = 'removed' and (r ->> 'delivery_id')::uuid = d and (r ->> 'business_id')::uuid = biz, 'taking out does not';
  assert public.take_out_client_file(f1) ->> 'kind' = 'not_found', 'once';
  assert public.my_client_file(f1) is null, 'gone for the owner too';
  r := public.open_delivery(biz, (select v from t where k = 'bk'));
  assert r ->> 'kind' = 'sent' and jsonb_array_length(r #> '{delivery,files}') = 1 and (r ->> 'used')::int = 2000, 'what was taken out gives its room back: ' || r::text;
end $$;
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
do $$
declare key text := (select v from tok where k = 'd'); f1 uuid := (select v from t where k = 'f1');
begin
  assert public.delivery_file(key, f1) is null and public.delivery_page(key)::text not like '%wrong.jpg%', 'gone for the customer';
  assert not public.client_file_done(f1, 1000), 'does not come back';
end $$;
set local role authenticated;
do $$
declare d uuid := (select v from t where k = 'd'); r jsonb;
begin
  r := public.add_client_file(d, 'wrong.jpg', 'photo', 'image/jpeg', 1000, 'm1');
  assert r ->> 'kind' = 'added' and (r ->> 'id')::uuid <> (select v from t where k = 'f1'), 'can be added again';
  assert public.take_out_client_file((r ->> 'id')::uuid) ->> 'kind' = 'removed', 'one not up yet just goes';
  assert public.delete_delivery(d), 'deleted';
  assert public.add_client_file(d, 'z.jpg', 'photo', 'image/jpeg', 10, 'm5') ->> 'kind' = 'not_found', 'nothing once it has ended';
  assert public.take_out_client_file((select v from t where k = 'f2')) ->> 'kind' = 'not_found', 'nothing once it has ended';
end $$;
rollback;
