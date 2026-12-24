-- Counter money for the statement (20261231900000_counter_money.sql): only what's typed at the counter
-- and isn't recorded anywhere else, owners only, never a number.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c186-000000000001', 'once186@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c186-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Once Glam', 'once186', 'OG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
reset role;
with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values ((select v from t where k = 'biz'), 'once', 'Once drop', 10, 'once_per_drop', 0, now() - interval '5 days', now() + interval '10 days', 14, 'published', false) returning id
) insert into t select 'drop', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'drop'), 'common', 'amount_off', 500000, '₦5,000 off', 10);
select private.build_deck((select v from t where k = 'drop'));
create function pg_temp.claim(p_visitor text, p_phone text) returns uuid language plpgsql as $$
begin
  perform public.claim_on_page(public.create_claim_intent((select v from t where k = 'drop'), 'Ada', false, p_visitor, 'direct') ->> 'token', p_phone);
  return (select id from public.claims where phone = p_phone and drop_id = (select v from t where k = 'drop') and kind = 'drop');
end $$;
insert into t select 'c' || n, pg_temp.claim('v186' || n, '+23480318600' || lpad(n::text, 2, '0')) from generate_series(1, 3) n;
create function pg_temp.book(p_n int, p_claim boolean, p_kobo int, p_at timestamptz) returns uuid language sql as $$
  insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token, price_kobo, price_kind, claim_id, deposit_paid_kobo, deposit_paid_at, deposit_method, deposit_counts)
  values ((select v from t where k = 'biz'), 'Soft glam', 60, p_at, p_at + interval '1 hour', 'Ada', '+23480318600' || lpad(p_n::text, 2, '0'), 'owner', 'arrived',
          private.booking_code(), encode(extensions.gen_random_bytes(12), 'hex'), 2000000, 'fixed',
          case when p_claim then (select v from t where k = 'c' || p_n) end, p_kobo, case when p_kobo is not null then now() end, case when p_kobo is not null then 'transfer' end, true)
  returning id;
$$;
create function pg_temp.bill(p_n int) returns int language sql as $$ select coalesce(bill_amount_kobo, 0) from public.claims where id = (select v from t where k = 'c' || p_n) $$;
create function pg_temp.redeem(p_n int, p_kobo int) returns text language plpgsql as $$
begin
  return public.confirm_redemption((select v from t where k = 'biz'), (select code from public.claims where id = (select v from t where k = 'c' || p_n)), p_kobo) ->> 'kind';
end $$;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  perform pg_temp.redeem(1, 1500000);
  perform pg_temp.book(2, true, 1000000, now());
  perform pg_temp.redeem(2, 1800000);
  perform pg_temp.redeem(3, null);
  r := public.counter_money(biz);
  assert jsonb_array_length(r) = 2, 'nothing typed, nothing listed';
  assert (select sum((x ->> 'kobo')::int) from jsonb_array_elements(r) x) = 1500000 + 800000, 'only what the booking doesn''t hold';
  assert r -> 0 ->> 'name' = 'Ada' and r::text not like '%80318600%', 'a first name, never the number';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c186-000000000099","role":"authenticated"}', true);
  begin
    perform public.counter_money(biz);
    raise 'someone else read it';
  exception when insufficient_privilege then null;
  end;
  assert not has_function_privilege('anon', 'public.counter_money(uuid)', 'execute'), 'never anonymous';
end $$;
rollback;
