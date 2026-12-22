-- The assistant's name (20261231700000_assistant_name.sql): owners only, any name up to 24, no links or numbers.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c166-000000000001', 'owner166@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c166-000000000002', 'stranger166@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c166-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Named Glam', 'namedglam166', 'NG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
do $$
declare
  b uuid := (select v from t where k = 'biz');
begin
  assert public.set_assistant_name(b, '  Mama   Ada ') = '{"kind":"saved","name":"Mama Ada"}'::jsonb, 'saved and tidied';
  assert public.set_assistant_name(b, 'Ọlá') ->> 'kind' = 'saved', 'Yoruba letters are fine';
  assert public.set_assistant_name(b, 'J') ->> 'kind' = 'saved', 'one letter is a name';
  assert public.set_assistant_name(b, 'Ada 2.0 ✨') ->> 'kind' = 'saved', 'numbers and emoji are fine';
  assert public.set_assistant_name(b, 'Abcdefghijklmnopqrstuvwxy') ->> 'kind' = 'bad', 'too long';
  assert public.set_assistant_name(b, 'usetikka.com') ->> 'kind' = 'bad', 'no links';
  assert public.set_assistant_name(b, 'Call 08031234567') ->> 'kind' = 'bad', 'no phone numbers';
  assert public.set_assistant_name(b, 'T''Challa-Jo') ->> 'kind' = 'saved', 'apostrophes and hyphens';
end $$;
reset role;
do $$ begin
  assert (select assistant_name from public.businesses where id = (select v from t where k = 'biz')) = 'T''Challa-Jo', 'the last good one is kept';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c166-000000000002","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.set_assistant_name((select v from t where k = 'biz'), 'Stranger');
    assert false, 'a stranger renamed it';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Back to Spark: empty or "spark".
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c166-000000000001","role":"authenticated"}', true);
do $$ begin
  assert public.set_assistant_name((select v from t where k = 'biz'), '') ->> 'name' = 'Spark', 'empty is Spark';
end $$;
reset role;
do $$ begin
  assert (select assistant_name from public.businesses where id = (select v from t where k = 'biz')) is null, 'stored as empty';
end $$;

rollback;
