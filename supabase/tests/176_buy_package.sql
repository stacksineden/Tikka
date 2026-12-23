-- Buying a package on the business page (20261231800000_buy_package.sql): only what can really be sold
-- shows; a typed number never opens someone else's package; it starts when it's paid; the owner can hide
-- one; unpaid ones close after a week unless they say they paid; strangers reach nothing.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c176-000000000001', 'owner176@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c176-000000000002', 'other176@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c176-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Buy Nails', 'buynails176', 'BN', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_services (business_id, name, price_kobo, price_kind, minutes, position)
values ((select v from t where k = 'biz'), 'Gel nails', 1500000, 'fixed', 60, 0);
update public.businesses set plus_until = now() + interval '20 days', verified = true where id = (select v from t where k = 'biz');
insert into public.business_payments (business_id, enabled, max_kobo) values ((select v from t where k = 'biz'), true, 10000000);
set local role authenticated;
insert into t select 'offer', (public.save_package((select v from t where k = 'biz'), null, 'Gel nails', null, 5, 6500000, 6) ->> 'id')::uuid;
reset role;

do $$
declare biz uuid := (select v from t where k = 'biz'); offer uuid := (select v from t where k = 'offer');
begin
  assert public.page_packages(biz, 'live') = '[]'::jsonb, 'not before the ID is approved';
  assert public.buy_package(biz, offer, 'Ada', '+2348031760001', 'live') ->> 'kind' = 'no_pay', 'nor bought';
end $$;
insert into public.business_kyc (business_id, id_type, id_name, id_photo_path, registered, status, reviewed_at)
values ((select v from t where k = 'biz'), 'nin', 'Buy Owner', '00000000-0000-4000-c176-000000000001/kyc/id.webp', 'no', 'approved', now());
update public.app_switches set direct_transfers = true;
select public.save_payout_account((select v from t where k = 'biz'), '00000000-0000-4000-c176-000000000001', '50515', 'Moniepoint', '8123456789', 'BUY OWNER', null, 'live');
update public.business_payouts set account_checked_at = now() + interval '1 second' where business_id = (select v from t where k = 'biz');

do $$
declare
  biz uuid := (select v from t where k = 'biz'); offer uuid := (select v from t where k = 'offer');
  r jsonb; r2 jsonb; c public.customer_packages%rowtype; l public.pay_links%rowtype; p jsonb;
begin
  p := public.page_packages(biz, 'live');
  assert jsonb_array_length(p) = 1 and (p -> 0 ->> 'each_kobo')::int = 1500000, p::text;
  assert public.buy_package(biz, offer, 'A', '+2348031760001', 'live') ->> 'kind' = 'bad_name', 'a name';
  assert public.buy_package(biz, offer, 'Ada', '0803', 'live') ->> 'kind' = 'bad_phone', 'a number';
  assert public.buy_package(gen_random_uuid(), offer, 'Ada', '+2348031760001', 'live') ->> 'kind' = 'not_found', 'this business''s';
  r := public.buy_package(biz, offer, 'Ada  Obi', '+2348031760001', 'live');
  assert r ->> 'kind' = 'sold' and r - 'kind' - 'token' = '{}'::jsonb, r::text;
  select * into c from public.customer_packages where token = r ->> 'token';
  select * into l from public.pay_links where id = c.pay_link_id;
  assert c.bought_online and c.name = 'Ada Obi' and c.started_at is null and l.amount_kobo = 6500000 and l.pay_by = 'transfer' and l.transfer_account is not null, 'made';
  -- Someone else typing the same number gets their own, never Ada's.
  r2 := public.buy_package(biz, offer, 'Zed', '+2348031760001', 'live');
  assert r2 ->> 'token' <> r ->> 'token', 'never someone else''s package';
  perform public.buy_package(biz, offer, 'Ada', '+2348031760001', 'live');
  assert public.buy_package(biz, offer, 'Ada', '+2348031760001', 'live') ->> 'kind' = 'too_many', 'three unpaid at most';
  insert into t values ('ada', c.id), ('link', l.id), ('zed', (select id from public.customer_packages where token = r2 ->> 'token'));
  -- Ada says she sent it; a week later the others close and hers waits for the answer.
  perform public.mark_link_sent(l.token, null::int);
  assert public.close_unpaid_packages() = 0, 'not in the first week';
  update public.customer_packages set created_at = now() - interval '8 days' where business_id = biz;
  assert public.close_unpaid_packages() = 2, 'the two unpaid';
  assert (select status from public.pay_links where id = l.id) = 'open', 'Ada''s waits';
  assert public.package_page(r2 ->> 'token') ->> 'status' = 'cancelled', 'closed';
end $$;

set local role authenticated;
do $$
declare biz uuid := (select v from t where k = 'biz'); r jsonb;
begin
  r := public.answer_link_transfer((select v from t where k = 'link'), true, null);
  r := public.my_packages(biz);
  assert (select x ->> 'started_at' is not null and (x ->> 'bought_online')::boolean from jsonb_array_elements(r -> 'sold') x where (x ->> 'id')::uuid = (select v from t where k = 'ada')), r::text;
  assert (r -> 'offers' -> 0 ->> 'on_page')::boolean, 'on the page';
  assert public.mark_job(biz, 'package', 'x:2027-06-01:soon', false), 'a reminder can be marked';
  assert public.show_package(biz, (select v from t where k = 'offer'), false), 'hidden';
end $$;
reset role;
do $$
declare biz uuid := (select v from t where k = 'biz'); offer uuid := (select v from t where k = 'offer');
begin
  assert (select count(*) from public.sales where business_id = biz) = 1 and (select sum(kobo) from public.sale_payments where business_id = biz) = 6500000, 'the money once';
  assert public.page_packages(biz, 'live') = '[]'::jsonb and public.buy_package(biz, offer, 'Bee', '+2348031760002', 'live') ->> 'kind' = 'not_found', 'hidden: not bought';
  update public.service_packages set on_page = true where id = offer;
  assert jsonb_array_length(public.page_packages(biz, 'live')) = 1, 'back';
  update public.business_services set price_kobo = 1200000 where business_id = biz;
  assert public.page_packages(biz, 'live') = '[]'::jsonb, 'never dearer than paying each time';
  update public.business_services set price_kobo = 1500000 where business_id = biz;
  update public.businesses set plus_until = now() - interval '1 day' where id = biz;
  assert public.page_packages(biz, 'live') = '[]'::jsonb, 'needs Tikka Plus';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c176-000000000002","role":"authenticated"}', true);
do $$
declare biz uuid := (select v from t where k = 'biz'); offer uuid := (select v from t where k = 'offer');
begin
  begin perform public.show_package(biz, offer, true); assert false, 'not a stranger''s'; exception when insufficient_privilege then null; end;
  begin perform public.buy_package(biz, offer, 'Ada', '+2348031760003', 'live'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.page_packages(biz, 'live'); assert false, 'server only'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
