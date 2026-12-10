-- "Who sent them?" (10 Dec 2026): a friend who comes because a customer told them, but messages the
-- owner or walks in instead of booking through the customer's Bring a friend link, still earns that
-- customer their loyalty thank-you. The owner picks the customer who sent them when adding the new
-- customer (Add booking, They're here now).
--
-- owner_record_referral() (owner only): the same rules as a link referral. The friend must be new to the
-- business: nothing recorded for their number before the last 2 hours (bookings, sales, Tikkas, past
-- visits, a customer the owner added), so the booking or walk-in being saved right now doesn't count
-- against them. The customer who sent them must already be one of the business's customers, and isn't
-- the friend. A friend is somebody's friend once per business (the first one stays). The thank-you is
-- worked out as before: once the friend comes in and pays.

create function public.owner_record_referral(p_business uuid, p_friend_phone text, p_friend_name text, p_referrer_phone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cutoff timestamptz := now() - interval '2 hours';
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_friend_phone, '') !~ '^\+[1-9][0-9]{7,14}$' or coalesce(p_referrer_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if p_friend_phone = p_referrer_phone then
    return jsonb_build_object('kind', 'self');
  end if;
  if not private.is_customer(p_business, p_referrer_phone) then
    return jsonb_build_object('kind', 'no_referrer');
  end if;
  if exists (select 1 from public.bookings where business_id = p_business and phone = p_friend_phone and created_at < cutoff)
     or exists (select 1 from public.sales where business_id = p_business and phone = p_friend_phone and created_at < cutoff)
     or exists (select 1 from public.claims c join public.drops d on d.id = c.drop_id where d.business_id = p_business and c.phone = p_friend_phone)
     or exists (select 1 from public.client_notes where business_id = p_business and phone = p_friend_phone and added_at is not null and added_at < cutoff)
     or exists (select 1 from public.past_visits where business_id = p_business and phone = p_friend_phone) then
    return jsonb_build_object('kind', 'not_new');
  end if;
  insert into public.loyalty_referrals (business_id, referrer_phone, friend_phone, friend_name, booking_id)
  values (p_business, p_referrer_phone, p_friend_phone,
          left(coalesce(nullif(split_part(trim(coalesce(p_friend_name, '')), ' ', 1), ''), 'A friend'), 30),
          (select b.id from public.bookings b where b.business_id = p_business and b.phone = p_friend_phone order by b.created_at desc limit 1))
  on conflict (business_id, friend_phone) do nothing;
  return jsonb_build_object('kind', case when found then 'saved' else 'already' end);
end;
$$;

revoke all on function public.owner_record_referral(uuid, text, text, text) from public, anon;
grant execute on function public.owner_record_referral(uuid, text, text, text) to authenticated;
