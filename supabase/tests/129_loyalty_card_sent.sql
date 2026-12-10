-- "Sent" on the loyalty card (20261231300000_loyalty_card_sent.sql): the owner marks a card sent and
-- reads when; staff can't do either.
begin;

create temp table t (k text primary key, v uuid);
grant all on t to anon, authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-c129-000000000001', 'owner129@test.tikka', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-c129-000000000002', 'staff129@test.tikka', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c129-000000000001","role":"authenticated"}', true);
insert into t select 'biz', public.create_business('Sent', 'sent129', 'ST', 'Beauty', 'Lagos', 'Lagos', 'Yaba', '#9C3B5C', '#FFFFFF');
reset role;
insert into public.business_members (business_id, user_id, role)
values ((select v from t where k = 'biz'), '00000000-0000-4000-c129-000000000002', 'staff');
insert into public.loyalty_cards (business_id, phone, state)
values ((select v from t where k = 'biz'), '+2348031290001', '{"first_name":"Ada"}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c129-000000000001","role":"authenticated"}', true);
do $$
declare
  biz uuid := (select v from t where k = 'biz');
begin
  assert public.loyalty_cards_sent(biz) = '{}'::jsonb, 'nothing sent yet';
  assert public.mark_loyalty_card_sent(biz, '+2348031290001'), 'marked';
  assert not public.mark_loyalty_card_sent(biz, '+2348031290009'), 'no card, nothing marked';
  assert public.loyalty_cards_sent(biz) ? '+2348031290001', 'Ada shows as sent';
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-c129-000000000002","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.loyalty_cards_sent((select v from t where k = 'biz'));
    assert false, 'staff can''t read it';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.mark_loyalty_card_sent((select v from t where k = 'biz'), '+2348031290001');
    assert false, 'staff can''t mark it';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
