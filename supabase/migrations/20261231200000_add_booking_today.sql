-- Add booking replaces New sale on Today (5 Dec 2026). Owners confused New sale with Add booking and
-- made two visits for one customer, so Today's button is now Add booking, with two new things:
--   * "Something else": a booking for something not on the service list, with its own name and price
--     (p_service null, p_other {"name", "price_kobo", "minutes"}). Calendar's Add booking has it too.
--   * "They're here now": a walk-in is booked for now and marked Arrived. A walk-in always goes in,
--     even with bookings paused or never set up (a forced start within the hour around now skips the
--     checks; the owner can see who is in front of her).
-- Everything else is the same as 20261226200000_owner_tikka_booking.sql.

drop function if exists public.add_booking(uuid, uuid, timestamptz, text, text, boolean, uuid, jsonb);

create function public.add_booking(
  p_business uuid, p_service uuid, p_start timestamptz, p_first_name text, p_phone text, p_force boolean,
  p_claim uuid default null, p_choice jsonb default null, p_other jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  svc public.business_services%rowtype;
  problem text;
  bk public.bookings%rowtype;
  v_name text := left(trim(coalesce(p_first_name, '')), 30);
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_lead uuid;
  v_claim uuid;
  price jsonb;
  v_choice boolean := false;
  v_other_name text;
  v_other_kobo bigint;
  v_other_minutes int;
  v_walk_in boolean := coalesce(p_force, false) and p_start between now() - interval '1 hour' and now() + interval '15 minutes';
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner adds bookings' using errcode = 'insufficient_privilege';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  -- "Book them in" for a Tikka: the Tikka must be this business's, and the name and number its own.
  if p_claim is not null then
    select c.id, c.phone, c.first_name into v_claim, v_phone, v_name
    from public.claims c join public.drops d on d.id = c.drop_id
    where c.id = p_claim and d.business_id = p_business;
    if v_claim is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
  end if;
  if v_name = '' then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  perform 1 from public.booking_settings where business_id = p_business for update;
  if p_service is null then
    -- Something else: its own words and price, an hour unless said.
    if jsonb_typeof(p_other) <> 'object' then
      return jsonb_build_object('kind', 'bad_item');
    end if;
    v_other_name := left(trim(coalesce(p_other ->> 'name', '')), 60);
    begin
      v_other_kobo := (p_other ->> 'price_kobo')::bigint;
      v_other_minutes := coalesce((p_other ->> 'minutes')::int, 60);
    exception when others then
      return jsonb_build_object('kind', 'bad_item');
    end;
    if char_length(v_other_name) < 2 or v_other_kobo is null or v_other_kobo < 0 or v_other_kobo > 1000000000
       or v_other_minutes < 15 or v_other_minutes > 720 then
      return jsonb_build_object('kind', 'bad_item');
    end if;
    svc.business_id := p_business;
    svc.name := v_other_name;
    svc.minutes := v_other_minutes;
    svc.price_kobo := v_other_kobo;
    svc.price_kind := 'fixed';
    svc.event_day := false;
  else
    svc := private.booking_service(p_business, p_service);
    -- Options, per hour, per item or per person: the server prices the choice (never the browser).
    v_choice := svc.price_kind <> 'ask' and (svc.options is not null or svc.unit is not null);
    if v_choice then
      price := private.price_choice(svc, case when jsonb_typeof(p_choice) = 'object' then p_choice - 'extras' - 'home' else '{}'::jsonb end, 0, false);
      svc.minutes := (price ->> 'minutes')::int;
      svc.price_kobo := (price ->> 'total_kobo')::int;
    end if;
  end if;
  if not v_walk_in then
    problem := private.booking_problem(p_business, p_start, svc.minutes, null, coalesce(p_force, false));
    if problem is not null then
      return jsonb_build_object('kind', problem);
    end if;
  end if;
  if v_phone is not null then
    v_lead := private.booking_lead(p_business, v_phone, v_name);
  end if;
  bk := private.insert_booking(p_business, svc, p_start, v_name, v_phone, v_lead, v_claim,
                               'owner', false, null);
  if v_choice then
    update public.bookings
    set detail = nullif(left(price ->> 'detail', 200), ''), choice = jsonb_strip_nulls(price - 'total_kobo' - 'minutes' - 'detail'), price_kind = 'fixed'
    where id = bk.id;
  end if;
  return jsonb_build_object('kind', 'booked', 'token', bk.view_token, 'code', bk.code, 'id', bk.id, 'total_kobo', svc.price_kobo);
end;
$$;
revoke all on function public.add_booking(uuid, uuid, timestamptz, text, text, boolean, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.add_booking(uuid, uuid, timestamptz, text, text, boolean, uuid, jsonb, jsonb) to authenticated;
