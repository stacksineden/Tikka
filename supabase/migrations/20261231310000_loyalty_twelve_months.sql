-- "Count past visits" looks back 12 months, not 6 (10 Dec 2026): stamps last 12 months and the card
-- message says "You've visited us 4 times in the past 12 months", so the card counts the same
-- 12 months. Cards that already count past visits are recounted from 12 months before they started.

create or replace function public.save_loyalty_program(p_business uuid, p_size int, p_half jsonb, p_full jsonb, p_friend jsonb, p_min_kobo int, p_count_past boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_half jsonb;
  v_full jsonb;
  v_friend jsonb;
  v_started timestamptz;
begin
  perform private.owner_or_raise(p_business);
  if not exists (select 1 from public.businesses where id = p_business and plus_until > now()) then
    return jsonb_build_object('kind', 'plus');
  end if;
  if p_size is null or p_size not between 4 and 10 then
    return jsonb_build_object('kind', 'bad_size');
  end if;
  if p_min_kobo is null or p_min_kobo < 0 or p_min_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_min');
  end if;
  begin
    v_half := private.clean_loyalty_reward(p_business, p_half);
    v_full := private.clean_loyalty_reward(p_business, p_full);
    v_friend := private.clean_loyalty_reward(p_business, p_friend);
  exception when check_violation then
    return jsonb_build_object('kind', 'bad_reward');
  end;
  if v_full is null then
    return jsonb_build_object('kind', 'bad_reward');
  end if;
  select started_at into v_started from public.loyalty_programs where business_id = p_business;
  v_started := coalesce(v_started, now());
  insert into public.loyalty_programs (business_id, is_on, size, half, full_reward, friend, min_kobo, count_past, started_at, count_from, updated_at)
  values (p_business, true, p_size, v_half, v_full, v_friend, p_min_kobo, coalesce(p_count_past, true), v_started,
          case when coalesce(p_count_past, true) then v_started - interval '12 months' else v_started end, now())
  on conflict (business_id) do update set
    is_on = true, size = excluded.size, half = excluded.half, full_reward = excluded.full_reward, friend = excluded.friend,
    min_kobo = excluded.min_kobo, count_past = excluded.count_past, count_from = excluded.count_from, updated_at = now();
  return jsonb_build_object('kind', 'saved');
end;
$$;

update public.loyalty_programs set count_from = started_at - interval '12 months', updated_at = now() where count_past;
