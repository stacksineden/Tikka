-- "Book them in" for a Tikka (30 Nov 2026). The owner books a customer in from their page in the
-- client book, for the Tikka they haven't used: the booking keeps the Tikka (claim_id), so the
-- customer page counts the Tikka and the booking as one visit, and the counter knows it's booked.
--
-- A booking the owner adds is arranged in a chat whether or not it's for a Tikka, so it is
-- source = 'owner' now: its pass shows the agreed price, the deposit and what's left (or "Paid in
-- full"), it's moved or cancelled by messaging the business, and it no longer counts as a customer's
-- own booking for an active business (private.is_active(): page or Tikka bookings, not owner-added).
-- Bookings customers make from their card (book_for_claim()) stay source = 'tikka'.
-- Only the source changes; everything else is as in 20261226100000_exact_prices.sql.

-- p_choice: {"option": 1, "qty": 4, "people": [1, 2]}, as the booking sheet sends. Without one, a
-- service with options or a unit gets its first option and least number, as before.
create or replace function public.add_booking(
  p_business uuid, p_service uuid, p_start timestamptz, p_first_name text, p_phone text, p_force boolean,
  p_claim uuid default null, p_choice jsonb default null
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
  v_choice boolean;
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
  svc := private.booking_service(p_business, p_service);
  -- Options, per hour, per item or per person: the server prices the choice (never the browser).
  v_choice := svc.price_kind <> 'ask' and (svc.options is not null or svc.unit is not null);
  if v_choice then
    price := private.price_choice(svc, case when jsonb_typeof(p_choice) = 'object' then p_choice - 'extras' - 'home' else '{}'::jsonb end, 0, false);
    svc.minutes := (price ->> 'minutes')::int;
    svc.price_kobo := (price ->> 'total_kobo')::int;
  end if;
  problem := private.booking_problem(p_business, p_start, svc.minutes, null, coalesce(p_force, false));
  if problem is not null then
    return jsonb_build_object('kind', problem);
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

revoke all on function public.add_booking(uuid, uuid, timestamptz, text, text, boolean, uuid, jsonb) from public, anon;
grant execute on function public.add_booking(uuid, uuid, timestamptz, text, text, boolean, uuid, jsonb) to authenticated;
