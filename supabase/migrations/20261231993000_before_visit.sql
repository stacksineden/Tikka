-- "Before you come" (28 Dec 2026): what a client should do before a service ("Clean, bare face"), one note
-- per service, on their booking pass. Free for every business. Kept by the service's name, not its id:
-- save_services() deletes and re-adds every service on each page save. '' means no note for that service;
-- no row means the owner hasn't said yet, and the client sees nothing (Tikka's ready-made notes are only
-- suggestions until the owner uses them, lib/before-visit.ts).

create table public.before_visit (
  business_id uuid not null references public.businesses (id) on delete cascade,
  service_key text not null check (char_length(service_key) between 1 and 120),
  notes text not null check (char_length(notes) <= 400),
  updated_at timestamptz not null default now(),
  primary key (business_id, service_key)
);
alter table public.before_visit enable row level security;
revoke all on public.before_visit from public, anon, authenticated;

create function public.my_before_visit(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_object_agg(service_key, notes) from public.before_visit where business_id = p_business), '{}'::jsonb);
end;
$$;

-- p_notes: [{service, notes}], several at once for "Use these notes". False: nothing saved.
create function public.save_before_visit(p_business uuid, p_notes jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if jsonb_typeof(p_notes) is distinct from 'array' or jsonb_array_length(p_notes) not between 1 and 100
     or exists (select 1 from jsonb_array_elements(p_notes) x
                where char_length(btrim(coalesce(x ->> 'notes', ''))) > 400
                   or not exists (select 1 from public.business_services s
                                  where s.business_id = p_business and lower(btrim(s.name)) = lower(btrim(x ->> 'service')))) then
    return false;
  end if;
  insert into public.before_visit (business_id, service_key, notes)
  select distinct on (lower(btrim(x ->> 'service'))) p_business, lower(btrim(x ->> 'service')), btrim(coalesce(x ->> 'notes', ''))
  from jsonb_array_elements(p_notes) x
  on conflict (business_id, service_key) do update set notes = excluded.notes, updated_at = now();
  return true;
end;
$$;

-- The client's pass, by its own token. Server only.
create function public.booking_before_visit(p_token text) returns text
language sql stable security definer set search_path = '' as $$
  select v.notes from public.bookings b
  join public.before_visit v on v.business_id = b.business_id and v.service_key = lower(btrim(b.service_name))
  where b.view_token = p_token and b.status = 'booked';
$$;

revoke all on function public.my_before_visit(uuid), public.save_before_visit(uuid, jsonb), public.booking_before_visit(text) from public, anon, authenticated;
grant execute on function public.my_before_visit(uuid), public.save_before_visit(uuid, jsonb) to authenticated;
grant execute on function public.booking_before_visit(text) to service_role;
