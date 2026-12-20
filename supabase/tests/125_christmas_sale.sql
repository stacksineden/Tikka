-- The Christmas sale (20261231260000): a month of Tikka Plus at the sale price once per business,
-- full price after that and outside the sale; the 3-month plan isn't on sale; Studio enquiries
-- made during the sale are marked.
begin;

-- These check the logic at the prices of the time (2027 prices: 152_plus_2027.sql).
update public.plus_prices set price_kobo = 1000000 where id = 'monthly';
update public.plus_prices set price_kobo = 2500000 where id = 'quarter';

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

-- A sale on now, whatever today is.
delete from public.promotions;
insert into public.promotions (id, label, plus_kobo, studio_percent, starts_at, ends_at)
values ('test_sale', 'Test sale', 500000, 50, now() - interval '1 day', now() + interval '1 day');

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c125-000000000001', 'owner125@test.tikka', 'authenticated', 'authenticated');

set local role anon;
do $$
declare s jsonb := public.plus_sale();
begin
  assert (s ->> 'price_kobo')::int = 500000 and (s ->> 'full_kobo')::int = 1000000 and s ->> 'label' = 'Test sale', 'public: ' || s::text;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c125-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Sale Studio', 'salestudio125', 'SS', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');

do $$
declare s jsonb := public.plus_state((select v from t where k = 'biz'));
begin
  assert (s -> 'sale' ->> 'price_kobo')::int = 500000, 'the owner sees the sale: ' || s::text;
end $$;

-- Two tries before paying are both at the sale price (they pay one); the 3-month plan is full price.
insert into res select 'm1', public.buy_plus((select v from t where k = 'biz'));
insert into res select 'm2', public.buy_plus((select v from t where k = 'biz'));
insert into res select 'q', public.buy_plus((select v from t where k = 'biz'), 'quarter');
do $$
begin
  assert ((select v from res where k = 'm1') ->> 'amount_kobo')::int = 500000 and ((select v from res where k = 'm1') ->> 'sale')::boolean, 'sale price';
  assert ((select v from res where k = 'm2') ->> 'amount_kobo')::int = 500000, 'still the sale price before paying';
  assert ((select v from res where k = 'q') ->> 'amount_kobo')::int = 2500000 and not ((select v from res where k = 'q') ->> 'sale')::boolean, 'quarter not on sale';
end $$;
reset role;

do $$
declare r jsonb;
begin
  r := public.complete_payment((select v from res where k = 'm1') ->> 'reference', 500000);
  assert r ->> 'kind' = 'plus', 'paid: ' || r::text;
  assert (select plus_until from public.businesses where id = (select v from t where k = 'biz')) > now() + interval '29 days', '30 days of Plus';
end $$;

-- Once paid, the sale is used: the next month is full price and the owner no longer sees it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c125-000000000001","role":"authenticated"}', true);
insert into res select 'm3', public.buy_plus((select v from t where k = 'biz'));
do $$
declare s jsonb := public.plus_state((select v from t where k = 'biz'));
begin
  assert ((select v from res where k = 'm3') ->> 'amount_kobo')::int = 1000000, 'full price after the one sale month';
  assert s -> 'sale' = 'null'::jsonb or s -> 'sale' is null, 'sale used: ' || s::text;
end $$;
reset role;

-- Studio enquiries during the sale are marked; the table isn't readable by owners.
insert into public.studio_enquiries (name, business_name, phone) values ('Ada', 'Ada Hair', '+2348031110001');
do $$
begin
  assert (select campaign from public.studio_enquiries where phone = '+2348031110001') = 'test_sale', 'marked';
end $$;

-- After the sale: full price for everyone, nothing public, new enquiries not marked.
update public.promotions set starts_at = now() - interval '3 days', ends_at = now() - interval '1 second';
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c125-000000000002', 'owner125b@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c125-000000000002","role":"authenticated"}', true);
insert into t select 'biz2', public.create_business('Late Studio', 'latestudio125', 'LS', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
insert into res select 'late', public.buy_plus((select v from t where k = 'biz2'));
do $$
begin
  assert ((select v from res where k = 'late') ->> 'amount_kobo')::int = 1000000, 'full price after the sale';
  assert public.plus_sale() is null, 'no sale shown';
  begin
    perform 1 from public.promotions;
    assert false, 'promotions table is not readable';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into public.studio_enquiries (name, business_name, phone) values ('Bisi', 'Bisi Nails', '+2348031110002');
do $$
begin
  assert (select campaign from public.studio_enquiries where phone = '+2348031110002') is null, 'not marked after';
end $$;

rollback;
