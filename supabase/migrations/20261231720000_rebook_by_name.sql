-- "When are customers due back?" kept by the service's name (22 Dec 2026). save_services() deletes and
-- re-adds every service on each page save, and service_rebook pointed at the service's id with
-- "on delete cascade", so every page save wiped the owner's gaps. Now it's kept by the name
-- (lowercase), like service_aftercare. Rows whose service still exists keep their gap.

alter table public.service_rebook add column service_key text;
update public.service_rebook r set service_key = lower(btrim(s.name)) from public.business_services s where s.id = r.service_id;
delete from public.service_rebook where service_key is null;
-- Two services with the same name: keep one gap.
delete from public.service_rebook a using public.service_rebook b
  where a.business_id = b.business_id and a.service_key = b.service_key and a.service_id > b.service_id;
alter table public.service_rebook drop constraint service_rebook_pkey;
alter table public.service_rebook drop constraint service_rebook_service_id_fkey;
alter table public.service_rebook drop column service_id;
alter table public.service_rebook alter column service_key set not null;
alter table public.service_rebook add constraint service_rebook_key_check check (char_length(service_key) between 1 and 120);
alter table public.service_rebook add primary key (business_id, service_key);

-- Same call as before (the screen passes the service's id); kept against its name.
create or replace function public.set_rebook_days(p_business uuid, p_service uuid, p_days int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  perform private.owner_or_raise(p_business);
  select lower(btrim(s.name)) into k from public.business_services s where s.id = p_service and s.business_id = p_business;
  if k is null or k = '' then
    return false;
  end if;
  if p_days is null then
    delete from public.service_rebook r where r.business_id = p_business and r.service_key = k;
    return true;
  end if;
  if p_days not between 0 and 365 then
    return false;
  end if;
  insert into public.service_rebook (business_id, service_key, days) values (p_business, k, p_days)
  on conflict (business_id, service_key) do update set days = excluded.days;
  return true;
end;
$$;

-- As before; 'rebook' is now by service name (lowercase).
create or replace function public.follow_up_data(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return jsonb_build_object(
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object('phone', m.phone, 'kind', m.kind, 'ref', m.ref, 'skipped', m.skipped, 'at', m.sent_at))
      from public.follow_up_marks m where m.business_id = p_business and m.sent_at > now() - interval '400 days'), '[]'::jsonb),
    'next_visits', coalesce((
      select jsonb_agg(jsonb_build_object('claim_id', c.id, 'phone', c.phone, 'first_name', c.first_name, 'title', d.bounce_back ->> 'title',
               'issued_at', c.claimed_at, 'expires_at', c.expires_at, 'token', c.view_token,
               'booked', exists (select 1 from public.bookings k where k.claim_id = c.id and k.status in ('booked', 'held', 'arrived'))))
      from public.claims c join public.drops d on d.id = c.drop_id
      where d.business_id = p_business and c.kind = 'bounce_back' and c.redeemed_at is null and c.expires_at > now()), '[]'::jsonb),
    'back_offer', (select back_offer from public.follow_up_settings where business_id = p_business),
    'rebook', coalesce((select jsonb_object_agg(r.service_key, r.days) from public.service_rebook r where r.business_id = p_business), '{}'::jsonb),
    'aftercare', coalesce((select jsonb_object_agg(a.service_key, a.tips) from public.service_aftercare a where a.business_id = p_business), '{}'::jsonb));
end;
$$;
