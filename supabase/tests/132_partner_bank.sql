-- Partners' bank accounts (20261231340000_partner_bank.sql): admins only, checked, the full number only
-- for admins, the last 4 digits on the partner's own page.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c132-000000000001', 'admin132@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c132-000000000002', 'owner132@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c132-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c132-000000000001","role":"authenticated"}', true);
insert into t select 'ada', (public.admin_save_partner(null, 'Ada Okoro', '+2348031320001', 'ada132', null) ->> 'id')::uuid;

do $$
declare
  ada uuid := (select v from t where k = 'ada');
  p jsonb;
begin
  assert public.admin_save_partner_bank(ada, '058', 'GTBank', '12345', 'ADA OKORO') ->> 'error' = 'number', '10 digits';
  assert public.admin_save_partner_bank(ada, '058', '', '0123456789', 'ADA OKORO') ->> 'error' = 'bank', 'a bank';
  assert public.admin_save_partner_bank(gen_random_uuid(), '058', 'GTBank', '0123456789', null) ->> 'error' = 'not_found', 'a partner';
  assert (public.admin_save_partner_bank(ada, '058', 'GTBank', '012 345 6789', 'ADA OKORO') ->> 'ok')::boolean, 'saved, spaces taken out';
  select x into p from jsonb_array_elements(public.admin_partners()) x where x ->> 'id' = ada::text;
  assert p ->> 'account_number' = '0123456789' and p ->> 'bank_name' = 'GTBank' and p ->> 'account_name' = 'ADA OKORO', 'admins see it all: ' || p::text;
end $$;

-- Owners can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c132-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.admin_save_partner_bank((select v from t where k = 'ada'), '058', 'GTBank', '0123456789', null);
    assert false, 'only admins';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Her page: the last 4 digits only.
set local role service_role;
do $$
declare
  p jsonb := public.partner_page((select page_token from public.partners where code = 'ada132'));
begin
  assert p -> 'bank' = '{"bank_name": "GTBank", "last4": "6789", "account_name": "ADA OKORO"}'::jsonb, 'bank on her page: ' || (p -> 'bank')::text;
  assert p::text not like '%0123456789%', 'never the full number';
end $$;
reset role;

-- Removing it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c132-000000000001","role":"authenticated"}', true);
do $$
begin
  assert (public.admin_save_partner_bank((select v from t where k = 'ada'), null, null, null, null) ->> 'ok')::boolean, 'removed';
  assert (select account_number from public.partners where code = 'ada132') is null, 'gone';
end $$;
reset role;

rollback;
