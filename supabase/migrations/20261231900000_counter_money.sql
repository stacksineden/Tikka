-- The business statement day by day (24 Dec 2026, docs/PLUS_PHASES.md phase 4): what was typed at the
-- counter for a used Tikka and isn't on a booking, a sale or a payment link, so the statement holds
-- every payment once (claims.bill_amount_kobo is already only that part, 20261231890000_counted_once.sql).
-- Owners only; a first name, a day and an amount, never the number.
create function public.counter_money(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees the money' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('at', c.redeemed_at, 'kobo', c.bill_amount_kobo, 'name', c.first_name) order by c.redeemed_at)
    from public.claims c join public.drops d on d.id = c.drop_id
    where d.business_id = p_business and c.redeemed_at >= now() - interval '400 days' and c.bill_amount_kobo > 0), '[]'::jsonb);
end;
$$;
revoke all on function public.counter_money(uuid) from public, anon;
grant execute on function public.counter_money(uuid) to authenticated;
