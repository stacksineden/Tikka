-- Your circle's own link (24 Dec 2026): an owner builds their circle before any job comes. One link per
-- business, usetikka.com/circle/<token>, sent on WhatsApp or to a group; whoever opens it types their
-- name, what they do and their number, and they're in. Nothing about a job, a customer or anyone else
-- in the circle is on it. Being in a circle only means the owner can ask them: every job is still a
-- yes or no from them. The owner sees who joined, can remove anyone, and can swap the link for a new
-- one. Making the link and joining need the owner's Tikka Plus; the people who join never do.

insert into public.reserved_slugs (slug) values ('circle') on conflict do nothing;

alter table public.circle_members add column joined_at timestamptz;  -- Set when they added themselves from the link.

create table public.circle_links (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  token text not null unique check (token ~ '^[a-f0-9]{16}$'),
  created_at timestamptz not null default now()
);
alter table public.circle_links enable row level security;
revoke all on public.circle_links from anon, authenticated;

-- The owner's link, made the first time it's asked for. p_new: swap it, so the old one stops working.
create function public.circle_link(p_business uuid, p_new boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v text;
begin
  perform private.owner_or_raise(p_business);
  if not private.has_plus(p_business) then
    return null;
  end if;
  insert into public.circle_links as l (business_id, token) values (p_business, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(md5(gen_random_uuid()::text), 1, 4))
  on conflict (business_id) do update set
    token = case when coalesce(p_new, false) then excluded.token else l.token end,
    created_at = case when coalesce(p_new, false) then now() else l.created_at end
  returning token into v;
  return v;
end;
$$;

create or replace function public.my_circle(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'does', does, 'phone', phone, 'on_tikka', member_business is not null, 'joined_at', joined_at) order by created_at, id)
                   from public.circle_members where business_id = p_business and removed_at is null), '[]'::jsonb);
end;
$$;

-- What the link shows: whose circle it is, and whether it's open. Server only.
create function public.circle_invite(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', b.slug, 'ref', b.referral_code,
    'open', private.has_plus(b.id) and (select count(*) from public.circle_members m where m.business_id = b.id and m.removed_at is null) < 50)
  from public.circle_links l join public.businesses b on b.id = l.business_id
  where l.token = p_token and not b.suspended;
$$;

-- Joining. A number that's already in gets the same answer as a new one and changes nothing, so the
-- link never says who's in a circle. p_viewer: the signed-in owner's own business (checked by the
-- server), connected only on a new row, never to one that was there.
create function public.join_circle(p_token text, p_name text, p_does text, p_phone text, p_viewer uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 30);
  v_does text := left(regexp_replace(trim(coalesce(p_does, '')), '\s+', ' ', 'g'), 30);
  biz uuid;
  v_id uuid;
begin
  select l.business_id into biz from public.circle_links l join public.businesses b on b.id = l.business_id where l.token = p_token and not b.suspended;
  if biz is null then return jsonb_build_object('kind', 'not_found'); end if;
  if not private.has_plus(biz) then return jsonb_build_object('kind', 'closed'); end if;
  if biz = p_viewer then return jsonb_build_object('kind', 'own'); end if;
  if char_length(v_name) < 2 then return jsonb_build_object('kind', 'bad_name'); end if;
  if char_length(v_does) < 2 then return jsonb_build_object('kind', 'bad_does'); end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then return jsonb_build_object('kind', 'bad_phone'); end if;
  perform 1 from public.businesses where id = biz for update;
  if exists (select 1 from public.circle_members where business_id = biz and phone = p_phone and removed_at is null) then
    return jsonb_build_object('kind', 'joined');
  end if;
  if (select count(*) from public.circle_members where business_id = biz and removed_at is null) >= 50 then
    return jsonb_build_object('kind', 'closed');
  end if;
  insert into public.circle_members (business_id, name, does, phone, member_business, joined_at)
  values (biz, v_name, v_does, p_phone, (select id from public.businesses where id = p_viewer and not suspended and not is_demo), now())
  returning id into v_id;
  return jsonb_build_object('kind', 'joined', 'id', v_id);
end;
$$;

-- "Ada joined your circle": the owner's phones. Never the number. Server only.
create function public.circle_joined_alert(p_member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('business_name', b.name, 'name', c.name, 'does', c.does,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
      where s.business_id = b.id), '[]'::jsonb))
  from public.circle_members c join public.businesses b on b.id = c.business_id
  where c.id = p_member and c.joined_at is not null and c.removed_at is null;
$$;

revoke all on function public.circle_link(uuid, boolean) from public, anon;
grant execute on function public.circle_link(uuid, boolean) to authenticated;
revoke all on function public.circle_invite(text), public.join_circle(text, text, text, text, uuid), public.circle_joined_alert(uuid) from public, anon, authenticated;
grant execute on function public.circle_invite(text), public.join_circle(text, text, text, text, uuid), public.circle_joined_alert(uuid) to service_role;
