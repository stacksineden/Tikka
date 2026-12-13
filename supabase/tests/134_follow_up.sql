-- Follow up (20261231360000_follow_up.sql): marks, the comeback offer and service gaps are the
-- owner's alone (never staff, never another business); follow_up_data() lists next-visit Tikkas still
-- to use; the 6pm nudge names people waiting and goes once a day; forgetting a person deletes marks.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c134-000000000001', 'owner134@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c134-000000000002', 'staff134@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c134-000000000003', 'admin134@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c134-000000000003';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c134-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Follow Up', 'followup134', 'FU', 'Beauty', 'Oyo', 'Ibadan', 'Bodija', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Soft glam","price_kobo":2600000,"price_kind":"fixed","minutes":90}]');
reset role;
insert into public.business_members (business_id, user_id, role) values ((select v from t where k = 'biz'), '00000000-0000-4000-c134-000000000002', 'staff');
insert into t select 'svc', id from public.business_services where business_id = (select v from t where k = 'biz');

-- A drop: Ada claims today; Bola's Tikka runs out tomorrow; Chi has a next-visit Tikka from 8 days ago.
with d as (
  insert into public.drops (business_id, slug, title, total_cards, eligibility, new_reserved_pct, starts_at, ends_at, validity_days, status, counter_check, bounce_back)
  values ((select v from t where k = 'biz'), 'fu', 'FU', 10, 'once_per_drop', 0, now() - interval '20 days', now() + interval '10 days', 14, 'published', false,
          '{"kind":"free_item","title":"Free lashes with your next makeup","value":null,"validity_days":30,"min_spend_kobo":null}')
  returning id
)
insert into t select 'drop', id from d;
insert into public.rewards (drop_id, tier, kind, value, title, quantity) values ((select v from t where k = 'drop'), 'common', 'amount_off', 500000, '₦5,000 off any makeup', 10);
select private.build_deck((select v from t where k = 'drop'));
do $$
declare
  n text;
  p text;
begin
  foreach n in array array['Ada', 'Bola', 'Chi'] loop
    p := case n when 'Ada' then '+2348134000001' when 'Bola' then '+2348134000002' else '+2348134000003' end;
    if public.claim_on_page(public.create_claim_intent((select v from t where k = 'drop'), n, false, 'v134' || n, 'direct') ->> 'token', p) ->> 'kind' <> 'claimed' then
      raise exception 'claim failed for %', n;
    end if;
  end loop;
end $$;
update public.claims set claimed_at = now() - interval '5 days',
  expires_at = ((now() at time zone 'Africa/Lagos')::date + 1 + time '20:00') at time zone 'Africa/Lagos'
where phone = '+2348134000002';
update public.claims set claimed_at = now() - interval '9 days', redeemed_at = now() - interval '8 days' where phone = '+2348134000003';
insert into public.claims (drop_id, lead_id, phone, first_name, code, view_token, kind, parent_claim_id, is_new_lead, source, claimed_at, expires_at)
select c.drop_id, c.lead_id, c.phone, c.first_name, 'FU-CH4XY', 'vt134chinextvisit', 'bounce_back', c.id, false, c.source, now() - interval '8 days', now() + interval '22 days'
from public.claims c where c.phone = '+2348134000003' and c.kind = 'drop';

-- The owner: the data, marks, the offer and a service gap.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c134-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  d jsonb := public.follow_up_data((select v from t where k = 'biz'));
begin
  assert jsonb_array_length(d -> 'next_visits') = 1 and d -> 'next_visits' -> 0 ->> 'title' = 'Free lashes with your next makeup'
    and not (d -> 'next_visits' -> 0 ->> 'booked')::boolean, 'Chi''s next-visit Tikka: ' || (d -> 'next_visits')::text;
  assert public.mark_follow_up(biz, '+2348134000001', 'claimed', 'x1'), 'marked';
  assert public.mark_follow_up(biz, '+2348134000001', 'claimed', 'x1', true), 'marked again (stays sent)';
  assert not (public.follow_up_data(biz) -> 'marks' -> 0 ->> 'skipped')::boolean, 'sent wins over Done';
  assert not public.mark_follow_up(biz, '0803', 'claimed', 'x2'), 'a real number';
  assert not public.mark_follow_up(biz, '+2348134000001', 'nonsense', 'x2'), 'a known kind';
  assert public.unmark_follow_up(biz, '+2348134000001', 'claimed', 'x1'), 'undone';
  assert public.set_back_offer(biz, '  a free   ₦3,000 add-on '), 'offer saved';
  assert (public.follow_up_data(biz) ->> 'back_offer') = 'a free ₦3,000 add-on', 'offer tidied';
  assert not public.set_back_offer(biz, 'ab'), 'too short';
  assert public.set_back_offer(biz, ''), 'cleared';
  assert public.follow_up_data(biz) -> 'back_offer' = 'null'::jsonb, 'back to the default';
  assert public.set_rebook_days(biz, (select v from t where k = 'svc'), 21), 'gap saved';
  assert (public.follow_up_data(biz) -> 'rebook' ->> (select v from t where k = 'svc')::text)::int = 21, 'gap read back';
  assert not public.set_rebook_days(biz, (select v from t where k = 'svc'), 400), 'a year at most';
  assert public.set_rebook_days(biz, (select v from t where k = 'svc'), null), 'gap cleared';
  assert public.follow_up_data(biz) -> 'rebook' = '{}'::jsonb, 'back to the guess';
end $$;

-- Staff can't.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c134-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.follow_up_data((select v from t where k = 'biz'));
    assert false, 'staff never see the list (rule 4)';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.mark_follow_up((select v from t where k = 'biz'), '+2348134000001', 'claimed', 'x1');
    assert false, 'staff can''t mark';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- The 6pm push: Ada (claimed today), Bola (runs out tomorrow), Chi (next visit waiting a week).
insert into public.push_subscriptions (business_id, user_id, endpoint, p256dh, auth)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c134-000000000001', 'https://push.test/134', repeat('p', 40), 'auth-test-134o');
set local role service_role;
do $$
declare
  r record;
  biz uuid := (select v from t where k = 'biz');
begin
  select * into r from public.follow_up_nudges() x where x.business_id = biz;
  assert r.names @> array['Ada', 'Bola', 'Chi'] and cardinality(r.names) = 3, 'three people waiting: ' || coalesce(r.names::text, 'none');
  assert r::text not like '%8134000%', 'never a number';
  assert public.follow_up_nudge_sent(biz, r.day), 'recorded';
  assert not public.follow_up_nudge_sent(biz, r.day), 'once a day';
  assert not exists (select 1 from public.follow_up_nudges() x where x.business_id = biz), 'not again today';
  assert exists (select 1 from public.follow_up_nudges(true) x where x.business_id = biz), 'unless asked again';
end $$;
reset role;

-- Marked: Ada leaves the push.
insert into public.follow_up_marks (business_id, phone, kind, ref)
select (select v from t where k = 'biz'), phone, 'claimed', id::text from public.claims where phone = '+2348134000001';
set local role service_role;
do $$
declare
  r record;
begin
  select * into r from public.follow_up_nudges(true) x where x.business_id = (select v from t where k = 'biz');
  assert not (r.names @> array['Ada']), 'Ada was messaged: ' || r.names::text;
end $$;
reset role;

-- Forgetting Ada deletes her marks.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c134-000000000003","role":"authenticated"}', true);
select public.admin_forget_person('+2348134000001');
reset role;
do $$
begin
  assert not exists (select 1 from public.follow_up_marks where phone = '+2348134000001'), 'forgotten';
end $$;

rollback;
