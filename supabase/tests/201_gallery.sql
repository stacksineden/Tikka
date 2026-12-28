-- The gallery (20261231996000_gallery.sql): files stay after the link ends and count in the space; the link
-- carries only what was picked and keeps its address; deleting marks, then storage, then the row; after the
-- plan ends she can open but not add or send, is warned four times, and only then do the files go.
begin;
create temp table t (k text primary key, v uuid);
create temp table tok (k text primary key, v text);
grant all on t, tok to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c201-000000000001', 'a201@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c201-000000000002', 'b201@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c201-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Glow 201', 'glow201', 'GS', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c201-000000000002","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other 201', 'other201', 'OT', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
update public.businesses set plus_until = now() + interval '20 days' where id = (select v from t where k = 'biz');
with k as (insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
  select (select v from t where k = 'biz'), x.s, 60, now() - x.ago, now() - x.ago + interval '1 hour', x.n, x.p, 'page', 'arrived', x.c, x.c
  from (values ('Bridal', interval '40 days', 'Bisi', '+2348032010001', 'BK-ACDEG4'), ('Glam', interval '1 day', 'Bisi', '+2348032010001', 'BK-ACDEG7'), ('Glam', interval '2 days', 'Tolu', '+2348032010002', 'BK-ACDEG9')) x(s, ago, n, p, c)
  returning id, code)
insert into t select code, id from k;

create function pg_temp.up(d uuid, n text, b bigint) returns uuid language plpgsql as $$
declare r jsonb;
begin
  r := public.add_client_file(d, n || '.jpg', 'photo', 'image/jpeg', b, n);
  assert r ->> 'kind' = 'added', r::text;
  insert into t values (n, (r ->> 'id')::uuid);
  return (r ->> 'id')::uuid;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c201-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  r := public.open_delivery(biz, (select v from t where k = 'BK-ACDEG4'));
  insert into t values ('d1', (r #>> '{delivery,id}')::uuid);
  insert into tok values ('d1', r #>> '{delivery,token}');
  insert into t select 'd2', (public.open_delivery(biz, (select v from t where k = 'BK-ACDEG7')) #>> '{delivery,id}')::uuid;
  insert into t select 'd3', (public.open_delivery(biz, (select v from t where k = 'BK-ACDEG9')) #>> '{delivery,id}')::uuid;
  assert public.my_gallery(biz) -> 'folders' = '[]'::jsonb, 'empty ones do not show';
  perform pg_temp.up((select v from t where k = 'd1'), 'a', 1000), pg_temp.up((select v from t where k = 'd1'), 'b', 2000), pg_temp.up((select v from t where k = 'd1'), 'c', 4000);
  perform pg_temp.up((select v from t where k = 'd2'), 'x', 8000), pg_temp.up((select v from t where k = 'd3'), 'y', 16000);
end $$;
reset role;
do $$ begin
  assert public.client_file_done((select v from t where k = 'a'), 1000) and public.client_file_done((select v from t where k = 'b'), 2000) and public.client_file_done((select v from t where k = 'x'), 8000)
    and public.client_file_done((select v from t where k = 'y'), 16000);
  perform public.client_file_previewed((select v from t where k = 'b'));
end $$;
-- Only what was picked is on the link; an upload still going in the folder doesn't hold it up.
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); d uuid := (select v from t where k = 'd1'); r jsonb;
begin
  assert public.send_delivery(d, array[(select v from t where k = 'c')]) ->> 'kind' = 'uploading', 'not half a file';
  assert public.send_delivery(d, '{}'::uuid[]) ->> 'kind' = 'empty', 'something must be picked';
  assert public.send_delivery(d, array[(select v from t where k = 'y')]) ->> 'kind' = 'empty', 'never another client''s file';
  r := public.send_delivery(d, array[(select v from t where k = 'a')]);
  assert r ->> 'kind' = 'sent', r::text;
  r := public.my_gallery(biz);
  assert jsonb_array_length(r -> 'folders') = 3 and (r ->> 'used')::int = 31000 and r ->> 'ends_on' is null, r::text;
  assert not (r #> '{folders,0}' ? 'files') or r #> '{folders,0,files}' = 'null'::jsonb, 'the list is light';
  r := public.my_gallery(biz, (select v from t where k = 'd2'));
  assert jsonb_array_length(r -> 'folders') = 2 and r::text not like '%Tolu%', 'the same client''s two visits: ' || r::text;
  assert (select x ->> 'cover' from jsonb_array_elements(r -> 'folders') x where x ->> 'id' = d::text) = (select v from t where k = 'b')::text, 'a cover it has a picture of';
end $$;
reset role;
do $$
declare key text := (select v from tok where k = 'd1');
begin
  assert jsonb_array_length(public.delivery_page(key) -> 'files') = 1 and public.delivery_file(key, (select v from t where k = 'b')) is null, 'only the picked one';
  assert public.delivery_file(key, (select v from t where k = 'a'), true) is not null, 'saved';
end $$;
-- Taking one off is no news; the link ends, the files stay, and sending again is the same address.
set local role authenticated;
do $$
declare d uuid := (select v from t where k = 'd1'); a uuid := (select v from t where k = 'a'); b uuid := (select v from t where k = 'b'); r jsonb;
begin
  r := public.send_delivery(d, array[a, b]);
  assert r #>> '{delivery,downloaded_at}' is null and r #>> '{delivery,changed_at}' is not null, 'something new to save';
  r := public.send_delivery(d, array[a]);
  assert r ->> 'kind' = 'sent' and (select count(*) from jsonb_array_elements(r #> '{delivery,files}') f where (f ->> 'on_link')::boolean) = 1 and jsonb_array_length(r #> '{delivery,files}') = 3, 'off the link, still in the gallery';
  assert public.stop_delivery(d) and not public.stop_delivery(d), 'stopped';
end $$;
reset role;
do $$
declare key text := (select v from tok where k = 'd1');
begin
  assert not (public.delivery_page(key) ->> 'live')::boolean and public.delivery_file(key, (select v from t where k = 'a')) is null, 'the link has ended';
  assert public.deliveries_to_purge(500)::text not like '%' || (select v from t where k = 'd1') || '%', 'the files stay';
end $$;
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); d uuid := (select v from t where k = 'd1'); r jsonb;
begin
  assert (public.my_gallery(biz) ->> 'used')::int = 31000, 'and still take space';
  r := public.open_delivery(biz, (select v from t where k = 'BK-ACDEG4'));
  assert r ->> 'kind' = 'open' and (r #>> '{delivery,id}')::uuid = d, 'the same folder: ' || r::text;
  r := public.send_delivery(d, array[(select v from t where k = 'b')]);
  assert r ->> 'kind' = 'sent' and r #>> '{delivery,token}' = (select v from tok where k = 'd1') and r #>> '{delivery,downloaded_at}' is null, 'the same address again';
  assert (r #>> '{delivery,ends_at}')::timestamptz > now() + interval '13 days', '14 new days';
end $$;
-- Another business can't look, delete or send.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c201-000000000002","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'biz'); d uuid := (select v from t where k = 'd1');
begin
  begin perform public.my_gallery(biz); assert false; exception when insufficient_privilege then null; end;
  begin perform public.files_ending(biz); assert false; exception when insufficient_privilege then null; end;
  begin perform public.files_warnings_due(); assert false; exception when insufficient_privilege then null; end;
  begin perform public.client_files_gone('{}'); assert false; exception when insufficient_privilege then null; end;
  assert public.my_gallery((select v from t where k = 'other'), d) -> 'folders' = '[]'::jsonb, 'not through their own';
  assert public.delete_client_files(array[(select v from t where k = 'a')]) = '[]'::jsonb, 'not theirs to delete';
  assert not public.stop_delivery(d) and public.send_delivery(d, null) ->> 'kind' = 'not_found', 'not theirs';
end $$;
-- Deleting: gone from everywhere at once, the space comes back, the row waits for storage.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c201-000000000001","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'biz'); b uuid := (select v from t where k = 'b'); r jsonb;
begin
  r := public.delete_client_files(array[b, b]);
  assert jsonb_array_length(r) = 1 and r #>> '{0,delivery_id}' is not null, r::text;
  assert (public.my_gallery(biz) ->> 'used')::int = 29000 and public.my_client_file(b) is null, 'gone';
  assert public.open_delivery(biz, (select v from t where k = 'BK-ACDEG4')) ->> 'kind' = 'open', 'a link with nothing left on it ends';
end $$;
reset role;
do $$
declare b uuid := (select v from t where k = 'b'); c uuid := (select v from t where k = 'c');
begin
  update public.client_files set removed_at = now() - interval '1 hour' where id = b;
  assert public.client_files_to_purge()::text like '%' || b || '%' and public.client_files_to_purge()::text not like '%' || c || '%', 'storage hears about it';
  update public.client_files set created_at = now() - interval '8 days' where id = c;
  assert public.client_files_to_purge()::text like '%' || c || '%', 'and about an upload nobody finished';
  perform public.client_files_gone(array[b, c, (select v from t where k = 'a')]);
  assert (select count(*) from public.client_files where id in (b, c)) = 0 and exists (select 1 from public.client_files where id = (select v from t where k = 'a')), 'never one that is still kept';
end $$;

-- The plan ends.
update public.businesses set plus_until = now() - interval '1 minute' where id = (select v from t where k = 'biz');
set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  assert public.open_delivery(biz, (select v from t where k = 'BK-ACDEG7')) ->> 'kind' = 'needs_plus', 'no sending';
  assert public.send_delivery((select v from t where k = 'd2'), null) ->> 'kind' = 'needs_plus', 'no sending';
  assert public.add_client_file((select v from t where k = 'd2'), 'n.jpg', 'photo', 'image/jpeg', 10, 'n') ->> 'kind' = 'needs_plus', 'no adding';
  assert public.my_client_file((select v from t where k = 'x')) is not null, 'opening and saving still work';
  r := public.files_ending(biz);
  assert (r ->> 'files')::int = 3 and (r ->> 'ends_on')::date = ((now() - interval '1 minute') at time zone 'Africa/Lagos')::date + 30, r::text;
end $$;
reset role;
create function pg_temp.due(p uuid) returns jsonb language sql as $$ select x from jsonb_array_elements(public.files_warnings_due()) x where x ->> 'business_id' = p::text $$;
do $$
declare biz uuid := (select v from t where k = 'biz'); d int; s int; u timestamptz; r jsonb; today date := (now() at time zone 'Africa/Lagos')::date;
begin
  foreach d in array array[0, 14, 15, 22, 23, 28, 29] loop
    -- Move the end back, and what was sent with it (the same plan end, seen later).
    u := ((today - d) + time '00:00:01') at time zone 'Africa/Lagos';
    if d = 0 and u > now() then u := now(); end if;
    update public.businesses set plus_until = u where id = biz;
    update public.files_warnings set plus_until = u where business_id = biz;
    r := pg_temp.due(biz);
    s := case d when 0 then 0 when 15 then 15 when 23 then 23 when 29 then 29 end;
    if s is null then
      assert r is null, d || ': nothing new: ' || coalesce(r::text, '');
    else
      assert (r ->> 'stage')::int = s and (r ->> 'ends_on')::date = today - d + 30 and (r ->> 'files')::int = 3 and r -> 'emails' ? 'a201@test.tikka', d || ': ' || coalesce(r::text, 'null');
      assert r::text not like '%803201%', 'never a client''s number';
      assert public.files_warned(biz, u, s) and not public.files_warned(biz, u, s), 'once';
      assert pg_temp.due(biz) is null, 'said';
    end if;
    assert public.deliveries_to_purge(500)::text not like '%' || (select v from t where k = 'd2') || '%', d || ': still there';
  end loop;
  -- Day 30: they go, but never within hours of the last warning, and never unwarned.
  u := ((today - 30) + time '12:00') at time zone 'Africa/Lagos';
  update public.businesses set plus_until = u where id = biz;
  update public.files_warnings set plus_until = u where business_id = biz;
  assert public.deliveries_to_purge(500)::text not like '%' || (select v from t where k = 'd2') || '%', 'the last warning only just went';
  update public.files_warnings set sent_at = now() - interval '1 day' where business_id = biz and stage = 29;
  assert public.deliveries_to_purge(500)::text like '%' || (select v from t where k = 'd2') || '%', 'day 30';
  delete from public.files_warnings where business_id = biz and stage = 29;
  assert public.deliveries_to_purge(500)::text not like '%' || (select v from t where k = 'd2') || '%', 'never unwarned';
  r := pg_temp.due(biz);
  assert (r ->> 'stage')::int = 29 and (r ->> 'ends_on')::date = today + 1, 'a missed one still gives a day: ' || r::text;
  -- Renewing stops it all.
  update public.businesses set plus_until = now() + interval '30 days' where id = biz;
  assert pg_temp.due(biz) is null and public.deliveries_to_purge(500)::text not like '%' || (select v from t where k = 'd2') || '%', 'renewed in time';
end $$;
-- A business that's deleted leaves its folders for storage to lose.
do $$
declare d uuid := (select v from t where k = 'd3');
begin
  delete from public.client_deliveries where id = d;
  assert public.deliveries_to_purge(500)::text like '%' || d || '%', 'left for storage';
  perform public.delivery_purged(d);
  assert public.deliveries_to_purge(500)::text not like '%' || d || '%', 'once';
end $$;
rollback;
