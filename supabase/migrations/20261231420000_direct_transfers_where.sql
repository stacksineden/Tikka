-- The Direct transfers switch in /admin → Money said "Couldn't save": admin_set_direct_transfers()
-- updated app_switches without a WHERE clause, which Supabase's API refuses (pg-safeupdate, as in
-- 20261229130000_fee_switch_where.sql). Same function, with the one row named.
create or replace function public.admin_set_direct_transfers(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  update public.app_switches set direct_transfers = coalesce(p_on, false), changed_by = auth.uid(), changed_at = now() where id;
end;
$$;
