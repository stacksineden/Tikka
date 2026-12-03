-- The fee switch in /admin → Money said "Couldn't save": admin_set_customer_fee() updated
-- customer_fee_switch without a WHERE clause, which Supabase's API refuses (pg-safeupdate on the
-- authenticator role: "UPDATE requires a WHERE clause"). Same function, with the one row named.
create or replace function public.admin_set_customer_fee(p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  update public.customer_fee_switch
  set on_from = case when p_on then coalesce(on_from, now()) end, changed_by = auth.uid(), changed_at = now()
  where id;
  return public.customer_fee_state();
end;
$$;
