-- A loyalty reward in the owner's own words (20261231290000_own_loyalty_reward.sql): saved tidy, at
-- most 40 characters, at least 3; the other kinds unchanged.
begin;
do $$
declare
  r jsonb;
begin
  r := private.clean_loyalty_reward(gen_random_uuid(), '{"kind":"own","text":"  Free   photoshoot "}');
  assert r = '{"kind":"own","text":"Free photoshoot"}'::jsonb, 'tidied: ' || r::text;
  r := private.clean_loyalty_reward(gen_random_uuid(), jsonb_build_object('kind', 'own', 'text', repeat('a', 60)));
  assert char_length(r ->> 'text') = 40, 'at most 40 characters';
  begin
    perform private.clean_loyalty_reward(gen_random_uuid(), '{"kind":"own","text":"ab"}');
    assert false, 'too short';
  exception when check_violation then null;
  end;
  assert private.clean_loyalty_reward(gen_random_uuid(), '{"kind":"percent","percent":20}') = '{"kind":"percent","percent":20}'::jsonb, 'percent unchanged';
end $$;
rollback;
