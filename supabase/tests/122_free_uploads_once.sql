-- The free photos are uploads, once (20261231230000_free_uploads_once.sql, decided 8 Dec 2026):
-- 20 free uploads in all; removing one never gives it back; Tikka Plus adds 60 a month; when Plus
-- ends there's nothing free to go back to. The room for 60 (a paid drop) is still what the page holds.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c122-000000000001', 'owner122@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c122-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Once Studio', 'oncestudio122', 'OS', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;

create function pg_temp.add(p_biz uuid, p_n int) returns void language plpgsql as $$
begin
  for i in 1..p_n loop
    insert into public.business_portfolio (business_id, kind, image_path, thumb_path) values (p_biz, 'photo', 'o' || i || '.webp', 'o' || i || '-t.webp');
  end loop;
end;
$$;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  room jsonb;
begin
  room := private.portfolio_room(biz);
  assert (room ->> 'items')::int = 20 and (room ->> 'allowance')::int = 20 and (room ->> 'used')::int = 0, 'free: ' || room::text;

  -- 12 uploads, 5 removed: 8 free uploads left, whatever's on the page.
  perform pg_temp.add(biz, 12);
  delete from public.business_portfolio where id in (select id from public.business_portfolio where business_id = biz limit 5);
  room := private.portfolio_room(biz);
  assert (room ->> 'items')::int = 7 + 8 and (room ->> 'used')::int = 12, '8 left: ' || room::text;

  perform pg_temp.add(biz, 8);
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'a 21st free upload';
  exception when check_violation then
    assert sqlerrm like 'You''ve used your 20 free uploads%', 'says why: ' || sqlerrm;
  end;

  -- Removing photos never gives a free upload back.
  delete from public.business_portfolio where business_id = biz;
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'an upload after removing everything';
  exception when check_violation then null;
  end;
end $$;

-- Plus: 60 new uploads this month (the free ones were made before it started).
update public.portfolio_adds set at = now() - interval '40 days' where business_id = (select v from t where k = 'biz');
update public.businesses set plus_until = now() + interval '30 days' where id = (select v from t where k = 'biz');
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert (private.portfolio_room(biz) ->> 'items')::int = 60, '60 with Plus: ' || private.portfolio_room(biz)::text;
  perform pg_temp.add(biz, 60);
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'a 61st upload this month';
  exception when check_violation then null;
  end;
end $$;

-- Plus ends: everything stays, and there are no free uploads to go back to, even after removing some.
update public.businesses set plus_until = now() - interval '1 minute' where id = (select v from t where k = 'biz');
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert (select count(*) from public.business_portfolio where business_id = biz) = 60, 'nothing removed';
  delete from public.business_portfolio where id in (select id from public.business_portfolio where business_id = biz limit 50);
  assert (private.portfolio_room(biz) ->> 'items')::int = 10, 'no room: ' || private.portfolio_room(biz)::text;
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'an upload after Plus ended';
  exception when check_violation then
    assert sqlerrm like 'You''ve used your 20 free uploads%', 'get Plus: ' || sqlerrm;
  end;
end $$;

-- Photos from before uploads were counted: what's on the page counts as uploaded.
delete from public.portfolio_adds where business_id = (select v from t where k = 'biz');
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert (private.portfolio_room(biz) ->> 'items')::int = 20 and (private.portfolio_room(biz) ->> 'used')::int = 10, 'page counts: ' || private.portfolio_room(biz)::text;
end $$;

rollback;
