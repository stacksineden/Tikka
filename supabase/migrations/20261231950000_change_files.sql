-- Changing the files on a link that's already sent (26 Dec 2026, docs/FILE_DELIVERY.md): same link, same
-- last day. A file taken out is gone from the link at once; an added one shows once it's all there.
-- * client_files.removed_at: taken out after sending. The row stays so its size still counts in the
--   month (it was sent), but nothing shows it again.
-- * client_deliveries.changed_at: something was added after sending, so "has downloaded" starts again.
-- remove_client_file() stays for the version of Tikka that's live while this goes out; the new one is
-- take_out_client_file(), which never leaves a sent link empty.

alter table public.client_files add column removed_at timestamptz;
alter table public.client_deliveries add column changed_at timestamptz;

create or replace function private.delivery_json(d public.client_deliveries) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'booking_id', d.booking_id, 'token', d.token, 'created_at', d.created_at, 'sent_at', d.sent_at, 'ends_at', d.ends_at,
    'downloaded_at', d.downloaded_at, 'deleted_at', d.deleted_at, 'changed_at', d.changed_at,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'mime', f.mime, 'bytes', f.bytes, 'preview', f.preview,
                          'done', f.done_at is not null, 'fingerprint', f.fingerprint) order by f.created_at, f.id)
                       from public.client_files f where f.delivery_id = d.id and f.removed_at is null), '[]'::jsonb));
$$;

-- A link that's working answers {kind: sent, delivery, used}, to change its files.
create or replace function public.open_delivery(p_business uuid, p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.bookings%rowtype;
  d public.client_deliveries%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into k from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  select * into d from public.client_deliveries x where x.booking_id = p_booking and private.delivery_live(x) limit 1;
  if found then return jsonb_build_object('kind', 'sent', 'delivery', private.delivery_json(d), 'used', private.files_used(p_business)); end if;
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

-- Into one being put together, or a link that's working.
create or replace function public.add_client_file(p_delivery uuid, p_name text, p_kind text, p_mime text, p_bytes bigint, p_fingerprint text) returns jsonb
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
  if d.booking_id is null or d.deleted_at is not null or (d.sent_at is null and d.created_at < now() - interval '7 days') or (d.sent_at is not null and not private.delivery_live(d)) then return jsonb_build_object('kind', 'not_found'); end if;
  select * into f from public.client_files where delivery_id = d.id and fingerprint = p_fingerprint;
  if found then
    return jsonb_build_object('kind', 'added', 'id', f.id, 'done', f.done_at is not null, 'upload_id', f.upload_id);
  end if;
  if not private.has_plus(d.business_id) then return jsonb_build_object('kind', 'needs_plus'); end if;
  if p_kind is null or p_kind not in ('photo', 'video') or p_mime is null or p_mime !~ '^(image|video)/[a-z0-9.+-]{1,60}$' or p_mime = 'image/svg+xml'
     or p_bytes is null or p_bytes not between 1 and 50000000000 or char_length(coalesce(p_fingerprint, '')) not between 1 and 300 or btrim(coalesce(p_name, '')) = '' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if (select count(*) from public.client_files where delivery_id = d.id and removed_at is null) >= 500 then return jsonb_build_object('kind', 'too_many'); end if;
  if private.files_used(d.business_id) + p_bytes > 100000000000 then return jsonb_build_object('kind', 'too_big'); end if;
  insert into public.client_files (delivery_id, business_id, name, kind, mime, bytes, fingerprint)
  values (d.id, d.business_id, left(btrim(p_name), 120), p_kind, p_mime, p_bytes, p_fingerprint) returning * into f;
  return jsonb_build_object('kind', 'added', 'id', f.id, 'done', false, 'upload_id', null);
end;
$$;

create or replace function public.my_client_file(p_file uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'delivery_id', d.id, 'business_id', d.business_id, 'bytes', f.bytes, 'mime', f.mime, 'upload_id', f.upload_id, 'done', f.done_at is not null)
  from public.client_files f join public.client_deliveries d on d.id = f.delivery_id
  where f.id = p_file and f.removed_at is null and d.deleted_at is null and (d.sent_at is null or private.delivery_live(d)) and private.is_owner(d.business_id);
$$;

-- All there. On a sent link that's news: the customer hasn't saved this one, and the owner can be
-- reminded again.
create or replace function public.client_file_done(p_file uuid, p_bytes bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  f public.client_files%rowtype;
begin
  select * into f from public.client_files where id = p_file and bytes = p_bytes and removed_at is null for update;
  if not found then return false; end if;
  if f.done_at is null then
    update public.client_files set done_at = now(), upload_id = null where id = p_file;
    update public.client_deliveries set changed_at = now(), downloaded_at = null, warned_at = null where id = f.delivery_id and sent_at is not null;
  end if;
  return true;
end;
$$;

-- Takes a file out, before or after sending. {kind: removed, delivery_id, business_id} (the server then
-- deletes it from storage) | last (a sent link keeps at least one file: add the right one first, or
-- delete them all) | not_found.
create function public.take_out_client_file(p_file uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f public.client_files%rowtype;
  d public.client_deliveries%rowtype;
begin
  select x.* into d from public.client_deliveries x join public.client_files y on y.delivery_id = x.id where y.id = p_file and y.removed_at is null for update of x;
  if not found or not private.is_owner(d.business_id) or (d.sent_at is not null and not private.delivery_live(d)) then
    return jsonb_build_object('kind', 'not_found');
  end if;
  -- Again now that it's this one's turn: two taps can't both take the last two.
  select * into f from public.client_files where id = p_file and removed_at is null;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  if d.sent_at is null or f.done_at is null then
    delete from public.client_files where id = f.id;
  else
    if not exists (select 1 from public.client_files o where o.delivery_id = d.id and o.id <> f.id and o.done_at is not null and o.removed_at is null) then
      return jsonb_build_object('kind', 'last');
    end if;
    -- Its mark is let go, so the same file can be added again.
    update public.client_files set removed_at = now(), fingerprint = 'removed:' || id where id = f.id;
  end if;
  return jsonb_build_object('kind', 'removed', 'delivery_id', d.id, 'business_id', d.business_id);
end;
$$;
revoke all on function public.take_out_client_file(uuid) from public, anon;
grant execute on function public.take_out_client_file(uuid) to authenticated;

-- The customer only ever sees files that are all there and still in.
create or replace function public.delivery_page(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', b.slug, 'name', k.first_name, 'what', k.service_name, 'pass', k.view_token, 'arrived', k.status = 'arrived',
    'live', private.delivery_live(d), 'sent_at', d.sent_at, 'ends_at', d.ends_at,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'mime', f.mime, 'bytes', f.bytes, 'preview', f.preview, 'saved', f.saved_at is not null) order by f.created_at, f.id)
                       from public.client_files f where f.delivery_id = d.id and f.done_at is not null and f.removed_at is null and private.delivery_live(d)), '[]'::jsonb))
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
  where d.token = p_token and f.id = p_file and f.done_at is not null and f.removed_at is null and private.delivery_live(d) and not b.suspended;
  if r is not null and p_save then
    update public.client_files set saved_at = coalesce(saved_at, now()) where id = p_file;
    update public.client_deliveries set downloaded_at = coalesce(downloaded_at, now()) where id = (r ->> 'delivery_id')::uuid;
  end if;
  return r;
end;
$$;
