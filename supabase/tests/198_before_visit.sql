-- "Before you come" (20261231993000_before_visit.sql): owner only, only their own services, survives a page
-- save, and the pass reads only what the owner saved, only while it's booked.
begin;
create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c198-000000000001', 'own198@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c198-000000000003', 'oth198@test.tikka', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c198-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Bare Glam', 'bare198', 'BG', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');
do $$ declare biz uuid := (select v from t where k = 'biz'); s jsonb := '[{"name": "Soft glam", "price_kobo": 2500000, "price_kind": "fixed", "minutes": 60}]'; begin
  perform public.save_services(biz, s);
  assert public.my_before_visit(biz) = '{}'::jsonb, 'nothing yet';
  assert not public.save_before_visit(biz, '[{"service": "Braids", "notes": "x"}]'), 'not a service of theirs';
  assert not public.save_before_visit(biz, jsonb_build_array(jsonb_build_object('service', 'Soft glam', 'notes', repeat('x', 401)))), 'too long';
  assert not public.save_before_visit(biz, '[]') and not public.save_before_visit(biz, null), 'nothing sent';
  assert public.save_before_visit(biz, '[{"service": " Soft Glam ", "notes": " Clean, bare face "}]'), 'saved';
  perform public.save_services(biz, s);
  assert public.my_before_visit(biz) ->> 'soft glam' = 'Clean, bare face', 'kept after a page save';
  begin perform public.booking_before_visit('x'); assert false, 'server only'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.before_visit; assert false, 'no direct reads'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c198-000000000003","role":"authenticated"}', true);
do $$ declare biz uuid := (select v from t where k = 'biz'); begin
  begin perform public.save_before_visit(biz, '[{"service": "Soft glam", "notes": "x"}]'); assert false, 'owner only'; exception when others then assert sqlerrm <> 'owner only', 'owner only'; end;
  begin perform public.my_before_visit(biz); assert false, 'owner only'; exception when others then assert sqlerrm <> 'owner only', 'owner only'; end;
end $$;
reset role;
insert into public.bookings (business_id, service_name, minutes, starts_at, ends_at, first_name, phone, source, status, code, view_token)
values ((select v from t where k = 'biz'), 'Soft glam', 60, now() + interval '3 days', now() + interval '3 days 1 hour', 'Bisi', '+2348031980001', 'page', 'booked', 'BK-ACDE77', 'aaaaaaaaaaaaaaaaaaaaa198');
set local role service_role;
do $$ begin
  assert public.booking_before_visit('aaaaaaaaaaaaaaaaaaaaa198') = 'Clean, bare face', 'on the pass';
end $$;
reset role;
update public.bookings set status = 'cancelled' where view_token = 'aaaaaaaaaaaaaaaaaaaaa198';
do $$ begin
  assert public.booking_before_visit('aaaaaaaaaaaaaaaaaaaaa198') is null, 'gone once cancelled';
end $$;
rollback;
