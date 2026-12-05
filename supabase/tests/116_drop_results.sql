-- Drop results (20261231160000): a Plus drop's fee says 'plus'; "Share my Tikka" taps count once
-- per visitor per day and never from the team; booking money and shares come back to the owner.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c116-000000000001', 'owner116@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c116-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Results Studio', 'resultsstudio116', 'RS', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d uuid;
  vid uuid;
begin
  insert into public.drop_vouchers (business_id, tier_id, source, expires_at)
  values (biz, (private.paid_tier()).id, 'plus', now() + interval '30 days') returning id into vid;
  insert into public.drops (business_id, slug, title, total_cards, starts_at, ends_at, status, paid_with, voucher_id)
  values (biz, 'results', 'Results', 10, now() - interval '1 day', now() + interval '6 days', 'published', 'voucher', vid) returning id into d;
  insert into t values ('drop', d);

  perform public.record_drop_event(d, 'share', 'direct', 'visitor-a');
  perform public.record_drop_event(d, 'share', 'direct', 'visitor-a');
  perform public.record_drop_event(d, 'share', 'direct', 'visitor-b');
  perform public.record_drop_event(d, 'share', 'direct', 'visitor-c', null, '00000000-0000-4000-c116-000000000001');
  assert (select count(*) from public.events where drop_id = d and type = 'share') = 2, 'one share per visitor per day, none from the team';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c116-000000000001","role":"authenticated"}', true);
do $$
declare r jsonb := public.get_drop_report_data((select v from t where k = 'drop'));
begin
  assert r -> 'fee' ->> 'kind' = 'plus', 'fee: ' || (r -> 'fee')::text;
  assert (r ->> 'shares')::int = 2, 'shares: ' || r::text;
  assert (r ->> 'booking_kobo')::int = 0 and (r ->> 'bookings')::int = 0, 'no bookings yet: ' || r::text;
end $$;
reset role;

rollback;
