-- Setup picks up where the owner left off (14 Dec 2026). A business exists from setup's services
-- screen on, so "has a business" no longer means "finished setup": an owner who logged out or closed
-- the app on photos, hours or "How customers pay you" landed on Today and never saw those steps.
-- businesses.setup_done_at marks the end of setup (the pay step saved); until then the dashboard
-- sends the owner back into setup at the first step they haven't finished.
--
-- Read and written only through setup_done() and finish_setup() (owner only), never in the
-- business select, so code deployed before this migration keeps working (it treats an error as done).

alter table public.businesses add column setup_done_at timestamptz;

-- Every business that exists today counts as set up: nobody already using Tikka is sent back.
update public.businesses set setup_done_at = now() where setup_done_at is null;

create function public.setup_done(p_business uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return (select setup_done_at is not null from public.businesses where id = p_business);
end;
$$;

-- Once: a later call keeps the first moment.
create function public.finish_setup(p_business uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.businesses set setup_done_at = now() where id = p_business and setup_done_at is null;
end;
$$;

revoke all on function public.setup_done(uuid), public.finish_setup(uuid) from public, anon;
grant execute on function public.setup_done(uuid), public.finish_setup(uuid) to authenticated;
