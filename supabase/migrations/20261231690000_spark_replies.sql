-- Spark's saved answers (22 Dec 2026, Tikka Plus phase 2, docs/PLUS_PHASES.md): replies the owner keeps
-- for what customers ask most ("How do I book?", "Do you do home service?"), shown in Spark next to the
-- ready ones Tikka writes from their prices and free times. Text only, nothing about a customer. Owners
-- only, through the functions below; up to 20 per business. Writing needs Tikka Plus (Spark is Plus);
-- reading and removing never do, so nothing is lost when Plus ends.

create table public.spark_replies (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 40),
  body text not null check (char_length(body) between 2 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index spark_replies_business on public.spark_replies (business_id, created_at);
alter table public.spark_replies enable row level security;
revoke all on public.spark_replies from public, anon, authenticated;

-- Add (p_id null) or change one. Answers {kind: saved, id} | {kind: needs_plus | too_many | bad | not_found}.
create function public.save_spark_reply(p_business uuid, p_id uuid, p_title text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t text := btrim(coalesce(p_title, ''));
  x text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  perform private.owner_or_raise(p_business);
  if not exists (select 1 from public.businesses b where b.id = p_business and b.plus_until > now()) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  if char_length(t) not between 2 and 40 or char_length(x) not between 2 and 1000 then
    return jsonb_build_object('kind', 'bad');
  end if;
  if p_id is null then
    if (select count(*) from public.spark_replies r where r.business_id = p_business) >= 20 then
      return jsonb_build_object('kind', 'too_many');
    end if;
    insert into public.spark_replies (business_id, title, body) values (p_business, t, x) returning id into v_id;
  else
    update public.spark_replies r set title = t, body = x, updated_at = now()
    where r.id = p_id and r.business_id = p_business returning r.id into v_id;
    if v_id is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
  end if;
  return jsonb_build_object('kind', 'saved', 'id', v_id);
end;
$$;

create function public.remove_spark_reply(p_business uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  delete from public.spark_replies r where r.id = p_id and r.business_id = p_business;
  return found;
end;
$$;

-- Oldest first, so the owner's order stays.
create function public.my_spark_replies(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'body', r.body) order by r.created_at)
    from public.spark_replies r where r.business_id = p_business), '[]'::jsonb);
end;
$$;

revoke all on function public.save_spark_reply(uuid, uuid, text, text), public.remove_spark_reply(uuid, uuid), public.my_spark_replies(uuid) from public, anon;
grant execute on function public.save_spark_reply(uuid, uuid, text, text), public.remove_spark_reply(uuid, uuid), public.my_spark_replies(uuid) to authenticated;
