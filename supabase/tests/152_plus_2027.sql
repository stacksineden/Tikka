-- The 2027 prices (20261231550000), as the three plans left them (20261231995000): a month of Tikka
-- Plus is ₦10,000, 3 months (of Tikka Pro) ₦65,000; the Christmas sale ends on 21 December 2026.
begin;

-- Full prices, whatever sale is on today.
delete from public.promotions where id <> 'christmas_2026';

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c152-000000000001', 'owner152@test.tikka', 'authenticated', 'authenticated');

do $$
begin
  assert (select price_kobo = 1000000 and days = 30 and drops = 1 and active from public.plus_prices where id = 'monthly'), 'a month is ₦10,000';
  assert (select price_kobo = 6500000 and days = 90 and drops = 3 and active from public.plus_prices where id = 'quarter'), '3 months is ₦65,000';
  assert (select ends_at = '2026-12-21 00:00+01' from public.promotions where id = 'christmas_2026'), 'the sale ends on 21 December';
end $$;

-- Outside the sale, the owner pays the new prices.
delete from public.promotions;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c152-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('New Prices', 'newprices152', 'NP', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
insert into res select 'month', public.buy_plus((select v from t where k = 'biz'), 'monthly');
insert into res select 'quarter', public.buy_plus((select v from t where k = 'biz'), 'quarter');
do $$
declare s jsonb := public.plus_state((select v from t where k = 'biz'));
begin
  assert ((select v from res where k = 'month') ->> 'amount_kobo')::int = 1000000, 'month at ₦10,000';
  assert ((select v from res where k = 'quarter') ->> 'amount_kobo')::int = 6500000, 'quarter at ₦65,000';
  assert (s ->> 'price_kobo')::int = 1000000 and (s ->> 'quarter_kobo')::int = 6500000, 'the Plus page: ' || s::text;
end $$;
reset role;

rollback;
