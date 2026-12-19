-- Tikka Plus for 3 months (20261231110000): ₦25,000 for 90 days and 3 drops; the month still works
-- the old way; unknown plans are refused.
begin;

-- These check the logic at the prices of the time (2027 prices: 152_plus_2027.sql).
update public.plus_prices set price_kobo = 1000000 where id = 'monthly';
update public.plus_prices set price_kobo = 2500000 where id = 'quarter';

-- Full prices, whatever sale is on today (20261231260000_christmas_sale.sql has its own test).
delete from public.promotions;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c113-000000000001', 'owner113@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c113-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Quarter Studio', 'quarterstudio113', 'QS', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');

do $$
begin
  begin
    perform public.buy_plus((select v from t where k = 'biz'), 'yearly');
    assert false, 'unknown plans are refused';
  exception when check_violation then null;
  end;
end $$;

insert into res select 'month', public.buy_plus((select v from t where k = 'biz'));
insert into res select 'quarter', public.buy_plus((select v from t where k = 'biz'), 'quarter');

do $$
declare s jsonb := public.plus_state((select v from t where k = 'biz'));
begin
  assert (s ->> 'quarter_kobo')::int = 2500000 and (s ->> 'quarter_days')::int = 90 and (s ->> 'quarter_drops')::int = 3, 'state: ' || s::text;
  assert ((select v from res where k = 'month') ->> 'amount_kobo')::int = 1000000, 'a month is ₦10,000';
  assert ((select v from res where k = 'quarter') ->> 'amount_kobo')::int = 2500000, '3 months is ₦25,000';
end $$;
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
  until timestamptz;
begin
  -- 3 months: 90 days and 3 drops that run out when Plus ends.
  r := public.complete_payment((select v from res where k = 'quarter') ->> 'reference', 2500000);
  assert r ->> 'kind' = 'plus', 'paid: ' || r::text;
  select plus_until into until from public.businesses where id = biz;
  assert until between now() + interval '89 days' and now() + interval '91 days', 'about 90 days: ' || until::text;
  assert (select count(*) from public.drop_vouchers where business_id = biz and source = 'plus' and expires_at = until) = 3, '3 drops, ending with Plus';

  -- Then a month on top: 30 more days and 1 more drop.
  r := public.complete_payment((select v from res where k = 'month') ->> 'reference', 1000000);
  assert r ->> 'kind' = 'plus', 'month paid: ' || r::text;
  assert (select count(*) from public.drop_vouchers where business_id = biz and source = 'plus') = 4, 'one more drop';
  assert (select plus_until from public.businesses where id = biz) between until + interval '29 days' and until + interval '31 days', '30 more days';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c113-000000000001","role":"authenticated"}', true);
do $$
declare s jsonb := public.plus_state((select v from t where k = 'biz'));
begin
  assert (s ->> 'drops_left')::int = 4, 'drops left: ' || s::text;
end $$;
reset role;

rollback;
