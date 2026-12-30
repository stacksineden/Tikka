-- Clients who came in (20261231998000): one per number per business, only once they came; payment
-- links, bookings to come and Tikka's own businesses never count; server only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
create temp table before (n int);
insert into before select public.clients_came_in();

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c203-000000000001', 'owner203@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c203-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Came In Studio', 'cameinstudio203', 'CI', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  n0 int := (select n from before);
  sale uuid;
begin
  insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, status, source, code, view_token)
  values
    (biz, 'Braids', 60, now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'Ada', '+2348032030001', 'arrived', 'owner', 'BK-ACDEH3', 'tok203a'),
    (biz, 'Braids', 60, now() - interval '1 day', now() - interval '1 day' + interval '1 hour', 'Ada', '+2348032030001', 'arrived', 'owner', 'BK-ACDEH4', 'tok203b'),
    (biz, 'Braids', 60, now() + interval '1 day', now() + interval '1 day 1 hour', 'Bisi', '+2348032030002', 'booked', 'owner', 'BK-ACDEH6', 'tok203c');
  assert public.clients_came_in() - n0 = 1, 'Ada once, however many visits; Bisi hasn''t come yet';

  -- A walk-in counts; Ada's own sale adds nobody.
  insert into public.sales (business_id, name, item, total_kobo, phone) values
    (biz, 'Chi', 'Wash', 300000, '+2348032030003'), (biz, 'Ada', 'Wash', 300000, '+2348032030001');
  assert public.clients_came_in() - n0 = 2, 'the walk-in counts once';

  -- Someone who only paid a link hasn't come in.
  insert into public.sales (business_id, name, item, total_kobo, phone) values (biz, 'Dami', 'Deposit', 500000, '+2348032030004') returning id into sale;
  insert into public.pay_links (business_id, token, amount_kobo, note, subaccount_code, paystack_mode, status, paid_kobo, paid_at, sale_id)
  values (biz, 'camein203a', 500000, 'Deposit', 'ACCT_test', 'live', 'paid', 500000, now(), sale);
  assert public.clients_came_in() - n0 = 2, 'a paid link isn''t a visit';

  update public.businesses set internal = true where id = biz;
  assert public.clients_came_in() = n0, 'Tikka''s own businesses never count';

  assert not has_function_privilege('anon', 'public.clients_came_in()', 'execute'), 'visitors can''t call it';
  assert not has_function_privilege('authenticated', 'public.clients_came_in()', 'execute'), 'nor owners';
end $$;

rollback;
