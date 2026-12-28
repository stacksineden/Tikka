-- Birthday rewards on the day only (20261231994000_birthday_only.sql): 0 days saves and reaches the
-- link and what people are promised; the other choices still save; anything else is refused; someone who
-- joined before keeps their days; owners only.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c199-000000000001', 'own199@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c199-000000000002', 'oth199@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c199-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Kemi Glam', 'kemi199', 'KG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
do $$
declare b uuid := (select v from t where k = 'biz'); d int;
begin
  foreach d in array array[0, 3, 14, 7] loop
    assert public.save_birthday_program(b, '{"kind":"own","text":"Free lashes"}', d, true) ->> 'kind' = 'saved', 'saves ' || d;
  end loop;
  assert public.save_birthday_program(b, '{"kind":"own","text":"Free lashes"}', 1, true) ->> 'kind' = 'bad_days', 'one day';
  assert public.save_birthday_program(b, '{"kind":"own","text":"Free lashes"}', -1, true) ->> 'kind' = 'bad_days', 'less than none';
  assert public.save_birthday_program(b, '{"kind":"own","text":"Free lashes"}', null, true) ->> 'kind' = 'bad_days', 'no days';
end $$;
reset role;
do $$ begin
  assert public.join_birthday((select v from t where k = 'biz'), 'Ada', '+2348031990001', '03-14') -> 'offer' ->> 'days' = '7', 'joined on a week';
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c199-000000000001","role":"authenticated"}', true);
do $$
declare b uuid := (select v from t where k = 'biz');
begin
  assert public.save_birthday_program(b, '{"kind":"own","text":"Free lashes"}', 0, true) ->> 'kind' = 'saved', 'the day only';
  assert public.get_birthday_program(b) ->> 'days' = '0', 'kept';
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c199-000000000002","role":"authenticated"}', true);
do $$ begin
  begin perform public.save_birthday_program((select v from t where k = 'biz'), '{"kind":"own","text":"Free lashes"}', 0, true); assert false, 'owner only'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare b uuid := (select v from t where k = 'biz');
begin
  assert public.birthday_offer(b) ->> 'days' = '0', 'on the link';
  assert public.join_birthday(b, 'Bisi', '+2348031990002', '05-02') -> 'offer' ->> 'days' = '0', 'promised the day only';
  assert (select birthday_reward ->> 'days' from public.client_notes where business_id = b and phone = '+2348031990001') = '7', 'Ada keeps her week';
end $$;
rollback;
