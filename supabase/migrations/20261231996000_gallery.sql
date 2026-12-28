-- The gallery (28 Dec 2026, docs/FILE_DELIVERY.md): clients' photos and videos stay with the business
-- while its plan lasts, instead of going when the link ends. A client_deliveries row is now the folder of
-- one booking: its files, and one link (same address each time) that works for 14 days after each sending.
-- * client_files.on_link: picked for the link. Files not picked stay in the gallery only.
-- * client_deliveries.kept: false on links sent before today, whose clients were told the files are deleted
--   on the last day. Those still are.
-- * When the plan ends the files are kept for 30 days: she can open and save them, not add or send. Four
--   warnings (days 0, 15, 23, 29; files_warnings), then deleted on day 30, never less than 20 hours after
--   the last warning. Renewing in time stops the clock.
-- * Deleting: rows are marked first and only go once storage has let the file go, because storage no
--   longer deletes old files by itself. client_file_trash keeps the folders of rows deleted another way.

alter table public.client_deliveries add column kept boolean not null default true;
alter table public.client_files add column on_link boolean not null default false;
update public.client_deliveries set kept = false where sent_at is not null;
update public.client_files f set on_link = true from public.client_deliveries d where d.id = f.delivery_id and d.sent_at is not null and f.removed_at is null and f.done_at is not null;

create table public.files_warnings (
  business_id uuid not null references public.businesses (id) on delete cascade,
  plus_until timestamptz not null,
  stage int not null check (stage in (0, 15, 23, 29)),
  sent_at timestamptz not null default now(),
  primary key (business_id, plus_until, stage)
);
create table public.client_file_trash (
  delivery_id uuid primary key,
  business_id uuid not null,
  created_at timestamptz not null default now()
);
alter table public.files_warnings enable row level security;
alter table public.client_file_trash enable row level security;
revoke all on public.files_warnings, public.client_file_trash from public, anon, authenticated;

create function private.delivery_trashed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.purged_at is null then
    insert into public.client_file_trash (delivery_id, business_id) values (old.id, old.business_id) on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger delivery_trashed after delete on public.client_deliveries for each row execute function private.delivery_trashed();

-- In the gallery: not deleted, and (for links from before the gallery) still working.
create function private.delivery_held(d public.client_deliveries) returns boolean
language sql stable set search_path = '' as $$
  select d.booking_id is not null and d.deleted_at is null and d.purged_at is null and (d.kept or d.ends_at > now());
$$;

create or replace function private.files_used(p_business uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(f.bytes), 0)::bigint from public.client_files f join public.client_deliveries d on d.id = f.delivery_id
  where d.business_id = p_business and f.removed_at is null and private.delivery_held(d);
$$;

-- The day the files are deleted, once the plan has ended (WAT). Null while it lasts.
create function private.files_end_on(p_business uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (plus_until at time zone 'Africa/Lagos')::date + 30 from public.businesses where id = p_business and plus_until <= now();
$$;
create function private.files_over(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.files_end_on(p_business) <= (now() at time zone 'Africa/Lagos')::date, false)
    and exists (select 1 from public.files_warnings w join public.businesses b on b.id = w.business_id
                where b.id = p_business and w.plus_until = b.plus_until and w.stage = 29 and w.sent_at < now() - interval '20 hours');
$$;

create or replace function private.delivery_json(d public.client_deliveries) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'booking_id', d.booking_id, 'token', d.token, 'created_at', d.created_at, 'sent_at', d.sent_at, 'ends_at', d.ends_at,
    'downloaded_at', d.downloaded_at, 'deleted_at', d.deleted_at, 'changed_at', d.changed_at, 'kept', d.kept,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'mime', f.mime, 'bytes', f.bytes, 'preview', f.preview,
                          'done', f.done_at is not null, 'on_link', f.on_link, 'fingerprint', f.fingerprint) order by f.created_at, f.id)
                       from public.client_files f where f.delivery_id = d.id and f.removed_at is null), '[]'::jsonb));
$$;

-- The booking's folder, made the first time. {kind: open | sent (its link works), delivery, used, limit} |
-- needs_plus | cancelled | not_found.
create or replace function public.open_delivery(p_business uuid, p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.bookings%rowtype;
  d public.client_deliveries%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into k from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  select * into d from public.client_deliveries x where x.booking_id = p_booking and private.delivery_held(x)
    order by private.delivery_live(x) desc, x.created_at desc limit 1;
  if d.id is not null and private.delivery_live(d) then
    return jsonb_build_object('kind', 'sent', 'delivery', private.delivery_json(d), 'used', private.files_used(p_business), 'limit', private.space_limit(p_business));
  end if;
  if not private.has_plus(p_business) then return jsonb_build_object('kind', 'needs_plus'); end if;
  if k.status not in ('booked', 'arrived') then return jsonb_build_object('kind', 'cancelled'); end if;
  if d.id is null then
    insert into public.client_deliveries (business_id, booking_id, token)
    values (p_business, p_booking, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(md5(gen_random_uuid()::text || random()::text), 1, 12))
    returning * into d;
  end if;
  return jsonb_build_object('kind', 'open', 'delivery', private.delivery_json(d), 'used', private.files_used(p_business), 'limit', private.space_limit(p_business));
end;
$$;

create or replace function public.add_client_file(p_delivery uuid, p_name text, p_kind text, p_mime text, p_bytes bigint, p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_deliveries%rowtype;
  f public.client_files%rowtype;
begin
  select * into d from public.client_deliveries where id = p_delivery;
  if not found or not private.is_owner(d.business_id) then return jsonb_build_object('kind', 'not_found'); end if;
  if not private.has_plus(d.business_id) then return jsonb_build_object('kind', 'needs_plus'); end if;
  -- One at a time per business, so two uploads can't both take the last of the space.
  perform 1 from public.businesses where id = d.business_id for update;
  select * into d from public.client_deliveries where id = p_delivery;
  if not private.delivery_held(d) then return jsonb_build_object('kind', 'not_found'); end if;
  select * into f from public.client_files where delivery_id = d.id and fingerprint = p_fingerprint;
  if found then
    return jsonb_build_object('kind', 'added', 'id', f.id, 'done', f.done_at is not null, 'upload_id', f.upload_id);
  end if;
  if p_kind is null or p_kind not in ('photo', 'video') or p_mime is null or p_mime !~ '^(image|video)/[a-z0-9.+-]{1,60}$' or p_mime = 'image/svg+xml'
     or p_bytes is null or p_bytes not between 1 and 50000000000 or char_length(coalesce(p_fingerprint, '')) not between 1 and 300 or btrim(coalesce(p_name, '')) = '' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if (select count(*) from public.client_files where delivery_id = d.id and removed_at is null) >= 500 then return jsonb_build_object('kind', 'too_many'); end if;
  if private.files_used(d.business_id) + p_bytes > private.space_limit(d.business_id) then return jsonb_build_object('kind', 'too_big'); end if;
  insert into public.client_files (delivery_id, business_id, name, kind, mime, bytes, fingerprint)
  values (d.id, d.business_id, left(btrim(p_name), 120), p_kind, p_mime, p_bytes, p_fingerprint) returning * into f;
  return jsonb_build_object('kind', 'added', 'id', f.id, 'done', false, 'upload_id', null);
end;
$$;

-- One of the owner's own files, to sign its pieces or to open and save it.
create or replace function public.my_client_file(p_file uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'delivery_id', d.id, 'business_id', d.business_id, 'name', f.name, 'bytes', f.bytes, 'mime', f.mime, 'upload_id', f.upload_id, 'done', f.done_at is not null)
  from public.client_files f join public.client_deliveries d on d.id = f.delivery_id
  where f.id = p_file and f.removed_at is null and private.delivery_held(d) and private.is_owner(d.business_id);
$$;

-- All there: it's in the gallery. It reaches the client only when it's picked for the link.
create or replace function public.client_file_done(p_file uuid, p_bytes bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.client_files set done_at = coalesce(done_at, now()), upload_id = null where id = p_file and bytes = p_bytes and removed_at is null;
  return found;
end;
$$;

-- Deletes files for good, from the gallery and from the link. Answers what storage should lose now
-- ([{id, delivery_id, business_id}]). A link left with nothing on it ends.
create function public.delete_client_files(p_files uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if coalesce(cardinality(p_files), 0) not between 1 and 500 then return '[]'::jsonb; end if;
  with gone as (
    update public.client_files f set removed_at = now(), on_link = false, upload_id = null, fingerprint = 'removed:' || f.id
    from public.client_deliveries d
    where f.id = any (p_files) and f.removed_at is null and d.id = f.delivery_id and private.is_owner(d.business_id)
    returning f.id, f.delivery_id, f.business_id)
  select coalesce(jsonb_agg(to_jsonb(gone)), '[]'::jsonb) into r from gone;
  update public.client_deliveries d set ends_at = now()
  where d.id in (select (x ->> 'delivery_id')::uuid from jsonb_array_elements(r) x) and private.delivery_live(d)
    and not exists (select 1 from public.client_files f where f.delivery_id = d.id and f.on_link);
  return r;
end;
$$;

-- Makes the link, or changes what's on one that works (same address, same last day). p_files: the ones to
-- put on it; null means everything there (the version of Tikka from before the gallery).
-- {kind: sent, delivery} | empty | uploading | needs_plus | not_found.
drop function public.send_delivery(uuid);
create function public.send_delivery(p_delivery uuid, p_files uuid[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_deliveries%rowtype;
  live boolean;
  more boolean;
begin
  select * into d from public.client_deliveries where id = p_delivery for update;
  if not found or not private.is_owner(d.business_id) or not private.delivery_held(d) then return jsonb_build_object('kind', 'not_found'); end if;
  live := private.delivery_live(d);
  if not live and not private.has_plus(d.business_id) then return jsonb_build_object('kind', 'needs_plus'); end if;
  if not exists (select 1 from public.client_files f where f.delivery_id = d.id and f.removed_at is null and (p_files is null or f.id = any (p_files))) then
    return jsonb_build_object('kind', 'empty');
  end if;
  if exists (select 1 from public.client_files f where f.delivery_id = d.id and f.removed_at is null and f.done_at is null and (p_files is null or f.id = any (p_files))) then
    return jsonb_build_object('kind', 'uploading');
  end if;
  more := exists (select 1 from public.client_files f where f.delivery_id = d.id and f.removed_at is null and not f.on_link and (p_files is null or f.id = any (p_files)));
  update public.client_files f set on_link = (f.removed_at is null and (p_files is null or f.id = any (p_files))),
    saved_at = case when live and f.on_link then f.saved_at end
  where f.delivery_id = d.id;
  if not live then
    update public.client_deliveries set sent_at = now(), changed_at = null, downloaded_at = null, warned_at = null,
      ends_at = (date_trunc('day', now() at time zone 'Africa/Lagos') + interval '15 days') at time zone 'Africa/Lagos'
    where id = d.id returning * into d;
  elsif more then
    update public.client_deliveries set changed_at = now(), downloaded_at = null, warned_at = null where id = d.id returning * into d;
  end if;
  return jsonb_build_object('kind', 'sent', 'delivery', private.delivery_json(d));
end;
$$;

-- The link stops now; the files stay in the gallery.
create function public.stop_delivery(p_delivery uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.client_deliveries d set ends_at = now(), kept = true where d.id = p_delivery and private.is_owner(d.business_id) and private.delivery_live(d);
  return found;
end;
$$;

create or replace function public.my_deliveries(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_agg(private.delivery_json(x)) from (
    select distinct on (d.booking_id) d.* from public.client_deliveries d
    where d.business_id = p_business and d.booking_id is not null and greatest(d.created_at, d.sent_at) > now() - interval '60 days'
      and (d.sent_at is not null or (private.delivery_held(d) and exists (select 1 from public.client_files f where f.delivery_id = d.id and f.removed_at is null)))
    order by d.booking_id, d.created_at desc) x), '[]'::jsonb);
end;
$$;

-- The gallery: every folder with something in it, newest first, without its files; or, with p_delivery,
-- that client's folders (the same WhatsApp number) with them. Owner only: it holds their numbers.
create function public.my_gallery(p_business uuid, p_delivery uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_phone text;
begin
  perform private.owner_or_raise(p_business);
  if p_delivery is not null then
    select k.phone into v_phone from public.client_deliveries d join public.bookings k on k.id = d.booking_id where d.id = p_delivery and d.business_id = p_business;
  end if;
  return jsonb_build_object('used', private.files_used(p_business), 'limit', private.space_limit(p_business), 'ends_on', private.files_end_on(p_business),
    'folders', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'booking_id', d.booking_id, 'name', k.first_name, 'phone', k.phone, 'service', k.service_name,
        'starts_at', k.starts_at, 'online', k.source <> 'owner', 'sent_at', d.sent_at, 'ends_at', d.ends_at, 'downloaded_at', d.downloaded_at, 'kept', d.kept,
        'count', s.n, 'bytes', s.bytes, 'cover', s.cover, 'added_at', s.added,
        'files', case when p_delivery is not null then private.delivery_json(d) -> 'files' end) order by s.added desc, d.id)
      from public.client_deliveries d join public.bookings k on k.id = d.booking_id
      cross join lateral (select count(*)::int as n, sum(f.bytes)::bigint as bytes, max(f.created_at) as added,
          (array_agg(f.id order by f.kind, f.created_at) filter (where f.preview))[1] as cover
        from public.client_files f where f.delivery_id = d.id and f.removed_at is null) s
      where d.business_id = p_business and private.delivery_held(d) and s.n > 0
        and (p_delivery is null or d.id = p_delivery or k.phone = v_phone)), '[]'::jsonb));
end;
$$;

-- Today's notice once the plan has ended: {ends_on, files, bytes}, or null with nothing to lose.
create function public.files_ending(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return (select jsonb_build_object('ends_on', private.files_end_on(p_business), 'files', count(*), 'bytes', sum(f.bytes))
    from public.client_files f join public.client_deliveries d on d.id = f.delivery_id
    where d.business_id = p_business and d.kept and private.delivery_held(d) and f.removed_at is null and f.done_at is not null and private.files_end_on(p_business) is not null
    having count(*) > 0);
end;
$$;

create or replace function public.delivery_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', b.slug, 'name', k.first_name, 'what', k.service_name, 'pass', k.view_token, 'arrived', k.status = 'arrived',
    'live', private.delivery_live(d), 'sent_at', d.sent_at, 'ends_at', d.ends_at,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'mime', f.mime, 'bytes', f.bytes, 'preview', f.preview, 'saved', f.saved_at is not null) order by f.created_at, f.id)
                       from public.client_files f where f.delivery_id = d.id and f.on_link and f.done_at is not null and f.removed_at is null and private.delivery_live(d)), '[]'::jsonb))
  from public.client_deliveries d join public.businesses b on b.id = d.business_id left join public.bookings k on k.id = d.booking_id
  where d.token = p_token and d.sent_at is not null and not b.suspended;
$$;

create or replace function public.delivery_file(p_token text, p_file uuid, p_save boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  select jsonb_build_object('delivery_id', d.id, 'business_id', d.business_id, 'name', f.name, 'mime', f.mime, 'preview', f.preview, 'ends_at', d.ends_at) into r
  from public.client_deliveries d join public.client_files f on f.delivery_id = d.id join public.businesses b on b.id = d.business_id
  where d.token = p_token and f.id = p_file and f.on_link and f.done_at is not null and f.removed_at is null and private.delivery_live(d) and not b.suspended;
  if r is not null and p_save then
    update public.client_files set saved_at = coalesce(saved_at, now()) where id = p_file;
    update public.client_deliveries set downloaded_at = coalesce(downloaded_at, now()) where id = (r ->> 'delivery_id')::uuid;
  end if;
  return r;
end;
$$;

-- Folders storage should lose now: deleted, their booking gone, a link from before the gallery that ended,
-- or a plan that ended 30 days ago. Server only.
create or replace function public.deliveries_to_purge(p_limit int default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  with over as materialized (select b.id from public.businesses b where b.plus_until <= now() - interval '29 days' and private.files_over(b.id))
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'business_id', x.business_id)), '[]'::jsonb) from (
    (select d.id, d.business_id from public.client_deliveries d
     where d.purged_at is null and (d.deleted_at is not null or d.booking_id is null or (not d.kept and d.ends_at <= now()) or d.business_id in (select id from over))
     order by d.created_at limit greatest(1, least(p_limit, 500)))
    union all
    (select t.delivery_id, t.business_id from public.client_file_trash t order by t.created_at limit greatest(1, least(p_limit, 500)))) x;
$$;
create or replace function public.delivery_purged(p_delivery uuid) returns void
language sql security definer set search_path = '' as $$
  update public.client_deliveries set purged_at = now(), ends_at = least(ends_at, now()) where id = p_delivery and purged_at is null;
  delete from public.client_file_trash where delivery_id = p_delivery;
$$;

-- Single files: deleted ones storage may still have, and uploads nobody finished within 7 days.
create function public.client_files_to_purge(p_limit int default 500) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'delivery_id', x.delivery_id, 'business_id', x.business_id)), '[]'::jsonb) from (
    select f.id, f.delivery_id, f.business_id from public.client_files f
    where f.removed_at < now() - interval '10 minutes' or (f.done_at is null and f.created_at < now() - interval '7 days')
    order by f.created_at limit greatest(1, least(p_limit, 1000))) x;
$$;
create function public.client_files_gone(p_files uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.client_files where id = any (p_files) and (removed_at is not null or (done_at is null and created_at < now() - interval '7 days'));
$$;

-- Plans that ended with files still in the gallery: the warning each is due now, by phone and email.
-- files_warned() records it first, so each goes once. Server only.
create function public.files_warnings_due() returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select (now() at time zone 'Africa/Lagos')::date as today),
  b as (
    select b.id, b.name, b.assistant_name, b.plus_until, t.today, (b.plus_until at time zone 'Africa/Lagos')::date as ended
    from public.businesses b, t where b.plus_until <= now() and not b.is_demo),
  s as (select b.*, case when today - ended >= 29 then 29 when today - ended >= 23 then 23 when today - ended >= 15 then 15 else 0 end as stage from b)
  select coalesce(jsonb_agg(jsonb_build_object('business_id', s.id, 'business_name', s.name, 'plus_until', s.plus_until, 'stage', s.stage,
    'ends_on', greatest(s.ended + 30, s.today + 1), 'files', f.n, 'bytes', f.bytes,
    'emails', (select jsonb_agg(u.email) from public.business_members m join auth.users u on u.id = m.user_id where m.business_id = s.id and m.role = 'owner' and u.email is not null),
    'subscriptions', (select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth))
      from public.push_subscriptions p join public.business_members m on m.business_id = p.business_id and m.user_id = p.user_id and m.role = 'owner' where p.business_id = s.id))), '[]'::jsonb)
  from s cross join lateral (select count(*)::int n, sum(x.bytes)::bigint bytes from public.client_files x join public.client_deliveries d on d.id = x.delivery_id
    where d.business_id = s.id and d.kept and private.delivery_held(d) and x.removed_at is null and x.done_at is not null) f
  where f.n > 0 and not exists (select 1 from public.files_warnings w where w.business_id = s.id and w.plus_until = s.plus_until and w.stage >= s.stage);
$$;
create function public.files_warned(p_business uuid, p_until timestamptz, p_stage int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.files_warnings (business_id, plus_until, stage)
  select b.id, b.plus_until, p_stage from public.businesses b where b.id = p_business and b.plus_until = p_until on conflict do nothing;
  return found;
end;
$$;

revoke all on function private.delivery_trashed(), private.delivery_held(public.client_deliveries), private.files_end_on(uuid), private.files_over(uuid) from public, anon, authenticated;
revoke all on function public.delete_client_files(uuid[]), public.send_delivery(uuid, uuid[]), public.stop_delivery(uuid), public.my_gallery(uuid, uuid), public.files_ending(uuid) from public, anon;
grant execute on function public.delete_client_files(uuid[]), public.send_delivery(uuid, uuid[]), public.stop_delivery(uuid), public.my_gallery(uuid, uuid), public.files_ending(uuid) to authenticated;
revoke all on function public.client_files_to_purge(int), public.client_files_gone(uuid[]), public.files_warnings_due(), public.files_warned(uuid, timestamptz, int) from public, anon, authenticated;
grant execute on function public.client_files_to_purge(int), public.client_files_gone(uuid[]), public.files_warnings_due(), public.files_warned(uuid, timestamptz, int) to service_role;
