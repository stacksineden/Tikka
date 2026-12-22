-- The status calendar (23 Dec 2026, Tikka Plus phase 2 step 4; rules in lib/status-calendar.ts):
-- Things to do has "Today's status is ready" for owners with Tikka Plus. Sharing it (or Already
-- done) records it in job_marks with the kind 'status' (ref: the day), so it leaves the list.

alter table public.job_marks drop constraint job_marks_kind_check;
alter table public.job_marks add constraint job_marks_kind_check check (kind in ('owed', 'tomorrow', 'quiet', 'status'));

create or replace function public.mark_job(p_business uuid, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('owed', 'tomorrow', 'quiet', 'status') or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.job_marks (business_id, kind, ref, skipped)
  values (p_business, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, kind, ref) do update set skipped = excluded.skipped, done_at = now();
  return true;
end;
$$;
