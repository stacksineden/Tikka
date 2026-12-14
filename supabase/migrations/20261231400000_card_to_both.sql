-- Businesses paid by card before direct transfers (business_payments.method = 'card') move to
-- "Bank transfer and cards" once their full account number is in, however it got there: the
-- backfill already did this (backfill_account_number()); now an owner typing it again on Get paid
-- does too. Cards stay on, as the founder decided (D5); the owner can pick transfer only afterwards.

create function private.card_to_both() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.account_number is not null and (tg_op = 'INSERT' or old.account_number is distinct from new.account_number) then
    update public.business_payments set method = 'both', updated_at = now()
     where business_id = new.business_id and method = 'card';
  end if;
  return new;
end;
$$;

create trigger card_to_both after insert or update of account_number on public.business_payouts
  for each row execute function private.card_to_both();

-- "Customers can now pay you directly" on Today (components/transfers/TransfersOnCard.tsx): owners
-- with a Paystack account and no full number yet, once Tikka switches transfers on. Hidden for good
-- with dismiss_teaser('direct_transfers').
alter table public.teaser_dismissals drop constraint teaser_dismissals_teaser_check;
alter table public.teaser_dismissals add constraint teaser_dismissals_teaser_check
  check (teaser in ('spark_builder', 'spark_dashboard', 'payments_dashboard', 'direct_transfers'));
