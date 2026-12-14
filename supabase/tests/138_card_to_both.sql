-- A business paid by card before direct transfers moves to "Bank transfer and cards" when its full
-- account number goes in (20261231400000_card_to_both.sql); transfer-only businesses stay as they are.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c138-000000000001', 'owner138@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c138-000000000002', 'owner138b@test.tikka', 'authenticated', 'authenticated');
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c138-000000000001","role":"authenticated"}', true);
insert into t select 'a', public.create_business('Card Glam', 'cardglam138', 'CG', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c138-000000000002","role":"authenticated"}', true);
insert into t select 'b', public.create_business('New Glam', 'newglam138', 'NG', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

insert into public.business_payments (business_id, enabled, method) values
  ((select v from t where k = 'a'), true, 'card'),
  ((select v from t where k = 'b'), true, 'transfer');
insert into public.business_payouts (business_id, bank_code, bank_name, account_last4, account_name, confirmed_by)
values ((select v from t where k = 'a'), '058', 'GTBank', '6789', 'CARD GLAM', '00000000-0000-4000-c138-000000000001');

do $$
declare
  a uuid := (select v from t where k = 'a');
  b uuid := (select v from t where k = 'b');
begin
  assert (select method from public.business_payments where business_id = a) = 'card', 'no number yet: still card';
  update public.business_payouts set account_number = '0123456789' where business_id = a;
  assert (select method from public.business_payments where business_id = a) = 'both', 'number in: transfer and cards';

  insert into public.business_payouts (business_id, bank_code, bank_name, account_last4, account_number, account_name, confirmed_by)
  values (b, '058', 'GTBank', '4321', '9876544321', 'NEW GLAM', '00000000-0000-4000-c138-000000000001');
  assert (select method from public.business_payments where business_id = b) = 'transfer', 'transfer only stays transfer only';
end $$;

-- The owner hides "Customers can now pay you directly" for good.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c138-000000000001","role":"authenticated"}', true);
select public.dismiss_teaser((select v from t where k = 'a'), 'direct_transfers');
reset role;
do $$
begin
  assert exists (select 1 from public.teaser_dismissals where business_id = (select v from t where k = 'a') and teaser = 'direct_transfers'), 'hidden';
end $$;

rollback;
