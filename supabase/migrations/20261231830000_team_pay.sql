-- Team pay (docs/TEAM_PAY.md, Tikka Plus phase 5): how each person who does the work is paid, and each
-- time the owner paid them, with the jobs it covered. What's owed is worked out from the bookings
-- (lib/team-pay.ts); a job can be paid only once. Tikka never moves the money. Owners only.

alter table public.booking_people
  add column pay_kind text check (pay_kind in ('share', 'job')),
  add column pay_percent int check (pay_percent between 1 and 100),
  add column pay_kobo int check (pay_kobo between 100 and 1000000000),
  add constraint booking_people_pay check (
    (pay_kind is null and pay_percent is null and pay_kobo is null)
    or (pay_kind = 'share' and pay_percent is not null and pay_kobo is null)
    or (pay_kind = 'job' and pay_kobo is not null and pay_percent is null));

create table public.team_payouts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  person_id uuid not null references public.booking_people (id) on delete cascade,
  at timestamptz not null default now(),
  kobo int not null check (kobo between 100 and 1000000000),
  jobs int not null check (jobs between 1 and 1000),
  -- Counted as spending on Money, unless the owner said not to (or removed it there).
  expense_id uuid references public.expenses (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null
);
create index team_payouts_business on public.team_payouts (business_id, at desc);
create index team_payouts_person on public.team_payouts (person_id);
create index team_payouts_expense on public.team_payouts (expense_id) where expense_id is not null;

-- One row per job: the key is the booking, so no job is ever paid twice.
create table public.team_payout_jobs (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  payout_id uuid not null references public.team_payouts (id) on delete cascade,
  kobo int not null check (kobo >= 0)
);
create index team_payout_jobs_payout on public.team_payout_jobs (payout_id);

alter table public.team_payouts enable row level security;
alter table public.team_payout_jobs enable row level security;
revoke all on public.team_payouts, public.team_payout_jobs from public, anon, authenticated;

/** Everyone who does the work and how they're paid, the jobs already paid, and the last 50 payments. */
create function public.team_pay(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees team pay' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'user_id', p.user_id, 'removed', p.removed_at is not null,
                                          'kind', p.pay_kind, 'percent', p.pay_percent, 'kobo', p.pay_kobo) order by p.created_at, p.name)
      from public.booking_people p
      where p.business_id = p_business and (p.removed_at is null or p.pay_kind is not null)), '[]'::jsonb),
    'paid', coalesce((
      select jsonb_agg(j.booking_id)
      from public.team_payout_jobs j join public.team_payouts t on t.id = j.payout_id
      where t.business_id = p_business), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'person_id', x.person_id, 'name', x.name, 'at', x.at, 'kobo', x.kobo, 'jobs', x.jobs, 'spent', x.expense_id is not null) order by x.at desc)
      from (select t.*, p.name from public.team_payouts t join public.booking_people p on p.id = t.person_id
            where t.business_id = p_business order by t.at desc limit 50) x), '[]'::jsonb));
end;
$$;

/** How someone is paid: 'share' (p_value a whole %), 'job' (p_value kobo for each job), or null for neither. */
create function public.set_person_pay(p_business uuid, p_person uuid, p_kind text, p_value int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sets pay' using errcode = 'insufficient_privilege';
  end if;
  if not private.has_plus(p_business) then
    return 'needs_plus';
  end if;
  if p_kind is not null and p_kind not in ('share', 'job') then
    return 'bad_pay';
  end if;
  if (p_kind = 'share' and coalesce(p_value, 0) not between 1 and 100) or (p_kind = 'job' and coalesce(p_value, 0) not between 100 and 1000000000) then
    return 'bad_pay';
  end if;
  update public.booking_people
  set pay_kind = p_kind,
      pay_percent = case when p_kind = 'share' then p_value end,
      pay_kobo = case when p_kind = 'job' then p_value end
  where id = p_person and business_id = p_business and removed_at is null;
  return case when found then 'saved' else 'not_found' end;
end;
$$;

/**
 * The owner paid someone: p_jobs [{id, kobo}] are the bookings it covers, p_kobo what they paid.
 * Every booking must be this person's, came in, and not paid before; else 'changed' and nothing is saved.
 */
create function public.pay_person(p_business uuid, p_person uuid, p_jobs jsonb, p_kobo int, p_spent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  v_id uuid;
  v_expense uuid;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner marks pay' using errcode = 'insufficient_privilege';
  end if;
  if not private.has_plus(p_business) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  if p_kobo is null or p_kobo not between 100 and 1000000000 then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  if jsonb_typeof(p_jobs) is distinct from 'array' or jsonb_array_length(p_jobs) not between 1 and 1000 then
    return jsonb_build_object('kind', 'no_jobs');
  end if;
  -- One payment at a time for a person, so a double tap can't pay twice.
  perform 1 from public.booking_people where id = p_person and business_id = p_business for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  select count(distinct b.id) into n
  from jsonb_array_elements(p_jobs) j
  join public.bookings b on b.id = (j ->> 'id')::uuid
  where b.business_id = p_business and b.person_id = p_person and b.status = 'arrived'
    and not exists (select 1 from public.team_payout_jobs x where x.booking_id = b.id);
  if n <> jsonb_array_length(p_jobs) then
    return jsonb_build_object('kind', 'changed');
  end if;
  if coalesce(p_spent, false) then
    insert into public.expenses (business_id, kind, kobo, created_by) values (p_business, 'Helper', p_kobo, auth.uid()) returning id into v_expense;
  end if;
  insert into public.team_payouts (business_id, person_id, kobo, jobs, expense_id, created_by)
  values (p_business, p_person, p_kobo, n, v_expense, auth.uid()) returning id into v_id;
  insert into public.team_payout_jobs (booking_id, payout_id, kobo)
  select (j ->> 'id')::uuid, v_id, greatest(0, (j ->> 'kobo')::int) from jsonb_array_elements(p_jobs) j;
  return jsonb_build_object('kind', 'paid', 'id', v_id);
end;
$$;

/** Marked by mistake: the jobs are unpaid again and its spending goes. Never needs Tikka Plus. */
create function public.undo_team_pay(p_business uuid, p_payout uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  t public.team_payouts%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner undoes pay' using errcode = 'insufficient_privilege';
  end if;
  delete from public.team_payouts where id = p_payout and business_id = p_business returning * into t;
  if t.id is null then
    return false;
  end if;
  delete from public.expenses where id = t.expense_id and business_id = p_business;
  return true;
end;
$$;

revoke all on function public.team_pay(uuid) from public, anon;
revoke all on function public.set_person_pay(uuid, uuid, text, int) from public, anon;
revoke all on function public.pay_person(uuid, uuid, jsonb, int, boolean) from public, anon;
revoke all on function public.undo_team_pay(uuid, uuid) from public, anon;
grant execute on function public.team_pay(uuid) to authenticated;
grant execute on function public.set_person_pay(uuid, uuid, text, int) to authenticated;
grant execute on function public.pay_person(uuid, uuid, jsonb, int, boolean) to authenticated;
grant execute on function public.undo_team_pay(uuid, uuid) to authenticated;

-- Money says whose pay a cost was ("Tola's pay").
create or replace function private.ledger_json(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  since timestamptz := now() - interval '400 days';
begin
  return jsonb_build_object(
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'at', s.at, 'name', s.name, 'item', s.item, 'total_kobo', s.total_kobo, 'booking_id', s.booking_id,
          'phone', s.phone, 'receipt_token', s.receipt_token, 'added_label', s.added_label, 'added_kobo', s.added_kobo,
          -- Packages: the sale that bought one, or a visit used from one (nothing to collect).
          'package_id', (select c.id from public.customer_packages c where c.sale_id = s.id limit 1),
          'package_use', (select u.package_id from public.package_uses u where u.sale_id = s.id),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'kobo', p.kobo, 'method', p.method) order by p.at)
                                from public.sale_payments p where p.sale_id = s.id), '[]'::jsonb))
        order by s.at)
      from public.sales s
      where s.business_id = p_business and s.at >= since
        and not exists (select 1 from public.pay_links l where l.sale_id = s.id and private.link_on_booking(l.id))), '[]'::jsonb),
    'expenses', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'kind', e.kind, 'kobo', e.kobo,
          'pay_to', (select p.name from public.team_payouts t join public.booking_people p on p.id = t.person_id where t.expense_id = e.id limit 1)) order by e.at)
      from public.expenses e where e.business_id = p_business and e.at >= since), '[]'::jsonb),
    'regular', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at is null), '[]'::jsonb),
    -- Stopped ones still count on the days before they were stopped. Their own key, so code from before
    -- this never counts them after.
    'stopped', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'kobo', r.kobo, 'every', r.every, 'from', r.starts_at, 'until', r.ended_at) order by r.starts_at)
      from public.regular_costs r where r.business_id = p_business and r.ended_at >= since), '[]'::jsonb),
    'pay_links', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', l.id, 'paid_at', l.paid_at, 'kobo', l.paid_kobo, 'note', l.note, 'claim_id', l.claim_id,
          'name', coalesce(l.customer_name, d.first_name), 'phone', coalesce(l.phone, d.phone)) order by l.paid_at)
      from public.pay_links l left join public.leads d on d.id = l.lead_id
      where l.business_id = p_business and l.status = 'paid' and l.sale_id is null and l.paid_at >= since and l.paystack_mode = 'live'
        and not private.link_on_booking(l.id)), '[]'::jsonb));
end;
$$;

