-- A Tikka's money off comes off its booking (16 Dec 2026). Rachael at Maril kay claimed "₦5,000 off any
-- makeup"; the owner booked her in for it (Soft glam, ₦26,000) and she paid a ₦10,000 deposit, but the
-- booking still said ₦16,000 left: nothing took the ₦5,000 off. Now a booking that carries a Tikka with
-- money off (₦ off or % off) has it taken off its price once, the first time it has both the Tikka and a
-- price, and keeps how much in bookings.tikka_off_kobo so Today, Calendar and the pass can say so. Free
-- items, perks and actions take nothing off. A reward's minimum spend still applies. After that the price
-- is the owner's: Change total sets what they'll pay, and the Tikka never comes off twice.

alter table public.bookings add column if not exists tikka_off_kobo int check (tikka_off_kobo is null or tikka_off_kobo >= 0);

-- What a Tikka takes off a price (kobo, rounded to the naira); 0 when it isn't money off or the price is under its minimum spend.
create or replace function private.tikka_off_kobo(p_claim uuid, p_price int) returns int
language sql stable set search_path = '' as $$
  select coalesce((
    select case
      when r.min_spend_kobo is not null and p_price < r.min_spend_kobo then 0
      when r.kind = 'amount_off' then least(greatest(coalesce(r.value, 0), 0)::int, p_price)
      when r.kind = 'percent_off' then least((round(p_price * least(greatest(coalesce(r.value, 0), 0), 100) / 10000.0) * 100)::int, p_price)
      else 0
    end
    from public.claims c
    join public.cards k on k.id = c.card_id
    join public.rewards r on r.id = k.reward_id
    where c.id = p_claim), 0);
$$;
revoke all on function private.tikka_off_kobo(uuid, int) from public, anon, authenticated;

create or replace function private.booking_tikka_off() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_off int;
begin
  if new.claim_id is null or new.tikka_off_kobo is not null or new.price_kobo is null or new.price_kobo <= 0 then
    return new;
  end if;
  v_off := private.tikka_off_kobo(new.claim_id, new.price_kobo);
  new.tikka_off_kobo := v_off;
  new.price_kobo := new.price_kobo - v_off;
  return new;
end;
$$;
revoke all on function private.booking_tikka_off() from public, anon, authenticated;

-- Named to run before booking_deposit_raises_price (triggers fire by name), so a deposit bigger than the
-- price after the Tikka still raises it.
drop trigger if exists booking_a_tikka_off on public.bookings;
create trigger booking_a_tikka_off before insert or update of claim_id, price_kobo on public.bookings
  for each row execute function private.booking_tikka_off();

-- Bookings still to come with a Tikka and no bill yet get theirs now (Rachael: ₦26,000 → ₦21,000).
update public.bookings b set price_kobo = b.price_kobo
where b.claim_id is not null and b.tikka_off_kobo is null and b.status in ('booked', 'held')
  and b.price_kobo > 0 and not exists (select 1 from public.sales s where s.booking_id = b.id);

-- get_bookings() gains tikka_off_kobo (owners and staff see it: it's the reward, not the customer).
create or replace function public.get_bookings(p_business uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  owner boolean := private.is_owner(p_business);
begin
  if not private.is_member(p_business) then
    raise exception 'Only the business''s team sees its bookings' using errcode = 'insufficient_privilege';
  end if;
  -- Held times waiting for a deposit aren't bookings yet.
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', b.id, 'service', b.service_name, 'service_id', b.service_id, 'minutes', b.minutes,
        'starts_at', b.starts_at, 'ends_at', b.ends_at, 'first_name', b.first_name,
        'phone', case when owner then b.phone end, 'source', b.source, 'status', b.status, 'code', b.code,
        'claim_id', b.claim_id, 'lead_id', case when owner then b.lead_id end, 'view_token', case when owner then b.view_token end,
        'moved', b.moved_at is not null, 'created_at', b.created_at,
        'deposit_paid_kobo', b.deposit_paid_kobo, 'price_kobo', b.price_kobo, 'price_kind', b.price_kind, 'deposit_counts', b.deposit_counts,
        'deposit_paid_at', b.deposit_paid_at, 'deposit_method', b.deposit_method,
        'detail', b.detail, 'home', b.home_area is not null, 'home_area', case when owner then b.home_area end,
        'event_day', b.event_day, 'gap_minutes', b.gap_minutes,
        -- Found through Tikka search, and whether new to the business (owners only).
        'found_via', b.found_via, 'found_new', case when owner then b.found_new end,
        'paid_in_full', b.paid_in_full, 'tikka_off_kobo', nullif(b.tikka_off_kobo, 0))
      order by b.starts_at)
    from public.bookings b
    where b.business_id = p_business and b.status <> 'held' and b.starts_at < p_to and b.ends_at > p_from), '[]'::jsonb);
end;
$$;
