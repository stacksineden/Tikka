-- Birthday rewards on the day only (28 Dec 2026, asked for by a business): the owner can make the
-- birthday reward good on the birthday itself and no other day (days = 0), next to 3, 7 and 14 days
-- either side (20261231980000_birthdays.sql). People who already joined keep what they were promised.

alter table public.birthday_programs drop constraint birthday_programs_days_check;
alter table public.birthday_programs add constraint birthday_programs_days_check check (days in (0, 3, 7, 14));

create or replace function public.save_birthday_program(p_business uuid, p_reward jsonb, p_days int, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_reward ->> 'kind', '') not in ('own', 'amount') then
    return jsonb_build_object('kind', 'bad_reward');
  end if;
  begin
    v := private.clean_loyalty_reward(p_business, p_reward);
  exception when others then
    return jsonb_build_object('kind', 'bad_reward');
  end;
  if p_days is null or p_days not in (0, 3, 7, 14) then
    return jsonb_build_object('kind', 'bad_days');
  end if;
  insert into public.birthday_programs (business_id, is_on, reward, days) values (p_business, coalesce(p_on, true), v, p_days)
  on conflict (business_id) do update set is_on = excluded.is_on, reward = excluded.reward, days = excluded.days, updated_at = now();
  return jsonb_build_object('kind', 'saved');
end;
$$;
