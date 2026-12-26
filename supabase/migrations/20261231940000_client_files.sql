-- Sending finished photos and videos to a customer (26 Dec 2026, Tikka Plus, docs/FILE_DELIVERY.md; pure
-- rules in lib/client-files.ts). From a booking only: the owner uploads the files (straight to Cloudflare
-- R2, never through here), sends one link, usetikka.com/f/<token>, and the customer saves them. Files are
-- kept until the end of the 14th day (WAT) after sending, then deleted; the link stops at that moment.
-- * client_deliveries: one per sending. Not sent within 7 days: thrown away.
-- * client_files: what's in it. A file counts only once the server has seen it whole in storage.
-- Starting needs Tikka Plus; links already sent keep working when it ends. 100 GB a calendar month (WAT).
-- The customer's page never has their number or the booking's money.

create table public.client_deliveries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  -- Forgetting a person deletes their bookings: the link then stops and the files go (trigger below).
  booking_id uuid references public.bookings (id) on delete set null,
  token text not null unique check (token ~ '^[a-f0-9]{24}$'),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  ends_at timestamptz,
  downloaded_at timestamptz,
  deleted_at timestamptz,
  -- The files are gone from storage.
  purged_at timestamptz,
  -- "Your files for Ada go in 2 days" went to the owner's phone.
  warned_at timestamptz,
  check ((sent_at is null) = (ends_at is null))
);
create index client_deliveries_booking on public.client_deliveries (booking_id);
create index client_deliveries_business on public.client_deliveries (business_id, created_at);
create index client_deliveries_unpurged on public.client_deliveries (created_at) where purged_at is null;

create table public.client_files (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.client_deliveries (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  kind text not null check (kind in ('photo', 'video')),
  mime text not null check (char_length(mime) between 1 and 80),
  bytes bigint not null check (bytes between 1 and 50000000000),
  -- The phone's own name for the file, so picking it again carries on instead of starting over.
  fingerprint text not null check (char_length(fingerprint) between 1 and 300),
  upload_id text check (char_length(upload_id) <= 2000),
  preview boolean not null default false,
  done_at timestamptz,
  saved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (delivery_id, fingerprint)
);
create index client_files_month on public.client_files (business_id, created_at);

alter table public.client_deliveries enable row level security;
alter table public.client_files enable row level security;
revoke all on public.client_deliveries, public.client_files from public, anon, authenticated;

create function private.delivery_live(d public.client_deliveries) returns boolean
language sql stable set search_path = '' as $$
  select d.booking_id is not null and d.sent_at is not null and d.deleted_at is null and d.ends_at > now();
$$;

-- What a business has put in this calendar month (WAT), deleted ones included.
create function private.files_used(p_business uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(bytes), 0)::bigint from public.client_files
  where business_id = p_business and created_at >= date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
$$;

create function private.delivery_booking_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.booking_id is null and old.booking_id is not null then
    new.deleted_at := coalesce(new.deleted_at, now());
  end if;
  return new;
end;
$$;
create trigger delivery_booking_gone before update of booking_id on public.client_deliveries
  for each row execute function private.delivery_booking_gone();

create function private.delivery_json(d public.client_deliveries) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'booking_id', d.booking_id, 'token', d.token, 'created_at', d.created_at, 'sent_at', d.sent_at, 'ends_at', d.ends_at,
    'downloaded_at', d.downloaded_at, 'deleted_at', d.deleted_at,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'mime', f.mime, 'bytes', f.bytes, 'preview', f.preview,
                          'done', f.done_at is not null, 'fingerprint', f.fingerprint) order by f.created_at, f.id)
                       from public.client_files f where f.delivery_id = d.id), '[]'::jsonb));
$$;

-- The one being put together for a booking, made the first time. {kind: open, delivery, used} |
-- needs_plus | not_found | cancelled | sent (a link is still working: delete it first).
create function public.open_delivery(p_business uuid, p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.bookings%rowtype;
  d public.client_deliveries%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into k from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  select * into d from public.client_deliveries x where x.booking_id = p_booking and private.delivery_live(x) limit 1;
  if found then return jsonb_build_object('kind', 'sent', 'delivery', private.delivery_json(d)); end if;
  if k.status not in ('booked', 'arrived') then return jsonb_build_object('kind', 'cancelled'); end if;
  if not private.has_plus(p_business) then return jsonb_build_object('kind', 'needs_plus'); end if;
  select * into d from public.client_deliveries x
    where x.booking_id = p_booking and x.sent_at is null and x.deleted_at is null and x.created_at > now() - interval '7 days' order by x.created_at desc limit 1;
  if not found then
    insert into public.client_deliveries (business_id, booking_id, token)
    values (p_business, p_booking, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(md5(gen_random_uuid()::text || random()::text), 1, 12))
    returning * into d;
  end if;
  return jsonb_build_object('kind', 'open', 'delivery', private.delivery_json(d), 'used', private.files_used(p_business));
end;
$$;

-- A file about to be uploaded. The same file again (by fingerprint) answers the row it already has.
-- {kind: added, id, done, upload_id} | too_big (this month's room) | too_many | bad | not_found | needs_plus.
create function public.add_client_file(p_delivery uuid, p_name text, p_kind text, p_mime text, p_bytes bigint, p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_deliveries%rowtype;
  f public.client_files%rowtype;
begin
  select * into d from public.client_deliveries where id = p_delivery;
  if not found or not private.is_owner(d.business_id) then return jsonb_build_object('kind', 'not_found'); end if;
  -- One at a time per business, so two uploads can't both take the last of the month.
  perform 1 from public.businesses where id = d.business_id for update;
  select * into d from public.client_deliveries where id = p_delivery;
  if d.booking_id is null or d.sent_at is not null or d.deleted_at is not null or d.created_at < now() - interval '7 days' then return jsonb_build_object('kind', 'not_found'); end if;
  select * into f from public.client_files where delivery_id = d.id and fingerprint = p_fingerprint;
  if found then
    return jsonb_build_object('kind', 'added', 'id', f.id, 'done', f.done_at is not null, 'upload_id', f.upload_id);
  end if;
  if not private.has_plus(d.business_id) then return jsonb_build_object('kind', 'needs_plus'); end if;
  if p_kind is null or p_kind not in ('photo', 'video') or p_mime is null or p_mime !~ '^(image|video)/[a-z0-9.+-]{1,60}$' or p_mime = 'image/svg+xml'
     or p_bytes is null or p_bytes not between 1 and 50000000000 or char_length(coalesce(p_fingerprint, '')) not between 1 and 300 or btrim(coalesce(p_name, '')) = '' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if (select count(*) from public.client_files where delivery_id = d.id) >= 500 then return jsonb_build_object('kind', 'too_many'); end if;
  if private.files_used(d.business_id) + p_bytes > 100000000000 then return jsonb_build_object('kind', 'too_big'); end if;
  insert into public.client_files (delivery_id, business_id, name, kind, mime, bytes, fingerprint)
  values (d.id, d.business_id, left(btrim(p_name), 120), p_kind, p_mime, p_bytes, p_fingerprint) returning * into f;
  return jsonb_build_object('kind', 'added', 'id', f.id, 'done', false, 'upload_id', null);
end;
$$;

-- One of the owner's own files that isn't sent yet, for the server to sign its pieces.
create function public.my_client_file(p_file uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'delivery_id', d.id, 'business_id', d.business_id, 'bytes', f.bytes, 'mime', f.mime, 'upload_id', f.upload_id, 'done', f.done_at is not null)
  from public.client_files f join public.client_deliveries d on d.id = f.delivery_id
  where f.id = p_file and d.sent_at is null and d.deleted_at is null and private.is_owner(d.business_id);
$$;

-- Server only: the upload's id at storage (kept the first time), and "it's all there", which the
-- server says only after storage gives the size it promised.
create function public.client_file_uploading(p_file uuid, p_upload_id text) returns text
language sql security definer set search_path = '' as $$
  update public.client_files set upload_id = coalesce(upload_id, p_upload_id) where id = p_file and done_at is null returning upload_id;
$$;
create function public.client_file_done(p_file uuid, p_bytes bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.client_files set done_at = coalesce(done_at, now()), upload_id = null where id = p_file and bytes = p_bytes;
  return found;
end;
$$;
create function public.client_file_previewed(p_file uuid) returns void
language sql security definer set search_path = '' as $$
  update public.client_files set preview = true where id = p_file;
$$;

-- Taken out before sending: it gives its room back.
create function public.remove_client_file(p_file uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.client_files f using public.client_deliveries d
  where f.id = p_file and d.id = f.delivery_id and d.sent_at is null and private.is_owner(d.business_id);
  return found;
end;
$$;

-- Send: every file must be there. Kept to the end of the 14th day after today, WAT.
create function public.send_delivery(p_delivery uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_deliveries%rowtype;
begin
  select * into d from public.client_deliveries where id = p_delivery for update;
  if not found or not private.is_owner(d.business_id) or d.booking_id is null or d.deleted_at is not null then return jsonb_build_object('kind', 'not_found'); end if;
  if d.sent_at is null then
    if d.created_at < now() - interval '7 days' then return jsonb_build_object('kind', 'not_found'); end if;
    if not exists (select 1 from public.client_files where delivery_id = d.id) then return jsonb_build_object('kind', 'empty'); end if;
    if exists (select 1 from public.client_files where delivery_id = d.id and done_at is null) then return jsonb_build_object('kind', 'uploading'); end if;
    update public.client_deliveries set sent_at = now(),
      ends_at = (date_trunc('day', now() at time zone 'Africa/Lagos') + interval '15 days') at time zone 'Africa/Lagos'
    where id = d.id returning * into d;
  end if;
  return jsonb_build_object('kind', 'sent', 'delivery', private.delivery_json(d));
end;
$$;

create function public.delete_delivery(p_delivery uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.client_deliveries d set deleted_at = coalesce(d.deleted_at, now()) where d.id = p_delivery and private.is_owner(d.business_id);
  return found;
end;
$$;

-- The latest for each booking, for Calendar.
create function public.my_deliveries(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_agg(private.delivery_json(x)) from (
    select distinct on (d.booking_id) d.* from public.client_deliveries d
    where d.business_id = p_business and d.booking_id is not null and d.created_at > now() - interval '60 days'
      and (d.sent_at is not null or (d.deleted_at is null and d.created_at > now() - interval '7 days' and exists (select 1 from public.client_files f where f.delivery_id = d.id)))
    order by d.booking_id, d.created_at desc) x), '[]'::jsonb);
end;
$$;

-- The customer's page. Never the number, the price or another booking. Files only while it works.
create function public.delivery_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', b.slug, 'name', k.first_name, 'what', k.service_name, 'pass', k.view_token, 'arrived', k.status = 'arrived',
    'live', private.delivery_live(d), 'sent_at', d.sent_at, 'ends_at', d.ends_at,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'mime', f.mime, 'bytes', f.bytes, 'preview', f.preview, 'saved', f.saved_at is not null) order by f.created_at, f.id)
                       from public.client_files f where f.delivery_id = d.id and private.delivery_live(d)), '[]'::jsonb))
  from public.client_deliveries d join public.businesses b on b.id = d.business_id left join public.bookings k on k.id = d.booking_id
  where d.token = p_token and d.sent_at is not null and not b.suspended;
$$;

-- One file of a working link; p_save also records that they've saved it. Null when the link has ended.
create function public.delivery_file(p_token text, p_file uuid, p_save boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  select jsonb_build_object('delivery_id', d.id, 'business_id', d.business_id, 'name', f.name, 'mime', f.mime, 'preview', f.preview, 'ends_at', d.ends_at) into r
  from public.client_deliveries d join public.client_files f on f.delivery_id = d.id join public.businesses b on b.id = d.business_id
  where d.token = p_token and f.id = p_file and private.delivery_live(d) and not b.suspended;
  if r is not null and p_save then
    update public.client_files set saved_at = coalesce(saved_at, now()) where id = p_file;
    update public.client_deliveries set downloaded_at = coalesce(downloaded_at, now()) where id = (r ->> 'delivery_id')::uuid;
  end if;
  return r;
end;
$$;

-- What storage should lose now: ended, deleted, or never sent within 7 days. Server only.
create function public.deliveries_to_purge(p_limit int default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'business_id', x.business_id)), '[]'::jsonb) from (
    select d.id, d.business_id from public.client_deliveries d
    where d.purged_at is null and (d.deleted_at is not null or d.booking_id is null or d.ends_at <= now() or (d.sent_at is null and d.created_at < now() - interval '7 days'))
    order by d.created_at limit greatest(1, least(p_limit, 500))) x;
$$;
create function public.delivery_purged(p_delivery uuid) returns void
language sql security definer set search_path = '' as $$
  update public.client_deliveries set purged_at = now() where id = p_delivery and purged_at is null;
$$;
-- The rows themselves go after 60 days (the month's use is counted by then).
create function public.purge_delivery_rows() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.client_deliveries where purged_at is not null and created_at < now() - interval '60 days';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Links with 2 days or fewer left that nobody has saved from: the owners' phones, first names only,
-- once each. Server only.
create function public.delivery_warnings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', k.first_name, 'business_name', b.name, 'sent_at', d.sent_at,
    'subscriptions', (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner' where s.business_id = b.id))), '[]'::jsonb)
  from public.client_deliveries d join public.businesses b on b.id = d.business_id join public.bookings k on k.id = d.booking_id
  where private.delivery_live(d) and d.downloaded_at is null and d.warned_at is null and d.ends_at <= now() + interval '3 days' and not b.suspended and not b.is_demo
    and exists (select 1 from public.push_subscriptions s where s.business_id = b.id);
$$;
create function public.delivery_warned(p_delivery uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.client_deliveries set warned_at = now() where id = p_delivery and warned_at is null;
  return found;
end;
$$;

revoke all on function private.delivery_live(public.client_deliveries), private.files_used(uuid), private.delivery_booking_gone(), private.delivery_json(public.client_deliveries) from public, anon, authenticated;
revoke all on function public.open_delivery(uuid, uuid), public.add_client_file(uuid, text, text, text, bigint, text), public.my_client_file(uuid), public.remove_client_file(uuid),
  public.send_delivery(uuid), public.delete_delivery(uuid), public.my_deliveries(uuid) from public, anon;
grant execute on function public.open_delivery(uuid, uuid), public.add_client_file(uuid, text, text, text, bigint, text), public.my_client_file(uuid), public.remove_client_file(uuid),
  public.send_delivery(uuid), public.delete_delivery(uuid), public.my_deliveries(uuid) to authenticated;
revoke all on function public.client_file_uploading(uuid, text), public.client_file_done(uuid, bigint), public.client_file_previewed(uuid), public.delivery_page(text), public.delivery_file(text, uuid, boolean),
  public.deliveries_to_purge(int), public.delivery_purged(uuid), public.purge_delivery_rows(), public.delivery_warnings(), public.delivery_warned(uuid) from public, anon, authenticated;
grant execute on function public.client_file_uploading(uuid, text), public.client_file_done(uuid, bigint), public.client_file_previewed(uuid), public.delivery_page(text), public.delivery_file(text, uuid, boolean),
  public.deliveries_to_purge(int), public.delivery_purged(uuid), public.purge_delivery_rows(), public.delivery_warnings(), public.delivery_warned(uuid) to service_role;
