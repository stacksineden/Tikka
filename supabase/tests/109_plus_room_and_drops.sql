-- Tikka Plus, round two (20261229120000_plus_room_and_drops.sql): each month of Plus gives room for 60
-- new uploads on top of what's there, up to 300 in all; removing one doesn't give it back; a new month
-- gives a fresh 60; when Plus ends nothing goes and uploads go back to the free 20. Drops: without Plus
-- (and not a founding member) publishing says get Plus; Plus's own drop goes first; another drop that
-- month costs the extra drop price; season packs are for founding members only.
begin;
-- The free first drop is off by default since 20261231120000_drops_with_plus.sql (test 114); this
-- test checks that path with the /admin switch on.
update public.app_switches set first_drop_free = true;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c109-000000000001', 'owner109@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c109-000000000002', 'admin109@test.tikka', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c109-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c109-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Room Studio', 'roomstudio109', 'RS', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;

-- Prices this test works with (admin changes them live; all rolled back).
update public.drop_tiers set price_kobo = 1000000, founding_price_kobo = 500000 where id = 'medium';
update public.plus_prices set price_kobo = 1000000, extra_drop_kobo = 500000 where id = 'monthly';

create function pg_temp.add(p_biz uuid, p_n int) returns void language plpgsql as $$
begin
  for i in 1..p_n loop
    insert into public.business_portfolio (business_id, kind, image_path, thumb_path) values (p_biz, 'photo', 'p' || i || '.webp', 'p' || i || '-t.webp');
  end loop;
end;
$$;

create function pg_temp.draft(p_slug text, p_total int, p_starts interval) returns jsonb language sql as $$
  select jsonb_build_object('slug', p_slug, 'title', 'Drop ' || p_slug, 'total_cards', p_total,
    'starts_at', now() + p_starts, 'ends_at', now() + p_starts + interval '5 days', 'validity_days', 14,
    'rewards', jsonb_build_array(
      jsonb_build_object('tier', 'legendary', 'kind', 'free_item', 'title', 'Free set', 'quantity', 1),
      jsonb_build_object('tier', 'rare', 'kind', 'percent_off', 'value', 30, 'title', '30% off', 'quantity', 4),
      jsonb_build_object('tier', 'common', 'kind', 'percent_off', 'value', 10, 'title', '10% off', 'quantity', p_total - 5)));
$$;

-- ------------------------------------------------------------- room for photos
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  room jsonb;
begin
  -- Free: 20, then no more.
  perform pg_temp.add(biz, 20);
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'a 21st photo on the free page';
  exception when check_violation then null;
  end;

  -- Plus starts: uploads made since this month of Plus began count towards its 60 (these 20 were
  -- made just now, so 40 are left).
  update public.businesses set plus_until = now() + interval '30 days' where id = biz;
  room := private.portfolio_room(biz);
  assert (room ->> 'items')::int = 60 and (room ->> 'added')::int = 20, 'uploads this month count: ' || room::text;
end $$;

-- The 20 free ones were added just now, inside this Plus month; what counts is uploads since the month
-- started, so move those back before it to test "60 on top".
update public.portfolio_adds set at = now() - interval '40 days' where business_id = (select v from t where k = 'biz');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  room jsonb;
begin
  room := private.portfolio_room(biz);
  assert (room ->> 'items')::int = 80 and (room ->> 'added')::int = 0 and (room ->> 'per_month')::int = 60, '60 on top of 20: ' || room::text;
  perform pg_temp.add(biz, 60);
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'a 61st upload in one month of Plus';
  exception when check_violation then
    assert sqlerrm like 'Up to 60 new photos and videos each month of Plus%', 'says why: ' || sqlerrm;
  end;

  -- Removing one doesn't give an upload back.
  delete from public.business_portfolio where id = (select id from public.business_portfolio where business_id = biz limit 1);
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'removing gave an upload back';
  exception when check_violation then null;
  end;

  -- The plan the editor reads.
  room := public.portfolio_plan(biz);
  assert (room ->> 'plus')::boolean and (room ->> 'added')::int = 60 and (room ->> 'max')::int = 300, 'the plan: ' || room::text;
end $$;

-- A new month of Plus: a fresh 60 (the month counts back from Plus's end).
update public.businesses set plus_until = now() + interval '50 days' where id = (select v from t where k = 'biz');
update public.portfolio_adds set at = now() - interval '15 days' where business_id = (select v from t where k = 'biz') and at > now() - interval '1 day';
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  -- This month started 10 days ago (50 days left: months end in 20 and 50 days).
  assert private.plus_month_start(biz) between now() - interval '10 days 1 minute' and now() - interval '9 days 23 hours', 'the month started 10 days ago';
  perform pg_temp.add(biz, 60);
  assert (select count(*) from public.business_portfolio where business_id = biz) = 139, '79 + 60';
end $$;

-- Never more than 300 in all.
update public.portfolio_adds set at = now() - interval '40 days' where business_id = (select v from t where k = 'biz');
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  -- Pretend there are 299 (an older Plus member).
  perform pg_temp.add(biz, 60);
  update public.portfolio_adds set at = now() - interval '40 days' where business_id = biz;
  perform pg_temp.add(biz, 60);
  update public.portfolio_adds set at = now() - interval '40 days' where business_id = biz;
  perform pg_temp.add(biz, 40);
  assert (select count(*) from public.business_portfolio where business_id = biz) = 299, '299 now';
  perform pg_temp.add(biz, 1);
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'a 301st photo';
  exception when check_violation then
    assert sqlerrm like 'Up to 300 photos and videos%', 'the top limit: ' || sqlerrm;
  end;
end $$;

-- Plus ends: everything stays, and nothing can be added: the free 20 uploads were used long ago
-- (20261231230000_free_uploads_once.sql, test 122).
update public.businesses set plus_until = now() - interval '1 minute' where id = (select v from t where k = 'biz');
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert (select count(*) from public.business_portfolio where business_id = biz) = 300, 'nothing removed';
  assert (private.portfolio_room(biz) ->> 'items')::int = 300, 'no free uploads left';
  begin
    perform pg_temp.add(biz, 1);
    assert false, 'an upload after Plus ended';
  exception when check_violation then null;
  end;
end $$;

-- ------------------------------------------------------------- drops
delete from public.business_portfolio where business_id = (select v from t where k = 'biz');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c109-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  q jsonb;
  d uuid;
begin
  -- The free first drop still goes out free.
  d := public.save_drop_draft(biz, null, pg_temp.draft('first', 40, interval '0'));
  assert public.publish_drop(d) ->> 'source' = 'signup', 'the free first drop';
  perform public.end_drop_early(d);

  -- No Plus: get Plus, at Plus's price; nothing is charged and the drop stays a draft.
  q := public.quote_drop(biz, 40);
  assert q ->> 'kind' = 'plus' and (q ->> 'plus_kobo')::int = 1000000, 'get Plus: ' || q::text;
  d := public.save_drop_draft(biz, null, pg_temp.draft('second', 40, interval '0'));
  insert into t values ('second', d);
  q := public.publish_drop(d);
  assert q ->> 'kind' = 'plus', 'publishing says get Plus: ' || q::text;
  assert (select status = 'draft' and payment_status is null from public.drops where id = d), 'still a draft';
  assert not exists (select 1 from public.payments where drop_id = d), 'no payment';

  -- Not a founding member: no season pack.
  begin
    perform public.buy_pack(biz, 'medium3');
    assert false, 'a pack for someone who isn''t a founding member';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Plus: the month's drop goes first, then every other drop is included (20261231680000_unlimited_drops.sql).
update public.businesses set plus_until = now() + interval '30 days' where id = (select v from t where k = 'biz');
insert into public.drop_vouchers (business_id, tier_id, source, expires_at) values ((select v from t where k = 'biz'), 'medium', 'plus', now() + interval '30 days');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c109-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  q jsonb;
  d uuid;
begin
  q := public.publish_drop((select v from t where k = 'second'));
  assert q ->> 'kind' = 'published' and q ->> 'source' = 'plus', 'the month''s drop: ' || q::text;
  perform public.end_drop_early((select v from t where k = 'second'));

  q := public.quote_drop(biz, 900);
  assert q ->> 'kind' = 'voucher' and (q ->> 'plus_included')::boolean, 'another drop is included: ' || q::text;
  d := public.save_drop_draft(biz, null, pg_temp.draft('third', 40, interval '0'));
  q := public.publish_drop(d);
  assert q ->> 'kind' = 'published' and q ->> 'source' = 'plus', 'published with Plus: ' || q::text;
  assert (select v.source = 'plus' and v.used_by_drop_id = d and v.expires_at = b.plus_until from public.drop_vouchers v join public.businesses b on b.id = v.business_id where v.used_by_drop_id = d), 'its own Plus voucher, ending with Plus';
  perform public.end_drop_early(d);
end $$;
reset role;

-- A founding member is like everyone: drops included with Plus, and no season packs.
update public.business_private set founding_member = true where business_id = (select v from t where k = 'biz');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c109-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert (public.quote_drop(biz, 40) ->> 'plus_included')::boolean, 'founding members: included with Plus';
  begin
    perform public.buy_pack(biz, 'medium3');
    assert false, 'a pack for a founding member';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Admin sets both Plus prices; owners can't.
do $$
begin
  begin
    perform public.admin_save_plus_prices(1200000, 600000);
    assert false, 'an owner set the Plus prices';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c109-000000000002","role":"authenticated"}', true);
select public.admin_save_plus_prices(1200000, 600000);
reset role;
do $$ begin
  assert (select price_kobo = 1200000 and extra_drop_kobo = 600000 from public.plus_prices where id = 'monthly'), 'both saved';
end $$;

rollback;
