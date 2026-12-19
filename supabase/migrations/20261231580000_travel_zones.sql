-- Travel in zones (19 Dec 2026). One flat travel fee didn't fit bridal and other big jobs: a
-- wedding in another state, or outside Nigeria, costs far more than a trip across town. An owner
-- who goes to customers now sets:
--   in their city              businesses.travel_fee_kobo (as before; 0 is free)
--   elsewhere in their state   travel_zones.state_kobo (null: they don't go there)
--   another state              travel_zones.far: agreed with the customer on WhatsApp
--   outside Nigeria            travel_zones.abroad: agreed too (off unless they turn it on)
-- The customer picks where it is; the zone travels in the booking's choice (choice.zone), the
-- server adds that zone's fee (private.price_choice()), and a far trip adds nothing and reads
-- "travel to agree" in the booking's detail, so Calendar, Today and the pass say so. The owner
-- adds the agreed amount to the bill (set_booking_price() / add_to_booking()).
-- Businesses set up before keep what they had: travel_zones is null and private.travel_kobo()
-- reads travel_reach ('state' and 'nigeria' went elsewhere in the state for the same fee, and
-- 'nigeria' anywhere else by agreement).

alter table public.businesses
  add column travel_zones jsonb check (
    travel_zones is null or (
      jsonb_typeof(travel_zones) = 'object'
      and (travel_zones -> 'state_kobo' is null or jsonb_typeof(travel_zones -> 'state_kobo') = 'null'
           or (jsonb_typeof(travel_zones -> 'state_kobo') = 'number' and (travel_zones ->> 'state_kobo')::numeric between 0 and 1000000000))
      and coalesce(jsonb_typeof(travel_zones -> 'far'), 'boolean') = 'boolean'
      and coalesce(jsonb_typeof(travel_zones -> 'abroad'), 'boolean') = 'boolean'));

grant update (travel_zones) on public.businesses to authenticated;

-- The travel fee for a zone, in kobo: null when the business doesn't go there, -1 when it's
-- agreed on WhatsApp. 'city' is businesses.travel_fee_kobo.
create or replace function private.travel_kobo(p_business uuid, p_zone text) returns int
language sql stable set search_path = '' as $$
  select case
    when b.work_place is null or b.work_place = 'shop' then null
    when p_zone = 'city' then coalesce(b.travel_fee_kobo, 0)
    when b.travel_zones is not null then case p_zone
      when 'state' then (b.travel_zones ->> 'state_kobo')::numeric::int
      when 'far' then case when coalesce((b.travel_zones ->> 'far')::boolean, false) then -1 end
      when 'abroad' then case when coalesce((b.travel_zones ->> 'abroad')::boolean, false) then -1 end
    end
    else case p_zone
      when 'state' then case when b.travel_reach in ('state', 'nigeria') then coalesce(b.travel_fee_kobo, 0) end
      when 'far' then case when b.travel_reach = 'nigeria' then -1 end
    end
  end
  from public.businesses b where b.id = p_business;
$$;

revoke all on function private.travel_kobo(uuid, text) from public;

create or replace function private.price_choice(p_service public.business_services, p_choice jsonb, p_travel_kobo int, p_home boolean)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  opts jsonb := coalesce(p_service.options, '[]'::jsonb);
  n_opts int := jsonb_array_length(coalesce(p_service.options, '[]'::jsonb));
  total bigint := 0;
  mins int := coalesce(p_service.minutes, 60);
  detail text[] := '{}';
  pick int;
  people int[] := '{}';
  n int;
  i int;
  x jsonb;
  ex int[] := '{}';
  e int;
  qty int;
  unit_kobo bigint;
  v_zone text;
  v_travel int;
  v_agree boolean := false;
begin
  if p_service.per_person and n_opts >= 2 then
    mins := 0;
    for i in 0 .. n_opts - 1 loop
      if i = 0 then
        n := 1;
      else
        n := least(greatest(coalesce((p_choice -> 'people' ->> i)::int, 0), 0), 15);
      end if;
      people := people || n;
      total := total + (opts -> i ->> 'price_kobo')::bigint * n;
      mins := mins + (opts -> i ->> 'minutes')::int * n;
      if i > 0 and n > 0 then
        detail := detail || (n || ' ' || regexp_replace(lower(opts -> i ->> 'label'), '^each ', '') || case when n > 1 then 's' else '' end);
      end if;
    end loop;
  elsif n_opts > 0 then
    pick := least(greatest(coalesce((p_choice ->> 'option')::int, 0), 0), n_opts - 1);
    total := (opts -> pick ->> 'price_kobo')::bigint;
    mins := (opts -> pick ->> 'minutes')::int;
    if n_opts > 1 then
      detail := detail || (opts -> pick ->> 'label');
    end if;
  else
    total := coalesce(p_service.price_kobo, 0);
  end if;

  -- Per hour or per item: the price above is for one, times how many they chose (within the
  -- owner's least and most). Per hour, the time is that many hours; per item, each item's own time
  -- when the owner gave one, else the service's time.
  if p_service.unit is not null then
    qty := least(greatest(coalesce((p_choice ->> 'qty')::int, p_service.unit_min), p_service.unit_min), p_service.unit_max);
    unit_kobo := total;
    total := unit_kobo * qty;
    if p_service.unit = 'hour' then
      mins := 60 * qty;
      detail := detail || (qty || case when qty = 1 then ' hour' else ' hours' end);
    else
      if p_service.unit_minutes is not null then
        mins := p_service.unit_minutes * qty;
      end if;
      detail := detail || (qty || ' ' || private.unit_word(p_service.unit_label, qty));
    end if;
    mins := least(mins, 600);
  end if;

  -- Extras: each one once, by index, only those the service has.
  if jsonb_typeof(p_choice -> 'extras') = 'array' then
    for x in select * from jsonb_array_elements(p_choice -> 'extras') loop
      if jsonb_typeof(x) = 'number' and (x #>> '{}')::numeric = trunc((x #>> '{}')::numeric) and abs((x #>> '{}')::numeric) < 100 then
        e := (x #>> '{}')::int;
        if e >= 0 and e < jsonb_array_length(coalesce(p_service.extras, '[]'::jsonb)) and not (e = any(ex)) then
          ex := ex || e;
          total := total + (p_service.extras -> e ->> 'price_kobo')::bigint;
          detail := detail || lower(p_service.extras -> e ->> 'name');
        end if;
      end if;
    end loop;
  end if;

  -- Travel (19 Dec 2026): the fee for the zone the customer picked. In their city it's the
  -- fee the caller passed (businesses.travel_fee_kobo); elsewhere in the state its own fee;
  -- another state or outside Nigeria is agreed on WhatsApp, so nothing is added and the booking
  -- says "travel to agree". A zone the business doesn't go to is refused.
  if p_home then
    v_zone := coalesce(nullif(p_choice ->> 'zone', ''), 'city');
    v_travel := case when v_zone = 'city' then coalesce(p_travel_kobo, 0) else private.travel_kobo(p_service.business_id, v_zone) end;
    if v_travel is null then
      raise exception 'travel_zone' using errcode = 'P0001';
    end if;
    if v_travel < 0 then
      v_agree := true;
      detail := detail || case when v_zone = 'abroad' then 'travel to agree (outside Nigeria)' else 'travel to agree' end;
    elsif v_travel > 0 then
      total := total + v_travel;
    end if;
  end if;

  return jsonb_build_object(
    'total_kobo', least(total, 2000000000),
    'minutes', least(greatest(mins, 15), 1440),
    'detail', nullif(array_to_string(detail, ', '), ''),
    'option', pick,
    'people', case when cardinality(people) > 0 then to_jsonb(people) end,
    'qty', qty,
    'unit_kobo', unit_kobo,
    'extras', to_jsonb(ex),
    'home', p_home,
    'zone', case when p_home and v_zone <> 'city' then v_zone end,
    'travel_agree', case when v_agree then true end);
end;
$$;


-- The owner adds the travel they agreed on WhatsApp to a far trip's bill: the price goes up by it
-- and the detail reads "travel ₦40,000" instead of "travel to agree", so Calendar stops asking.
-- Owners only; before the booking is marked paid (after, Add to bill on Today does it).
create function public.add_booking_travel(p_business uuid, p_booking uuid, p_kobo int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  words text;
begin
  perform private.owner_or_raise(p_business);
  if p_kobo is null or p_kobo < 100 or p_kobo > 1000000000 then
    return 'bad_amount';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  words := 'travel ₦' || to_char(p_kobo / 100, 'FM999,999,999,990');
  update public.bookings
  set price_kobo = coalesce(price_kobo, 0) + p_kobo, price_kind = 'fixed',
      detail = replace(replace(detail, 'travel to agree (outside Nigeria)', words), 'travel to agree', words)
  where id = p_booking and business_id = p_business and status in ('booked', 'arrived') and detail like '%travel to agree%';
  return case when found then 'saved' else 'not_found' end;
end;
$$;

revoke all on function public.add_booking_travel(uuid, uuid, int) from public, anon;
grant execute on function public.add_booking_travel(uuid, uuid, int) to authenticated;
