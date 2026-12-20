-- A drop's results missed money paid by direct transfer (19 Dec 2026, Maril kay's Xmas drop):
-- drop_paid_online() counted only payment links with paystack_mode = 'live', and a transfer link
-- has no Paystack mode. get_drop_report_data() leaves out a booking's deposit when it was a payment
-- link made for the Tikka, expecting drop_paid_online() to count it, so a ₦10,000 transfer deposit
-- was counted nowhere and the drop showed ₦11,000 instead of ₦21,000. Transfer links the owner
-- confirmed now count like live Paystack ones; Paystack test-mode links still don't.

create or replace function public.drop_paid_online(p_drop uuid) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare
  biz uuid;
begin
  select business_id into biz from public.drops where id = p_drop;
  if not private.is_owner(biz) then
    raise exception 'Only the owner sees results' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select sum(p.paid_kobo) from public.pay_links p join public.claims c on c.id = p.claim_id
    where c.drop_id = p_drop and p.status = 'paid' and (p.paystack_mode = 'live' or p.pay_by = 'transfer')), 0);
end;
$$;
