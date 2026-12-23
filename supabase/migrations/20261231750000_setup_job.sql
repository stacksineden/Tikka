-- Spark's setup jobs (23 Dec 2026, rules in lib/spark-setup.ts): the assistant offers one setting at a
-- time and saves it in the chat. "Not now" is a job_marks row of the kind 'setup' (ref: the job, like
-- 'offer' or 'aftercare:knotless braids'), so it rests for 2 weeks on every phone.

alter table public.job_marks drop constraint job_marks_kind_check;
alter table public.job_marks add constraint job_marks_kind_check check (kind in ('owed', 'tomorrow', 'quiet', 'status', 'setup'));

create or replace function public.mark_job(p_business uuid, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('owed', 'tomorrow', 'quiet', 'status', 'setup') or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.job_marks (business_id, kind, ref, skipped)
  values (p_business, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, kind, ref) do update set skipped = excluded.skipped, done_at = now();
  return true;
end;
$$;
