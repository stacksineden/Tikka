-- Things to do (19 Dec 2026, docs/PLAN_2027.md: Tikka as a business manager, Spark later): Today's one
-- list of jobs, worked out each time by lib/jobs.ts. Follow up's jobs keep their own marks
-- (follow_up_marks); the jobs new here record "done" or "skip" in job_marks:
-- * owed: a balance from an earlier day (ref: the sale), back on the list 3 days after a reminder;
-- * tomorrow: tomorrow's appointment to remind (ref: the booking);
-- * quiet: nothing booked tomorrow, share your page (ref: the day).
-- Refs are ids and days, never a phone number, so forgetting a person needs nothing here. Owners only.

create table public.job_marks (
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('owed', 'tomorrow', 'quiet')),
  ref text not null check (char_length(ref) between 1 and 80),
  skipped boolean not null default false,
  done_at timestamptz not null default now(),
  primary key (business_id, kind, ref)
);
create index job_marks_recent on public.job_marks (business_id, done_at);
alter table public.job_marks enable row level security;
revoke all on public.job_marks from public, anon, authenticated;

-- Done (sent) or skipped; marking again moves its date on.
create function public.mark_job(p_business uuid, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('owed', 'tomorrow', 'quiet') or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.job_marks (business_id, kind, ref, skipped)
  values (p_business, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, kind, ref) do update set skipped = excluded.skipped, done_at = now();
  return true;
end;
$$;

-- Undo: it comes back on the list.
create function public.unmark_job(p_business uuid, p_kind text, p_ref text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  delete from public.job_marks where business_id = p_business and kind = p_kind and ref = p_ref;
  return found;
end;
$$;

-- The last 30 days' marks.
create function public.job_marks(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_agg(jsonb_build_object('kind', m.kind, 'ref', m.ref, 'skipped', m.skipped, 'at', m.done_at))
    from public.job_marks m where m.business_id = p_business and m.done_at > now() - interval '30 days'), '[]'::jsonb);
end;
$$;

revoke all on function public.mark_job(uuid, text, text, boolean), public.unmark_job(uuid, text, text), public.job_marks(uuid) from public, anon;
grant execute on function public.mark_job(uuid, text, text, boolean), public.unmark_job(uuid, text, text), public.job_marks(uuid) to authenticated;
