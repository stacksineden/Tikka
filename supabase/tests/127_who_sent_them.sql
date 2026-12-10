-- "Who sent them?" (20261231280000_who_sent_them.sql): the owner credits a customer for a friend
-- who's new to the business (a booking made just now doesn't count against them), never the friend
-- themself, never someone who isn't a customer, never a friend who was here before, once per friend,
-- owners only.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c127-000000000001', 'owner127@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c127-000000000002', 'staff127@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c127-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Sent', 'sent127', 'ST', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c127-000000000002', 'staff');

-- Ada is a customer (a booking a month ago). Bisi was booked just now (the walk-in being saved).
-- Chi was here last week. Dayo was booked by Ada's link already.
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, code, view_token, status, created_at)
select (select v from t where k = 'biz'), 'Braids', 60, s, s + interval '1 hour', who, ph, 'owner', code, md5('t127' || code), 'arrived', made
from (values ('Ada', '+2348031270001', 'BK-NTAAAA', now() - interval '30 days', now() - interval '30 days'),
             ('Bisi', '+2348031270002', 'BK-NTAAAC', now(), now()),
             ('Chi', '+2348031270003', 'BK-NTAAAD', now() - interval '7 days', now() - interval '7 days')) x(who, ph, code, s, made);
insert into public.loyalty_referrals (business_id, referrer_phone, friend_phone, friend_name)
values ((select v from t where k = 'biz'), '+2348031270001', '+2348031270004', 'Dayo');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c127-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
begin
  r := public.owner_record_referral(biz, '+2348031270002', 'Bisi Ade', '+2348031270001');
  assert r ->> 'kind' = 'saved', 'a new walk-in, sent by Ada: ' || r::text;
  assert public.owner_record_referral(biz, '+2348031270002', 'Bisi', '+2348031270001') ->> 'kind' = 'already', 'once per friend';
  assert public.owner_record_referral(biz, '+2348031270003', 'Chi', '+2348031270001') ->> 'kind' = 'not_new', 'Chi was here last week';
  assert public.owner_record_referral(biz, '+2348031270004', 'Dayo', '+2348031270001') ->> 'kind' = 'already', 'Dayo already came through the link';
  assert public.owner_record_referral(biz, '+2348031270001', 'Ada', '+2348031270001') ->> 'kind' = 'self', 'not themself';
  assert public.owner_record_referral(biz, '+2348031270005', 'Efe', '+2348031270009') ->> 'kind' = 'no_referrer', 'only a customer can send someone';
  assert public.owner_record_referral(biz, 'nope', 'Efe', '+2348031270001') ->> 'kind' = 'bad', 'numbers are checked';
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c127-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.owner_record_referral((select v from t where k = 'biz'), '+2348031270005', 'Efe', '+2348031270001');
    assert false, 'staff can''t record who sent someone';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$
begin
  assert (select count(*) from public.loyalty_referrals where business_id = (select v from t where k = 'biz') and friend_phone = '+2348031270002'
            and referrer_phone = '+2348031270001' and friend_name = 'Bisi' and booking_id is not null) = 1, 'saved with her first name and today''s booking';
end $$;

rollback;
