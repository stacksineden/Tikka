-- Aftercare (20261231710000_aftercare.sql): the owner's own tips by service name, Tikka Plus to write,
-- kept through page saves; follow_up_data() returns them; aftercare marks.
begin;

create temp table t (k text primary key, v uuid);
create temp table res (k text primary key, v jsonb);
grant all on t, res to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c167-000000000001', 'owner167@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c167-000000000002', 'stranger167@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c167-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('After Care', 'aftercare167', 'AC', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
select public.save_services((select v from t where k = 'biz'), '[{"name":"Knotless braids","price_kobo":2500000,"price_kind":"fixed","minutes":240},{"name":"Gele","price_kobo":1000000,"price_kind":"fixed","minutes":60}]');
insert into res select 'free', public.set_aftercare((select v from t where k = 'biz'), 'Knotless braids', 'Sleep with a scarf');
reset role;
update public.businesses set plus_until = now() + interval '30 days' where id = (select v from t where k = 'biz');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c167-000000000001","role":"authenticated"}', true);
insert into res select 'mine', public.set_aftercare((select v from t where k = 'biz'), ' knotless BRAIDS ', E'Sleep with a scarf\nOil your scalp');
insert into res select 'off', public.set_aftercare((select v from t where k = 'biz'), 'Gele', '');
insert into res select 'none', public.set_aftercare((select v from t where k = 'biz'), 'Not a service', 'Tips');
insert into res select 'long', public.set_aftercare((select v from t where k = 'biz'), 'Gele', repeat('x', 501));
-- A page save deletes and re-adds the services: the tips stay.
select public.save_services((select v from t where k = 'biz'), '[{"name":"Knotless braids","price_kobo":2600000,"price_kind":"fixed","minutes":240},{"name":"Gele","price_kobo":1000000,"price_kind":"fixed","minutes":60}]');
insert into res select 'data', public.follow_up_data((select v from t where k = 'biz'));
insert into res select 'mark', to_jsonb(public.mark_follow_up((select v from t where k = 'biz'), '+2348167000001', 'aftercare', '2026-12-21'));
do $$
begin
  assert (select v from res where k = 'free') ->> 'kind' = 'needs_plus', 'writing needs Tikka Plus';
  assert (select v from res where k = 'mine') ->> 'kind' = 'saved', 'saved';
  assert (select v from res where k = 'off') ->> 'kind' = 'saved', 'tips off for gele';
  assert (select v from res where k = 'none') ->> 'kind' = 'not_found', 'only their own services';
  assert (select v from res where k = 'long') ->> 'kind' = 'bad', '500 characters at most';
  assert (select v from res where k = 'data') -> 'aftercare' ->> 'knotless braids' = E'Sleep with a scarf\nOil your scalp', 'kept through the page save: ' || ((select v from res where k = 'data') -> 'aftercare')::text;
  assert (select v from res where k = 'data') -> 'aftercare' ->> 'gele' = '', 'off is kept as empty';
  assert (select v from res where k = 'mark') = 'true'::jsonb, 'an aftercare mark';
end $$;

-- Back to the ready-made tips.
do $$ begin
  assert public.set_aftercare((select v from t where k = 'biz'), 'Gele', null) ->> 'kind' = 'saved', 'cleared';
  assert not (public.follow_up_data((select v from t where k = 'biz')) -> 'aftercare' ? 'gele'), 'no row: ready-made';
end $$;

-- Someone else: refused.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c167-000000000002","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.set_aftercare((select v from t where k = 'biz'), 'Gele', 'Mine now');
    assert false, 'a stranger wrote tips';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.service_aftercare limit 1;
    assert false, 'the table was readable';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
rollback;
