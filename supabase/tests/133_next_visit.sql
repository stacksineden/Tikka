-- The second visit (20261231350000_next_visit.sql): after a Tikka is used at the counter, staff and
-- the owner see the next-visit reward and book the next visit without ever seeing the number; the
-- booking carries the next-visit Tikka; the usual booking checks apply; another business's code finds
-- nothing; a payment link keeps its Tikka in the ledger. And (20261231365000_next_visit_fix.sql) a
-- customer with no next-visit reward still gets the prompt, the booking and the come-back block.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c133-000000000001', 'owner133@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c133-000000000002', 'staff133@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c133-000000000003', 'other133@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c133-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Next Visit', 'nextvisit133', 'NV', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2600000,"price_kind":"fixed","minutes":90}]');
select public.save_booking_settings((select v from t where k = 'biz'), true, 2, 0, 60, '{}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c133-000000000003","role":"authenticated"}', true);
insert into t select 'other', public.create_business('Other Visit', 'othervisit133', 'OV', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

-- Open every day 9 to 6; a staff member.
update public.businesses set hours = '{"weekdays":{"open":true,"from":"09:00","to":"18:00"},"saturday":{"open":true,"from":"09:00","to":"18:00"},"sunday":{"open":true,"from":"09:00","to":"18:00"}}'
where id = (select v from t where k = 'biz');
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c133-000000000002', 'staff');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check, bounce_back)
  values ((select v from t where k = 'biz'), 'xmas', 'Xmas', 10, 'once_per_drop', 0, now() - interval '1 day', now() + interval '10 days', 14, 'published', false,
          '{"kind":"free_item","title":"Free photoshoot with your next makeup","value":null,"validity_days":30,"min_spend_kobo":null}')
  returning id
)
insert into t select 'drop', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'drop'), 'common', 'amount_off', 500000, '₦5,000 off any makeup', 10);
select private.build_deck((select v from t where k = 'drop'));
do $$
begin
  if public.claim_on_page(public.create_claim_intent((select v from t where k = 'drop'), 'Ada', false, 'v133', 'direct') ->> 'token', '+2348133000001') ->> 'kind' <> 'claimed' then
    raise exception 'claim failed';
  end if;
end $$;
insert into t select 'claim', id from public.claims where phone = '+2348133000001' and drop_id = (select v from t where k = 'drop');
create temp table c as select code from public.claims where id = (select v from t where k = 'claim');
grant all on c to anon, authenticated;

-- Staff confirm it, see the prompt (no number), and book the next visit.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c133-000000000002","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  code text := (select code from c);
  p jsonb;
  r jsonb;
  start timestamptz := ((now() at time zone 'Africa/Lagos')::date + 21 + time '10:00') at time zone 'Africa/Lagos';
begin
  r := public.confirm_redemption(biz, code, 2100000, false, null);
  assert r ->> 'kind' = 'redeemed', 'used: ' || r::text;
  p := public.next_visit_prompt(biz, code);
  assert p ->> 'kind' = 'prompt' and p ->> 'name' = 'Ada' and (p ->> 'bookings_on')::boolean, 'the prompt: ' || p::text;
  assert p -> 'reward' ->> 'title' = 'Free photoshoot with your next makeup', 'the next-visit reward waits';
  assert p -> 'next' = 'null'::jsonb, 'nothing booked yet';
  assert p::text not like '%8133000001%', 'never the number';

  assert public.book_next_visit(biz, code, (select v from t where k = 'svc'), now() + interval '30 minutes') ->> 'kind' = 'too_soon', 'not for today';
  assert public.book_next_visit(biz, code, (select v from t where k = 'svc'), start + interval '9 hours') ->> 'kind' = 'closed', 'opening hours apply';
  r := public.book_next_visit(biz, code, (select v from t where k = 'svc'), start);
  assert r ->> 'kind' = 'booked' and r ->> 'reward' = 'Free photoshoot with your next makeup', 'booked with the reward: ' || r::text;
  assert r::text not like '%8133000001%', 'never the number';
  p := public.next_visit_prompt(biz, code);
  assert (p -> 'next' ->> 'starts_at')::timestamptz = start, 'the prompt shows the booked visit';
end $$;
reset role;

do $$
declare
  bb uuid := (select id from public.claims where parent_claim_id = (select v from t where k = 'claim') and kind = 'bounce_back');
begin
  assert (select count(*) from public.bookings where claim_id = bb and source = 'owner' and phone = '+2348133000001' and first_name = 'Ada' and price_kobo = 2600000) = 1,
    'the booking carries the next-visit Tikka, the name and number from the Tikka';
end $$;

-- A second booking doesn't take the reward again; another business's team finds nothing.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c133-000000000002","role":"authenticated"}', true);
do $$
declare
  code text := (select code from c);
  start timestamptz := ((now() at time zone 'Africa/Lagos')::date + 35 + time '11:00') at time zone 'Africa/Lagos';
  r jsonb := public.book_next_visit((select v from t where k = 'biz'), code, (select v from t where k = 'svc'), start);
begin
  assert r ->> 'kind' = 'booked' and r -> 'reward' = 'null'::jsonb, 'the reward stays on the first booking: ' || r::text;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c133-000000000003","role":"authenticated"}', true);
do $$
declare
  code text := (select code from c);
begin
  assert public.next_visit_prompt((select v from t where k = 'other'), code) ->> 'kind' = 'none', 'not their Tikka';
  begin
    perform public.next_visit_prompt((select v from t where k = 'biz'), code);
    assert false, 'only the business''s team';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- A paid payment link made for the Tikka keeps it in the ledger.
insert into public.pay_links (business_id, token, amount_kobo, paid_kobo, note, customer_name, claim_id, status, paid_at, paystack_mode, created_by, subaccount_code)
values ((select v from t where k = 'biz'), 'pl133token', 2100000, 2100000, 'Soft glam', 'Ada', (select v from t where k = 'claim'), 'paid', now(), 'live', '00000000-0000-4000-c133-000000000001', 'ACCT_test133');
do $$
declare
  l jsonb := private.ledger_json((select v from t where k = 'biz')) -> 'pay_links' -> 0;
begin
  assert (l ->> 'claim_id')::uuid = (select v from t where k = 'claim'), 'the link keeps its Tikka: ' || l::text;
end $$;

-- The reason to come back on their own pages: the used Tikka shows the first booked visit and the
-- reward on it; that booking's pass shows the one after it; never the number.
set local role service_role;
do $$
declare
  vt text := (select view_token from public.claims where id = (select v from t where k = 'claim'));
  r jsonb := public.come_back('claim', vt);
  first_bk public.bookings%rowtype;
begin
  select * into first_bk from public.bookings where phone = '+2348133000001' and status = 'booked' order by starts_at limit 1;
  assert r -> 'next' ->> 'token' = first_bk.view_token, 'their next visit: ' || r::text;
  assert r -> 'reward' ->> 'title' = 'Free photoshoot with your next makeup' and (r -> 'reward' ->> 'booked')::boolean, 'the reward, on that booking';
  assert r -> 'loyalty' = 'null'::jsonb, 'no loyalty card without one';
  assert r::text not like '%8133000001%', 'never the number';
  r := public.come_back('booking', first_bk.view_token);
  assert (r -> 'next' ->> 'starts_at')::timestamptz > first_bk.starts_at, 'the pass shows the visit after it';
  assert public.come_back('claim', 'not-a-real-token') is null, 'nothing for a wrong token';
end $$;
reset role;

-- Bisi came in by booking, with no Tikka and no next-visit reward (most customers).
insert into public.bookings (business_id, service_id, service_name, minutes, starts_at, ends_at, first_name, phone, status, source, code, view_token)
values ((select v from t where k = 'biz'), (select v from t where k = 'svc'), 'Soft glam', 90, now() - interval '2 hours', now() - interval '30 minutes',
        'Bisi', '+2348133000002', 'arrived', 'owner', 'BK-ACDEF7', 'tok133bisi');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c133-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  p jsonb := public.next_visit_prompt((select v from t where k = 'biz'), 'BK-ACDEF7');
  r jsonb;
begin
  assert p ->> 'kind' = 'prompt' and p ->> 'name' = 'Bisi' and p -> 'reward' = 'null'::jsonb, 'prompt without a reward: ' || p::text;
  r := public.book_next_visit(biz, 'BK-ACDEF7', (select v from t where k = 'svc'), ((now() at time zone 'Africa/Lagos')::date + 28 + time '11:00') at time zone 'Africa/Lagos');
  assert r ->> 'kind' = 'booked', 'booked without a reward: ' || r::text;
end $$;
reset role;
set local role service_role;
do $$
declare
  r jsonb := public.come_back('booking', 'tok133bisi');
begin
  assert r is not null and r -> 'reward' = 'null'::jsonb and r -> 'next' ->> 'token' is not null, 'come back without a reward: ' || coalesce(r::text, 'null');
end $$;
reset role;

rollback;
