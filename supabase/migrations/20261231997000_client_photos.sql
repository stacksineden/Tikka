-- A client's own picture and their photos for a birthday message (28 Dec 2026, docs/FILE_DELIVERY.md).
-- client_files.face: the one photo the owner picked as this client's picture (one per WhatsApp number).
-- It sits on the file, so nothing else holds the number: a deleted file or booking takes it along.
-- Owner only everywhere: photos belong to a client, and the number says which.

alter table public.client_files add column face boolean not null default false;
create index client_files_face on public.client_files (business_id) where face;

-- A photo that can be shown: up, with its small picture, not deleted, its folder still held.
create function private.photo_shown(f public.client_files, d public.client_deliveries) returns boolean
language sql stable set search_path = '' as $$
  select f.kind = 'photo' and f.preview and f.done_at is not null and f.removed_at is null and private.delivery_held(d);
$$;

-- "Use as their picture", or take it off. False when it isn't the owner's photo of someone with a number.
create function public.set_client_photo(p_file uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_business uuid; v_phone text;
begin
  select d.business_id, k.phone into v_business, v_phone
  from public.client_files f join public.client_deliveries d on d.id = f.delivery_id join public.bookings k on k.id = d.booking_id
  where f.id = p_file and private.is_owner(d.business_id) and private.photo_shown(f, d) and k.phone is not null;
  if v_business is null then return false; end if;
  -- One at a time per business, so two taps can't leave two.
  perform 1 from public.businesses where id = v_business for update;
  update public.client_files f set face = (f.id = p_file and p_on)
  from public.client_deliveries d join public.bookings k on k.id = d.booking_id
  where d.id = f.delivery_id and d.business_id = v_business and k.phone = v_phone and (f.face or f.id = p_file);
  return true;
end;
$$;

-- Every client's picture: {"+234…": file id}.
create function public.client_photos(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_object_agg(k.phone, f.id)
    from public.client_files f join public.client_deliveries d on d.id = f.delivery_id join public.bookings k on k.id = d.booking_id
    where f.business_id = p_business and f.face and k.phone is not null and private.photo_shown(f, d)), '{}'::jsonb);
end;
$$;

-- These clients' photos, newest visit first, at most 24 each: {"+234…": [{id, at, service}]}.
create function public.client_looks(p_business uuid, p_phones text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_object_agg(x.phone, x.looks) from (
    select r.phone, jsonb_agg(jsonb_build_object('id', r.id, 'at', r.starts_at, 'service', r.service_name) order by r.n) as looks
    from (select k.phone, f.id, k.starts_at, k.service_name, row_number() over (partition by k.phone order by k.starts_at desc, f.created_at, f.id) as n
      from public.client_files f join public.client_deliveries d on d.id = f.delivery_id join public.bookings k on k.id = d.booking_id
      where f.business_id = p_business and k.phone = any (p_phones[1:200]) and private.photo_shown(f, d)) r
    where r.n <= 24 group by r.phone) x), '{}'::jsonb);
end;
$$;

revoke all on function private.photo_shown(public.client_files, public.client_deliveries) from public, anon, authenticated;
revoke all on function public.set_client_photo(uuid, boolean), public.client_photos(uuid), public.client_looks(uuid, text[]) from public, anon;
grant execute on function public.set_client_photo(uuid, boolean), public.client_photos(uuid), public.client_looks(uuid, text[]) to authenticated;
