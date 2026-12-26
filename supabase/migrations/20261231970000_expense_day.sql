-- "When did you spend it?" (26 Dec 2026). An owner who bought fuel the day before yesterday and adds it
-- today had it counted today: expenses.at was always now(). add_expense() and edit_expense() take the
-- day (WAT): today keeps the time now, an earlier day is noon that day, never ahead and at most a year
-- back. Money, the reports and the statement read expenses.at, so they follow. Changing a cost without
-- moving its day keeps the exact time it had. A regular cost has no day here (it counts from when it's
-- added). The older versions, without a day, stay for code deployed before this.

create function private.spent_at(p_day date) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if p_day is null or p_day = v_today then
    return now();
  end if;
  if p_day > v_today or p_day < v_today - 365 then
    return null;
  end if;
  return (p_day + time '12:00') at time zone 'Africa/Lagos';
end;
$$;
revoke all on function private.spent_at(date) from public, anon, authenticated;

create function public.add_expense(p_business uuid, p_kind text, p_kobo int, p_every text, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz;
begin
  perform private.owner_or_raise(p_business);
  if p_every in ('week', 'month') then
    return public.add_expense(p_business, p_kind, p_kobo, p_every);
  end if;
  v_at := private.spent_at(p_day);
  if coalesce(p_kobo, 0) <= 0 or v_at is null then
    return false;
  end if;
  insert into public.expenses (business_id, kind, kobo, created_by, at) values (p_business, p_kind, least(p_kobo, 1000000000), auth.uid(), v_at);
  return true;
end;
$$;

create function public.edit_expense(p_business uuid, p_expense uuid, p_kind text, p_kobo int, p_day date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz;
begin
  perform private.owner_or_raise(p_business);
  v_at := private.spent_at(p_day);
  if v_at is null and not exists (
    select 1 from public.expenses
    where id = p_expense and business_id = p_business and (at at time zone 'Africa/Lagos')::date = p_day) then
    return false;
  end if;
  if not public.edit_expense(p_business, p_expense, p_kind, p_kobo) then
    return false;
  end if;
  update public.expenses set at = v_at
  where id = p_expense and business_id = p_business and p_day is not null
    and (at at time zone 'Africa/Lagos')::date <> p_day;
  return true;
end;
$$;

revoke all on function public.add_expense(uuid, text, int, text, date), public.edit_expense(uuid, uuid, text, int, date) from public, anon;
grant execute on function public.add_expense(uuid, text, int, text, date), public.edit_expense(uuid, uuid, text, int, date) to authenticated;
