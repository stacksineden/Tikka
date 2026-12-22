-- Aftercare and rebook (22 Dec 2026, Tikka Plus phase 2 step 2, docs/PLUS_PHASES.md; rules in
-- lib/aftercare.ts and lib/follow-up.ts): the morning after a visit, Follow up (and so Things to do)
-- has an "aftercare" row: that service's tips, when they're due back and the booking link, sent from
-- the owner's own WhatsApp.
-- * service_aftercare: the owner's own tips for a service ('' turns tips off for it); no row means
--   Tikka's ready-made tips. Kept by the service's name (lowercase), not its id: save_services()
--   deletes and re-adds every service on each page save. Writing needs Tikka Plus; follow_up_data()
--   returns them.
-- * follow_up_marks takes the kind 'aftercare' (ref: the visit's day).

create table public.service_aftercare (
  business_id uuid not null references public.businesses (id) on delete cascade,
  service_key text not null check (char_length(service_key) between 1 and 120),
  tips text not null check (char_length(tips) <= 500),
  updated_at timestamptz not null default now(),
  primary key (business_id, service_key)
);
alter table public.service_aftercare enable row level security;
revoke all on public.service_aftercare from public, anon, authenticated;

-- p_tips null: back to the ready-made tips; '': no tips for this service. Answers {kind: saved} |
-- {kind: needs_plus | bad | not_found}.
create function public.set_aftercare(p_business uuid, p_service text, p_tips text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t text := btrim(p_tips);
  k text := lower(btrim(coalesce(p_service, '')));
begin
  perform private.owner_or_raise(p_business);
  if not exists (select 1 from public.businesses b where b.id = p_business and b.plus_until > now()) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  if not exists (select 1 from public.business_services s where lower(btrim(s.name)) = k and s.business_id = p_business) then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if p_tips is null then
    delete from public.service_aftercare a where a.business_id = p_business and a.service_key = k;
    return jsonb_build_object('kind', 'saved');
  end if;
  if char_length(t) > 500 then
    return jsonb_build_object('kind', 'bad');
  end if;
  insert into public.service_aftercare (business_id, service_key, tips) values (p_business, k, t)
  on conflict (business_id, service_key) do update set tips = excluded.tips, updated_at = now();
  return jsonb_build_object('kind', 'saved');
end;
$$;

revoke all on function public.set_aftercare(uuid, text, text) from public, anon;
grant execute on function public.set_aftercare(uuid, text, text) to authenticated;

alter table public.follow_up_marks drop constraint follow_up_marks_kind_check;
alter table public.follow_up_marks add constraint follow_up_marks_kind_check
  check (kind in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back', 'aftercare'));

create or replace function public.mark_follow_up(p_business uuid, p_phone text, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_kind not in ('claimed', 'expiring', 'next_visit', 'due', 'friend', 'review', 'back', 'aftercare')
     or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.follow_up_marks (business_id, phone, kind, ref, skipped)
  values (p_business, p_phone, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, phone, kind, ref) do update set skipped = excluded.skipped and public.follow_up_marks.skipped, sent_at = now();
  return true;
end;
$$;

-- As before, plus 'aftercare': the owner's own tips by service name (lowercase).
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
    'rebook', coalesce((select jsonb_object_agg(r.service_id, r.days) from public.service_rebook r where r.business_id = p_business), '{}'::jsonb),
    'aftercare', coalesce((select jsonb_object_agg(a.service_key, a.tips) from public.service_aftercare a where a.business_id = p_business), '{}'::jsonb));
end;
$$;
