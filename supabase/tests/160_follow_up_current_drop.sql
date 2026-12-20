-- Follow up's 6pm push names only the current drop's claimers (20261231630000_follow_up_current_drop.sql):
-- Eve's Tikka from the earlier drop runs out tomorrow too, but only Fay (this drop) is named.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c160-000000000001', 'owner160@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c160-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Current Drop', 'currentdrop160', 'CD', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
reset role;

-- The earlier drop: open while Eve claims, then ended yesterday.
with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values ((select v from t where k = 'biz'), 'old160', 'Old', 10, 'once_per_drop', 0, now() - interval '20 days', now() + interval '5 days', 30, 'published', false)
  returning id
)
insert into t select 'old', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'old'), 'common', 'amount_off', 500000, '₦5,000 off', 10);
select private.build_deck((select v from t where k = 'old'));
do $$
begin
  if public.claim_on_page(public.create_claim_intent((select v from t where k = 'old'), 'Eve', false, 'v160eve', 'direct') ->> 'token', '+2348160000001') ->> 'kind' <> 'claimed' then
    raise exception 'Eve''s claim failed';
  end if;
end $$;
update public.drops set ends_at = now() - interval '1 day' where id = (select v from t where k = 'old');

-- The current drop: Fay claims.
with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check)
  values ((select v from t where k = 'biz'), 'new160', 'New', 10, 'once_per_drop', 0, now() - interval '12 hours', now() + interval '10 days', 14, 'published', false)
  returning id
)
insert into t select 'new', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'new'), 'common', 'amount_off', 500000, '₦5,000 off', 10);
select private.build_deck((select v from t where k = 'new'));
do $$
begin
  if public.claim_on_page(public.create_claim_intent((select v from t where k = 'new'), 'Fay', false, 'v160fay', 'direct') ->> 'token', '+2348160000002') ->> 'kind' <> 'claimed' then
    raise exception 'Fay''s claim failed';
  end if;
end $$;

-- Both claimed days ago and run out tomorrow.
update public.claims set claimed_at = now() - interval '5 days',
  expires_at = ((now() at time zone 'Africa/Lagos')::date + 1 + time '20:00') at time zone 'Africa/Lagos'
where phone in ('+2348160000001', '+2348160000002');

insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c160-000000000001', 'https://push.test/160', repeat('p', 40), 'auth-test-160o');

set local role service_role;
do $$
declare
  r record;
begin
  select * into r from public.follow_up_nudges(true) x where x.business_id = (select v from t where k = 'biz');
  assert r.names = array['Fay'], 'only this drop''s claimer: ' || coalesce(r.names::text, 'none');
end $$;
reset role;

-- With no drop open yet (the newer one still a draft), the last drop to start is the current one.
update public.drops set status = 'draft' where id = (select v from t where k = 'new');
set local role service_role;
do $$
declare
  r record;
begin
  select * into r from public.follow_up_nudges(true) x where x.business_id = (select v from t where k = 'biz');
  assert r.names = array['Eve'], 'the earlier drop is the current one again: ' || coalesce(r.names::text, 'none');
end $$;
reset role;

rollback;
