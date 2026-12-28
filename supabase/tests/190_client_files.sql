-- Files for a customer (20261231940000_client_files.sql): owner and a paid plan only, from a live booking;
-- the month's room; nothing is sent half uploaded; the customer's page never has the number and stops on
-- time; picking a file again carries on; forgetting the booking ends the link.
begin;
create temp table t (k text primary key, v uuid);
create temp table tok (k text primary key, v text);
grant all on t, tok to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c190-000000000001', 'a190@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c190-000000000002', 'b190@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c190-000000000002","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other One', 'other190', 'OO', 'Beauty', 'Lagos', 'Lagos', 'Ikeja', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c190-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Lens Studio', 'lens190', 'LS', 'Photography', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
with k as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
  values ((select v from t where k = 'biz'), 'Birthday shoot', 60, now() - interval '1 day', now() - interval '23 hours', 'Bimpe', '+2348031900001', 'page', 'arrived', 'BK-ACDEF3', 'pass190a') returning id)
insert into t select 'bk', id from k;
with k as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
  values ((select v from t where k = 'biz'), 'Portrait', 60, now() + interval '1 day', now() + interval '25 hours', 'Kemi', '+2348031900002', 'page', 'cancelled', 'BK-ACDEF4', 'pass190b') returning id)
insert into t select 'gone', id from k;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  assert public.open_delivery(biz, (select v from t where k = 'bk')) ->> 'kind' = 'needs_plus', 'none on Free';
  begin perform 1 from public.client_files; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.client_deliveries; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
  begin perform public.client_file_done((select v from t where k = 'bk'), 1); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.delivery_page('x'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.delivery_file('x', biz, true); assert false, 'server only'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id in (select v from t where k in ('biz', 'other'));
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); bk uuid := (select v from t where k = 'bk'); r jsonb; d uuid;
begin
  assert public.open_delivery(biz, (select v from t where k = 'gone')) ->> 'kind' = 'cancelled', 'not a cancelled booking';
  r := public.open_delivery(biz, bk);
  assert r ->> 'kind' = 'open' and (r ->> 'used')::bigint = 0, r::text;
  d := (r #>> '{delivery,id}')::uuid;
  assert (public.open_delivery(biz, bk) #>> '{delivery,id}')::uuid = d, 'the same one again';
  assert public.my_deliveries(biz) = '[]'::jsonb, 'an empty one does not show';
  insert into t values ('d', d);
  insert into tok values ('d', r #>> '{delivery,token}');
  assert public.send_delivery(d) ->> 'kind' = 'empty', 'nothing to send';
  assert public.add_client_file(d, 'x.svg', 'photo', 'image/svg+xml', 10, 'f0') ->> 'kind' = 'bad', 'no svg';
  assert public.add_client_file(d, 'x.html', 'photo', 'text/html', 10, 'f0') ->> 'kind' = 'bad', 'photos and videos only';
  assert public.add_client_file(d, 'x', 'video', 'video/mp4', 60000000000, 'f0') ->> 'kind' = 'bad', 'one file has a limit';
  r := public.add_client_file(d, ' IMG_1.jpg ', 'photo', 'image/jpeg', 40000000000, 'f1');
  assert r ->> 'kind' = 'added' and not (r ->> 'done')::boolean, r::text;
  insert into t values ('f1', (r ->> 'id')::uuid);
  assert (public.add_client_file(d, 'IMG_1.jpg', 'photo', 'image/jpeg', 40000000000, 'f1') ->> 'id')::uuid = (r ->> 'id')::uuid, 'the same file carries on';
  r := public.add_client_file(d, 'clip.mov', 'video', 'video/quicktime', 5000000000, 'f2');
  insert into t values ('f2', (r ->> 'id')::uuid);
  assert public.add_client_file(d, 'more.mov', 'video', 'video/quicktime', 20000000000, 'f3') ->> 'kind' = 'too_big', 'more than Tikka Plus holds';
  assert public.send_delivery(d) ->> 'kind' = 'uploading', 'not before they are up';
  assert public.my_client_file((select v from t where k = 'f1')) is not null, 'the owner has it';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c190-000000000002","role":"authenticated"}', true);
do $$
declare d uuid := (select v from t where k = 'd'); f1 uuid := (select v from t where k = 'f1');
begin
  begin perform public.open_delivery((select v from t where k = 'biz'), (select v from t where k = 'bk')); assert false, 'owner only'; exception when insufficient_privilege then null; end;
  begin perform public.my_deliveries((select v from t where k = 'biz')); assert false, 'owner only'; exception when insufficient_privilege then null; end;
  assert public.open_delivery((select v from t where k = 'other'), (select v from t where k = 'bk')) ->> 'kind' = 'not_found', 'not another business''s booking';
  assert public.add_client_file(d, 'a.jpg', 'photo', 'image/jpeg', 10, 'z') ->> 'kind' = 'not_found', 'not theirs';
  assert public.my_client_file(f1) is null, 'not theirs';
  assert not public.remove_client_file(f1), 'not theirs';
  assert public.send_delivery(d) ->> 'kind' = 'not_found', 'not theirs';
  assert not public.delete_delivery(d), 'not theirs';
end $$;
reset role;
do $$
declare f1 uuid := (select v from t where k = 'f1'); f2 uuid := (select v from t where k = 'f2'); key text := (select v from tok where k = 'd');
begin
  assert public.client_file_uploading(f1, 'up1') = 'up1' and public.client_file_uploading(f1, 'up2') = 'up1', 'the first upload is kept';
  assert not public.client_file_done(f1, 5), 'the size must match';
  assert public.client_file_done(f1, 40000000000), 'whole';
  perform public.client_file_previewed(f1);
  assert public.delivery_page(key) is null, 'nothing before it is sent';
  assert public.delivery_file(key, f1, true) is null, 'no file before it is sent';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c190-000000000001","role":"authenticated"}', true);
do $$
declare d uuid := (select v from t where k = 'd'); r jsonb;
begin
  assert public.remove_client_file((select v from t where k = 'f2')), 'taken out';
  assert (public.open_delivery((select v from t where k = 'biz'), (select v from t where k = 'bk')) ->> 'used')::bigint = 40000000000, 'its room comes back';
  r := public.send_delivery(d);
  assert r ->> 'kind' = 'sent', r::text;
  assert public.send_delivery(d) #>> '{delivery,ends_at}' = r #>> '{delivery,ends_at}', 'sending again keeps the day';
  assert (r #>> '{delivery,ends_at}')::timestamptz = (date_trunc('day', now() at time zone 'Africa/Lagos') + interval '15 days') at time zone 'Africa/Lagos', 'the end of the 14th day';
  -- Adding to a sent link, and taking out of one: test 191.
  assert not public.remove_client_file((select v from t where k = 'f1')), 'the old way never touches a sent link';
  assert public.open_delivery((select v from t where k = 'biz'), (select v from t where k = 'bk')) ->> 'kind' = 'sent', 'one link at a time';
  assert jsonb_array_length(public.my_deliveries((select v from t where k = 'biz'))) = 1, 'on the calendar';
end $$;
reset role;
do $$
declare key text := (select v from tok where k = 'd'); d uuid := (select v from t where k = 'd'); f1 uuid := (select v from t where k = 'f1'); r jsonb;
begin
  -- When Plus ends, a link already sent keeps working.
  update public.businesses set plus_until = now() - interval '1 day' where id = (select v from t where k = 'biz');
  r := public.delivery_page(key);
  assert (r ->> 'live')::boolean and r ->> 'name' = 'Bimpe' and jsonb_array_length(r -> 'files') = 1, r::text;
  assert r::text not like '%803190%', 'never the number';
  assert public.delivery_file(key, f1) is not null, 'opens';
  assert (select downloaded_at from public.client_deliveries where id = d) is null, 'looking is not saving';
  assert public.delivery_file(key, f1, true) is not null, 'saves';
  assert (select downloaded_at from public.client_deliveries where id = d) is not null, 'saved';
  assert public.deliveries_to_purge(500)::text not like '%' || d || '%', 'not yet';
  -- 2 days before the end, once, only while nobody has saved them, never the number.
  insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth) values ((select v from t where k = 'biz'), '00000000-0000-4000-c190-000000000001', 'https://push.test/190', repeat('k', 87), repeat('a', 22));
  update public.client_deliveries set ends_at = now() + interval '2 days' where id = d;
  assert public.delivery_warnings()::text not like '%' || d || '%', 'they have saved them';
  update public.client_deliveries set downloaded_at = null where id = d;
  assert public.delivery_warnings()::text like '%' || d || '%' and public.delivery_warnings()::text not like '%803190%', 'the owner hears';
  assert public.delivery_warned(d) and not public.delivery_warned(d), 'once';
  update public.client_deliveries set ends_at = now() - interval '1 second' where id = d;
  r := public.delivery_page(key);
  assert not (r ->> 'live')::boolean and r -> 'files' = '[]'::jsonb, 'ended';
  assert public.delivery_file(key, f1, true) is null, 'ended';
  assert public.deliveries_to_purge(500)::text not like '%' || d || '%', 'the gallery keeps them (test 201)';
  update public.client_deliveries set kept = false where id = d;
  assert public.deliveries_to_purge(500)::text like '%' || d || '%', 'one sent before the gallery goes, as its client was told';
  perform public.delivery_purged(d);
  assert public.deliveries_to_purge(500)::text not like '%' || d || '%', 'once';
  -- Forgetting the customer (their bookings go) ends the link and sends the files to be deleted.
  update public.client_deliveries set ends_at = now() + interval '5 days', purged_at = null, kept = true where id = d;
  delete from public.bookings where id = (select v from t where k = 'bk');
  assert not (public.delivery_page(key) ->> 'live')::boolean and public.delivery_file(key, f1) is null, 'link ends';
  assert public.deliveries_to_purge(500)::text like '%' || d || '%', 'files go';
end $$;
rollback;
