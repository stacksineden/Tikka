-- CAC papers, added later (docs/DIRECT_TRANSFERS.md §12): setup sends the ID on its own, and an
-- owner who is registered adds the BN or RC number and certificate afterwards in Get paid. Adding
-- them never sends the ID back for review: an approved business stays approved, one waiting keeps
-- waiting (Tikka sees the papers in the review). Only while the ID check says "not registered";
-- changing papers already sent goes through Tikka. Owner only; the certificate must be the owner's
-- own upload in the private kyc bucket, as in submit_kyc().

alter table public.business_kyc add column cac_added_at timestamptz,
  add column cac_seen_at timestamptz;

create function public.add_cac_papers(p_business uuid, p_registered text, p_cac_number text, p_cac_photo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (select auth.uid())::text;
  k public.business_kyc%rowtype;
  num text;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner adds the business''s papers' using errcode = 'insufficient_privilege';
  end if;
  select * into k from public.business_kyc where business_id = p_business for update;
  if not found or k.status = 'again' then return jsonb_build_object('kind', 'no_id'); end if;
  if k.registered <> 'no' then return jsonb_build_object('kind', 'already_added'); end if;
  if p_registered not in ('bn', 'rc') then return jsonb_build_object('kind', 'bad'); end if;
  -- "BN 1234567" / "RC 1234567": the letters optional, 4 to 10 digits (lib/kyc.ts cacNumber()).
  num := upper(regexp_replace(trim(coalesce(p_cac_number, '')), '\s+', ' ', 'g'));
  if num !~ '^((BN|RC) ?)?[0-9]{4,10}$' or (num ~ '^(BN|RC)' and left(num, 2) <> upper(p_registered)) then
    return jsonb_build_object('kind', 'bad_number');
  end if;
  num := upper(p_registered) || ' ' || regexp_replace(num, '[^0-9]', '', 'g');
  if p_cac_photo is null or split_part(p_cac_photo, '/', 1) <> me or p_cac_photo !~ '^[0-9a-f-]{36}/kyc/[A-Za-z0-9._-]+$'
     or not exists (select 1 from storage.objects where bucket_id = 'kyc' and name = p_cac_photo) then
    return jsonb_build_object('kind', 'missing_file');
  end if;
  update public.business_kyc
     set registered = p_registered, cac_number = num, cac_photo_path = p_cac_photo, cac_added_at = now()
   where business_id = p_business;
  return jsonb_build_object('kind', 'added', 'number', num);
end;
$$;

-- Papers added after the ID was approved never reach the review queue, so Tikka admin sees them
-- in To review until "Looked at" (papers added while waiting show in the ID review itself).
create function public.admin_cac_added() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.is_admin() then coalesce(jsonb_agg(jsonb_build_object(
      'business_id', z.id, 'name', z.name, 'slug', z.slug, 'registered', k.registered, 'cac_number', k.cac_number,
      'cac_photo', k.cac_photo_path, 'id_name', k.id_name, 'added_at', k.cac_added_at)
      order by k.cac_added_at), '[]'::jsonb) end
  from public.business_kyc k
  join public.businesses z on z.id = k.business_id
  where k.status = 'approved' and k.cac_added_at is not null and k.registered <> 'no'
    and (k.cac_seen_at is null or k.cac_seen_at < k.cac_added_at)
    and (k.reviewed_at is null or k.reviewed_at < k.cac_added_at);
$$;

create function public.admin_cac_seen(p_business uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  update public.business_kyc set cac_seen_at = now() where business_id = p_business and cac_added_at is not null;
  return case when found then 'seen' else 'not_found' end;
end;
$$;

revoke all on function public.add_cac_papers(uuid, text, text, text), public.admin_cac_added(), public.admin_cac_seen(uuid) from public, anon;
grant execute on function public.add_cac_papers(uuid, text, text, text), public.admin_cac_added(), public.admin_cac_seen(uuid) to authenticated;
