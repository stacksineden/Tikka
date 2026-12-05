-- Drops come only with Plus (20261231120000): no free first drop unless the switch is on; founding
-- members are sent to Plus; packs refused; admins gift a month of Plus with its drop.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c114-000000000001', 'owner114@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c114-000000000002', 'admin114@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c114-000000000003', 'owner114b@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c114-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c114-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Plus Only', 'plusonly114', 'PO', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare biz uuid := (select v from t where k = 'biz');
begin
  assert not exists (select 1 from public.drop_vouchers where business_id = biz and source = 'signup'), 'no free first drop';
  update public.business_private set founding_member = true where business_id = biz;
  assert private.quote(biz, 100) ->> 'kind' = 'plus', 'founding members are sent to Plus: ' || private.quote(biz, 100)::text;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c114-000000000001","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.buy_pack((select v from t where k = 'biz'), (select id from public.drop_packs limit 1));
    assert false, 'packs are refused';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_gift_plus((select v from t where k = 'biz'));
    assert false, 'owners can''t gift themselves Plus';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The admin gifts a month: 30 days and its drop; the drop is then free to publish.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c114-000000000002","role":"authenticated"}', true);
select public.admin_gift_plus((select v from t where k = 'biz'), 30, 'From a partner');
-- And switches the free first drop back on: the next business gets one.
select public.admin_set_first_drop_free(true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c114-000000000003","role":"authenticated"}', true);
insert into t select 'biz2', public.create_business('Free Again', 'freeagain114', 'FA', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare biz uuid := (select v from t where k = 'biz');
begin
  assert (select plus_until from public.businesses where id = biz) between now() + interval '29 days' and now() + interval '31 days', 'a month of Plus';
  assert (select count(*) from public.drop_vouchers where business_id = biz and source = 'plus') = 1, 'its drop';
  assert private.quote(biz, 100) ->> 'kind' = 'voucher', 'publishes free: ' || private.quote(biz, 100)::text;
  assert (select count(*) from public.plus_gifts where business_id = biz) = 1, 'logged';
  assert exists (select 1 from public.drop_vouchers where business_id = (select v from t where k = 'biz2') and source = 'signup'), 'switch on: free first drop again';
end $$;

rollback;
