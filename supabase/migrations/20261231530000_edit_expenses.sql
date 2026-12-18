-- Changing something spent (18 Dec 2026): an owner typed ₦240,000 for Products when it was ₦24,000
-- for Transport. Remove and add again lost the day it was spent, so the owner now changes the amount
-- and what it was for in place. The day stays. A regular cost changes for every week or month it's
-- counted (a correction, not a new price from today). Owners only, their own business's rows only.

create function public.edit_expense(p_business uuid, p_expense uuid, p_kind text, p_kobo int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('Products', 'Rent', 'Transport', 'Helper', 'Data', 'Light / fuel', 'Other') then
    raise exception 'Pick what it was for' using errcode = 'check_violation';
  end if;
  if coalesce(p_kobo, 0) <= 0 then
    return false;
  end if;
  update public.expenses set kind = p_kind, kobo = least(p_kobo, 1000000000)
  where id = p_expense and business_id = p_business;
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

create function public.edit_regular_cost(p_business uuid, p_cost uuid, p_kind text, p_kobo int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('Products', 'Rent', 'Transport', 'Helper', 'Data', 'Light / fuel', 'Other') then
    raise exception 'Pick what it was for' using errcode = 'check_violation';
  end if;
  if coalesce(p_kobo, 0) <= 0 then
    return false;
  end if;
  update public.regular_costs set kind = p_kind, kobo = least(p_kobo, 1000000000)
  where id = p_cost and business_id = p_business and ended_at is null;
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

revoke all on function public.edit_expense(uuid, uuid, text, int), public.edit_regular_cost(uuid, uuid, text, int) from public, anon;
grant execute on function public.edit_expense(uuid, uuid, text, int), public.edit_regular_cost(uuid, uuid, text, int) to authenticated;
