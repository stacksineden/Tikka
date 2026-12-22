-- How many people (22 Dec 2026): four aso-ebi ladies want glam, ₦25,000 on the page, agreed at ₦20,000
-- each. The owner's Add a booking and They're here now ask "How many people?" next to the agreed price,
-- and one booking holds the group: its price is the agreed price times the people, and its detail says
-- "4 people × ₦20,000", so Today, Calendar, the pass and the receipt read the same.
--
-- Owner only, before the booking is marked paid (like set_booking_price()). 1 person takes the words off
-- again. Answers 'saved', or 'bad_amount', 'settled', 'not_found'.

create function public.set_booking_people(p_business uuid, p_booking uuid, p_people int, p_each_kobo int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_words text;
begin
  perform private.owner_or_raise(p_business);
  if p_people is null or p_people < 1 or p_people > 50 or p_each_kobo is null or p_each_kobo < 0 or p_each_kobo > 100000000
     or p_people::bigint * p_each_kobo > 1000000000 then
    return 'bad_amount';
  end if;
  if exists (select 1 from public.sales where booking_id = p_booking) then
    return 'settled';
  end if;
  v_words := case when p_people > 1 then p_people || ' people × ₦' || to_char(p_each_kobo / 100, 'FM999,999,999,990') end;
  update public.bookings
  set price_kobo = p_people * p_each_kobo,
      price_kind = 'fixed',
      -- Any earlier "N people × ₦X" goes first; what else the detail says stays after it.
      detail = nullif(left(concat_ws(' + ', v_words,
        nullif(regexp_replace(coalesce(detail, ''), '^\d+ people × ₦[0-9,]+( \+ )?', ''), '')), 200), '')
  where id = p_booking and business_id = p_business and status in ('booked', 'arrived');
  return case when found then 'saved' else 'not_found' end;
end;
$$;

revoke all on function public.set_booking_people(uuid, uuid, int, int) from public, anon;
grant execute on function public.set_booking_people(uuid, uuid, int, int) to authenticated;
