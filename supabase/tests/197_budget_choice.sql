-- "Do you want clients to tell you their budget?" (20261231992000_budget_choice.sql): off until the owner says
-- yes; a no closes it again but keeps last prices and prices already agreed. Owner only.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c197-000000000001', 'own197@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c197-000000000003', 'oth197@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c197-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Strict Glam', 'strict197', 'SG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
do $$ declare biz uuid := (select v from t where k = 'biz'); begin
  perform public.save_services(biz, '[{"name": "Soft glam", "price_kobo": 2500000, "price_kind": "fixed", "minutes": 60}]');
  perform public.set_last_prices(biz, 'Soft glam', '[{"kobo": 2000000}]');
  assert public.my_price_offers(biz) -> 'on' = 'null'::jsonb, 'not asked yet';
  begin perform 1 from public.budget_choices; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c197-000000000003","role":"authenticated"}', true);
do $$ begin
  begin perform public.set_budgets((select v from t where k = 'biz'), true); assert false, 'owner only'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare biz uuid := (select v from t where k = 'biz'); begin
  assert not public.price_offers_open(biz), 'off until they answer';
  assert public.offer_price(biz, 'Soft glam', '', 2200000, 'v1') ->> 'kind' = 'not_found', 'and no budget gets in';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c197-000000000001","role":"authenticated"}', true);
do $$ begin perform public.set_budgets((select v from t where k = 'biz'), true); end $$;
reset role;
do $$ declare biz uuid := (select v from t where k = 'biz'); r jsonb; begin
  assert public.price_offers_open(biz), 'on after a yes';
  r := public.offer_price(biz, 'Soft glam', '', 2200000, 'v1');
  assert r ->> 'kind' = 'yes', 'and it answers';
  insert into t select 'offer', id from public.price_offers where token = r ->> 'token';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c197-000000000001","role":"authenticated"}', true);
do $$ declare biz uuid := (select v from t where k = 'biz'); begin
  perform public.set_budgets(biz, false);
  assert public.my_price_offers(biz) -> 'on' = 'false'::jsonb and jsonb_array_length(public.my_price_offers(biz) -> 'last') = 1, 'a no keeps the last prices';
end $$;
reset role;
do $$ declare biz uuid := (select v from t where k = 'biz'); begin
  assert public.offer_price(biz, 'Soft glam', '', 2200000, 'v2') ->> 'kind' = 'not_found', 'closed again';
  assert (public.price_offer((select token from public.price_offers where id = (select v from t where k = 'offer'))) ->> 'open')::boolean, 'a price already agreed is still good';
end $$;
rollback;
