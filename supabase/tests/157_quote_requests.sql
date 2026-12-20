-- Get a quote: the service switch survives a save; a bride's request is checked, asking again
-- updates it, at most 3 open per number; only quote services take requests; only the owner sees
-- (with the number) and closes them; asking and the alert are server only; a quote closes it;
-- forgetting the person deletes their requests.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c157-000000000001', 'owner157@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c157-000000000002', 'other157@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c157-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Quote Ask', 'quoteask157', 'QA', 'Beauty', 'Lagos', 'Lagos', 'Lekki', '#9C3B5C', '#FFFFFF');

do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  perform public.save_services(biz, '[
    {"name": "Bridal makeup", "price_kind": "ask", "quote": true},
    {"name": "Soft glam", "price_kobo": 2500000, "price_kind": "fixed"}
  ]');
  assert (select quote from public.business_services where business_id = biz and name = 'Bridal makeup'), 'quote kept';
  assert not (select quote from public.business_services where business_id = biz and name = 'Soft glam'), 'off by default';
end $$;

-- Asking is server only.
do $$
begin
  begin
    perform public.request_quote((select v from t where k = 'biz'), '{"service":"Bridal makeup","first_name":"Ada","phone":"+2348031570001"}');
    assert false, 'server only';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$
declare
  biz uuid := (select v from t where k = 'biz');
  base jsonb := jsonb_build_object('service', 'Bridal makeup', 'first_name', 'Ada', 'phone', '+2348031570001',
    'day', ((now() at time zone 'Africa/Lagos')::date + 60)::text, 'place', 'Ikoyi', 'people', 4, 'note', 'Mum and 2 bridesmaids');
  r jsonb;
begin
  assert public.request_quote(biz, base || '{"service":"Soft glam"}') ->> 'problem' = 'not_found', 'only quote services';
  assert public.request_quote(biz, base || '{"first_name":"A"}') ->> 'problem' = 'bad_name', 'needs a name';
  assert public.request_quote(biz, base || '{"phone":"0803"}') ->> 'problem' = 'bad_phone', 'needs a number';
  assert public.request_quote(biz, base || '{"day":"2020-01-01"}') ->> 'problem' = 'bad_day', 'not in the past';
  assert public.request_quote(biz, base || '{"day":"soon"}') ->> 'problem' = 'bad_day', 'a real day';
  assert public.request_quote(biz, base || '{"people":0}') ->> 'problem' = 'bad_people', 'at least one';
  r := public.request_quote(biz, base);
  assert (r ->> 'ok')::boolean and not (r ->> 'again')::boolean, r::text;
  insert into t values ('r1', (r ->> 'id')::uuid);
  -- Asking again updates it.
  r := public.request_quote(biz, base || '{"people":5,"day":""}');
  assert (r ->> 'again')::boolean and (r ->> 'id')::uuid = (select v from t where k = 'r1'), r::text;
  assert (select people = 5 and day is null from public.quote_requests where id = (select v from t where k = 'r1')), 'updated, not sure of the day';
  -- The alert never has the number.
  r := public.quote_request_alert((select v from t where k = 'r1'));
  assert r ->> 'first_name' = 'Ada' and r ->> 'service' = 'Bridal makeup' and r::text not like '%2348031570001%', r::text;

  -- At most 3 open per number.
  perform public.save_services(biz, '[
    {"name": "Bridal makeup", "price_kind": "ask", "quote": true},
    {"name": "Gele", "price_kind": "ask", "quote": true},
    {"name": "Lashes", "price_kind": "ask", "quote": true},
    {"name": "Trial", "price_kind": "ask", "quote": true}
  ]');
  assert (public.request_quote(biz, base || '{"service":"Gele"}') ->> 'ok')::boolean, 'second';
  assert (public.request_quote(biz, base || '{"service":"Lashes"}') ->> 'ok')::boolean, 'third';
  assert public.request_quote(biz, base || '{"service":"Trial"}') ->> 'problem' = 'too_many', 'not a fourth';

  -- A suspended business takes none.
  update public.businesses set suspended = true where id = biz;
  assert public.request_quote(biz, base || '{"phone":"+2348031570009"}') ->> 'problem' = 'not_found', 'suspended';
  update public.businesses set suspended = false where id = biz;
end $$;

-- Someone else can't see or close them.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c157-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.my_quote_requests((select v from t where k = 'biz'));
    assert false, 'not the owner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.close_quote_request((select v from t where k = 'r1'));
    assert false, 'not the owner';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.quote_requests;
    assert false, 'no direct access';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The owner sees them with the number, answers one with a quote and marks one Done (and undoes it).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c157-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
  r jsonb;
  q jsonb;
  gele uuid;
begin
  r := public.my_quote_requests(biz);
  assert jsonb_array_length(r) = 3 and r::text like '%+2348031570001%', r::text;
  q := public.save_quote(biz, null, jsonb_build_object('first_name', 'Ada', 'phone', '+2348031570001', 'title', 'Wedding makeup',
    'starts_at', (now() + interval '60 days')::text, 'whole_day', true,
    'lines', '[{"label":"Bride","kobo":15000000}]'::jsonb, 'deposit_kobo', 0));
  assert public.close_quote_request((select v from t where k = 'r1'), (q ->> 'id')::uuid), 'answered';
  assert not public.reopen_quote_request((select v from t where k = 'r1')), 'a quoted one stays answered';
  select (x ->> 'id')::uuid into gele from jsonb_array_elements(public.my_quote_requests(biz)) x where x ->> 'service' = 'Gele';
  perform public.close_quote_request(gele);
  assert jsonb_array_length(public.my_quote_requests(biz)) = 1, 'done ones leave the list';
  assert public.reopen_quote_request(gele), 'undo';
  assert jsonb_array_length(public.my_quote_requests(biz)) = 2, 'back';
end $$;
reset role;

-- The answered request points at its quote (checked as the test's own role: owners can't read the table).
do $$
begin
  assert (select quote_id is not null from public.quote_requests where id = (select v from t where k = 'r1')), 'linked';
end $$;

-- Forgetting the person deletes their requests.
update public.profiles set is_admin = true where user_id = '00000000-0000-4000-c157-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c157-000000000002","role":"authenticated"}', true);
select public.admin_forget_person('+2348031570001');
reset role;
do $$
begin
  assert not exists (select 1 from public.quote_requests where phone = '+2348031570001'), 'requests forgotten';
end $$;

rollback;
