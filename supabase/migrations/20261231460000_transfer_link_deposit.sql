-- "Already paid with a payment link?" now offers payment links paid by bank transfer too (14 Dec 2026).
-- Direct-transfer links have no Paystack mode (pay_by = 'transfer', paystack_mode null), so the
-- 'live' check left them out: an owner who sent a plain link from Money for a booking (Maril kay,
-- Tofunmi) had no way to put the money on the booking, and Today would ask for it again. A
-- transfer link counts once the owner said Got it (status 'paid'); test-mode card links stay out.
-- The ledger already leaves a link's own sale out once a booking uses it as its deposit.
create or replace function private.link_deposit_ok(p_booking public.bookings, p_link public.pay_links) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_link.business_id = p_booking.business_id
     and p_link.status = 'paid' and p_link.paid_kobo is not null
     and (p_link.paystack_mode = 'live' or p_link.pay_by = 'transfer')
     and (p_link.booking_id is null or p_link.booking_id = p_booking.id)
     and not exists (select 1 from public.bookings k where k.deposit_pay_link = p_link.id)
     and p_booking.phone is not null
     and coalesce(p_link.phone, (select s.phone from public.sales s where s.id = p_link.sale_id),
                  (select d.phone from public.leads d where d.id = p_link.lead_id)) = p_booking.phone
     and (p_link.sale_id is null or (
           (select s.booking_id from public.sales s where s.id = p_link.sale_id) is null
       and (select count(*) from public.sale_payments x where x.sale_id = p_link.sale_id) <= 1));
$$;
revoke all on function private.link_deposit_ok(public.bookings, public.pay_links) from public, anon, authenticated;
