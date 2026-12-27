-- Birthdays (20261231980000_birthdays.sql): one link per business; anyone can join; a known number
-- keeps its name and birthday and the answer never says it's known; a promise is kept when the owner
-- changes or pauses the reward; used once a year; owners only.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c194-000000000001', 'own194@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c194-000000000002', 'oth194@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c194-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Kemi Glam', 'kemi194', 'KG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
do $$
declare b uuid := (select v from t where k = 'biz');
begin
  assert public.get_birthday_program(b) is null, 'nothing yet';
  assert public.save_birthday_program(b, '{"kind":"percent","percent":100}', 7, true) ->> 'kind' = 'bad_reward', 'no free visit';
  assert public.save_birthday_program(b, '{"kind":"own","text":"ok"}', 7, true) ->> 'kind' = 'bad_reward', 'too short';
  assert public.save_birthday_program(b, '{"kind":"own","text":"Free lashes"}', 5, true) ->> 'kind' = 'bad_days', 'days';
  assert public.save_birthday_program(b, '{"kind":"own","text":"Free lashes with your birthday glam"}', 7, true) ->> 'kind' = 'saved', 'saved';
  perform public.add_client(b, '+2348031940001', 'Ada Obi');
  assert public.save_client_birthday(b, '+2348031940001', '03-14'), 'at the counter';
  assert not public.save_client_birthday(b, '+2348031940001', '04-31'), 'not a day';
  begin perform public.birthday_offer(b); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform public.join_birthday(b, 'Bisi', '+2348031940002', '05-02'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.birthday_programs; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c194-000000000002","role":"authenticated"}', true);
do $$
declare b uuid := (select v from t where k = 'biz');
begin
  begin perform public.save_birthday_program(b, '{"kind":"own","text":"Free lashes"}', 7, true); assert false, 'owner only'; exception when insufficient_privilege then null; end;
  begin perform public.save_client_birthday(b, '+2348031940001', '03-15'); assert false, 'owner only'; exception when insufficient_privilege then null; end;
  begin perform public.get_birthday_program(b); assert false, 'owner only'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare b uuid := (select v from t where k = 'biz'); known jsonb; fresh jsonb; n public.client_notes%rowtype;
begin
  assert public.join_birthday(b, 'B', '+2348031940002', '05-02') ->> 'kind' = 'bad_name', 'name';
  assert public.join_birthday(b, 'Bisi', '0803', '05-02') ->> 'kind' = 'bad_phone', 'phone';
  assert public.join_birthday(b, 'Bisi', '+2348031940002', '02-30') ->> 'kind' = 'bad_birthday', 'day';
  fresh := public.join_birthday(b, '  Bisi  Ade ', '+2348031940002', '02-29');
  known := public.join_birthday(b, 'Somebody', '+2348031940001', '12-25');
  assert fresh ->> 'kind' = 'saved' and fresh = known, 'the same answer, known or not';
  select * into n from public.client_notes where business_id = b and phone = '+2348031940001';
  assert n.name = 'Ada Obi' and n.birthday = '03-14' and n.birthday_link_at is null and n.birthday_reward is not null, 'nothing they had is changed';
  select * into n from public.client_notes where business_id = b and phone = '+2348031940002';
  assert n.name = 'Bisi Ade' and n.birthday = '02-29' and n.birthday_link_at is not null, 'a new customer';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c194-000000000001","role":"authenticated"}', true);
do $$
declare b uuid := (select v from t where k = 'biz'); x jsonb;
begin
  assert public.save_birthday_program(b, '{"kind":"amount","kobo":500000}', 3, true) ->> 'kind' = 'saved', 'changed';
  assert public.set_birthdays_on(b, false), 'paused';
  x := public.get_client_notes(b) -> '+2348031940002';
  assert x -> 'birthday_reward' -> 'reward' ->> 'text' = 'Free lashes with your birthday glam', 'the promise stays';
  assert public.use_loyalty_reward(b, '+2348031940002', 'birthday', 2027, null, 'Free lashes', 0) ->> 'kind' = 'saved', 'used';
  assert public.use_loyalty_reward(b, '+2348031940002', 'birthday', 2027, null, 'Free lashes', 0) ->> 'kind' = 'used', 'once a year';
  assert public.use_loyalty_reward(b, '+2348031940002', 'birthday', 2028, null, 'Free lashes', 0) ->> 'kind' = 'saved', 'next year';
  assert public.use_loyalty_reward(b, '+2348031940003', 'birthday', 2027, null, 'Free lashes', 0) ->> 'kind' = 'bad', 'no birthday saved';
  assert public.set_birthday_reward_off(b, '+2348031940001', true), 'taken away';
  assert public.use_loyalty_reward(b, '+2348031940001', 'birthday', 2027, null, 'Free lashes', 0) ->> 'kind' = 'bad', 'not theirs any more';
  assert public.mark_follow_up(b, '+2348031940001', 'birthday', '2027-03-14:21'), 'reminder';
end $$;
reset role;
do $$ begin assert public.birthday_offer((select v from t where k = 'biz')) is null and public.join_birthday((select v from t where k = 'biz'), 'Late', '+2348031940009', '01-01') ->> 'kind' = 'closed', 'paused'; end $$;
rollback;
