-- One payment, counted once (24 Dec 2026). A customer paid ₦15,000 on their booking, then
-- "What did they spend?" at the counter was answered ₦15,000 too, so Tikka had ₦30,000,
-- and the drop's results and the homepage total added both.
--
-- What the owner types at the counter is what the visit cost in all, not another payment. So it's kept as
-- typed (claims.spent_typed_kobo), and claims.bill_amount_kobo, which every total adds up, is only the
-- part that isn't recorded anywhere else: on the visit's booking, a sale or a payment link. It's worked
-- out again whenever either side changes, so the order doesn't matter, and money taken off the booking
-- comes back to the counter's amount. Bookings are never changed.
--
-- A Tikka's visit, as the client book joins it (buildClients()): the booking or payment link made with the
-- Tikka, else a booking or sale for the same number on the day (WAT) it was used.

alter table public.claims add column spent_typed_kobo int check (spent_typed_kobo >= 0);
comment on column public.claims.spent_typed_kobo is 'What the owner or staff typed for the visit, in all.';
comment on column public.claims.bill_amount_kobo is 'The part of spent_typed_kobo that is not on a booking, sale or payment link.';

-- Money recorded for a Tikka's visit outside the counter. p_linked: true only what's connected to the
-- Tikka, false only what isn't (same number, same day), null both.
create function private.visit_money(p_business uuid, p_claim uuid, p_phone text, p_used_at timestamptz, p_linked boolean) returns bigint
language sql stable security definer set search_path = '' as $$
  with day as (select (p_used_at at time zone 'Africa/Lagos')::date as d),
  bk as (
    select case when b.deposit_mode = 'test' then 0 else coalesce(b.deposit_paid_kobo, 0) end
           + coalesce((select sum(sp.kobo) from public.sales s join public.sale_payments sp on sp.sale_id = s.id where s.booking_id = b.id), 0) as kobo,
           coalesce(b.claim_id = p_claim, false) as linked
    from public.bookings b, day
    where b.business_id = p_business and b.status in ('booked', 'arrived')
      and (b.claim_id = p_claim
        or (b.claim_id is null and p_phone is not null and b.phone = p_phone and (b.starts_at at time zone 'Africa/Lagos')::date = day.d))
  ),
  sl as (
    select (select coalesce(sum(sp.kobo), 0) from public.sale_payments sp where sp.sale_id = s.id) as kobo, x.linked
    from public.sales s cross join day
    cross join lateral (select exists (select 1 from public.pay_links l where l.sale_id = s.id and l.claim_id = p_claim) as linked) x
    where s.business_id = p_business and s.booking_id is null
      and (x.linked or (p_phone is not null and s.phone = p_phone and (s.at at time zone 'Africa/Lagos')::date = day.d
           and not exists (select 1 from public.pay_links l where l.sale_id = s.id and l.claim_id is not null)))
      -- Already counted with a booking, or not this customer's visit.
      and not exists (select 1 from public.pay_links l where l.sale_id = s.id and (private.link_on_booking(l.id) or l.paystack_mode = 'test'))
      and not exists (select 1 from public.customer_packages c where c.sale_id = s.id)
      and not exists (select 1 from public.quote_team t where t.member_sale_id = s.id)
      and not exists (select 1 from public.job_passes t where s.id in (t.sale_id, t.member_sale_id))
  ),
  -- Payment links paid before links made sales.
  ln as (
    select l.paid_kobo as kobo, true as linked from public.pay_links l
    where l.claim_id = p_claim and l.status = 'paid' and l.sale_id is null and l.paystack_mode is distinct from 'test'
      and not private.link_on_booking(l.id)
  )
  select coalesce(sum(kobo), 0)::bigint from (select * from bk union all select * from sl union all select * from ln) m
  where p_linked is null or m.linked = p_linked;
$$;

-- What the customer spent on that visit, for the owner's screens: the most either side says.
create function private.visit_spent(p_claim public.claims) returns int
language sql stable security definer set search_path = '' as $$
  select case when p_claim.redeemed_at is null then p_claim.bill_amount_kobo else
    nullif(least(greatest(coalesce(p_claim.spent_typed_kobo, 0), private.visit_money(d.business_id, p_claim.id, p_claim.phone, p_claim.redeemed_at, null)), 2000000000), 0)::int end
  from public.drops d where d.id = p_claim.drop_id;
$$;

create function private.claim_bill_once() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The counter's own function still writes bill_amount_kobo: that's what was typed.
  if tg_op = 'INSERT' then
    new.spent_typed_kobo := coalesce(new.spent_typed_kobo, new.bill_amount_kobo);
  elsif new.spent_typed_kobo is not distinct from old.spent_typed_kobo and new.bill_amount_kobo is distinct from old.bill_amount_kobo then
    new.spent_typed_kobo := new.bill_amount_kobo;
  end if;
  new.bill_amount_kobo := new.spent_typed_kobo;
  if new.spent_typed_kobo > 0 and new.redeemed_at is not null then
    new.bill_amount_kobo := nullif(greatest(new.spent_typed_kobo - private.visit_money(
      (select d.business_id from public.drops d where d.id = new.drop_id), new.id, new.phone, new.redeemed_at, null), 0), 0)::int;
  end if;
  return new;
end;
$$;
create trigger claims_bill_once before insert or update of bill_amount_kobo, spent_typed_kobo, redeemed_at on public.claims
for each row execute function private.claim_bill_once();

-- Money changed on a booking, a sale or a link: the Tikkas used on that visit are worked out again.
create function private.recount_visit(p_business uuid, p_phone text, p_at timestamptz, p_claim uuid) returns void
language sql security definer set search_path = '' as $$
  update public.claims c set spent_typed_kobo = c.spent_typed_kobo
  from public.drops d
  where d.id = c.drop_id and d.business_id = p_business and c.spent_typed_kobo is not null and c.redeemed_at is not null
    and (c.id = p_claim or (c.phone = p_phone and (c.redeemed_at at time zone 'Africa/Lagos')::date = (p_at at time zone 'Africa/Lagos')::date));
$$;

create function private.booking_recounts_visit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.claim_id is distinct from new.claim_id or old.starts_at <> new.starts_at) then
    perform private.recount_visit(old.business_id, old.phone, old.starts_at, old.claim_id);
  end if;
  perform private.recount_visit(new.business_id, new.phone, new.starts_at, new.claim_id);
  return null;
end;
$$;
create trigger booking_visit_counted_once after insert or update of deposit_paid_kobo, status, claim_id, starts_at, deposit_pay_link on public.bookings
for each row execute function private.booking_recounts_visit();

create function private.sale_recounts_visit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_sale uuid;
  s public.sales%rowtype;
  b public.bookings%rowtype;
begin
  if tg_table_name = 'sales' then
    v_sale := new.id;
  elsif tg_op = 'DELETE' then
    v_sale := old.sale_id;
  else
    v_sale := new.sale_id;
  end if;
  select * into s from public.sales where id = v_sale;
  if s.id is null then
    return null;
  end if;
  if s.booking_id is not null then
    select * into b from public.bookings where id = s.booking_id;
    perform private.recount_visit(b.business_id, b.phone, b.starts_at, b.claim_id);
  end if;
  perform private.recount_visit(s.business_id, s.phone, s.at,
    (select l.claim_id from public.pay_links l where l.sale_id = s.id and l.claim_id is not null limit 1));
  return null;
end;
$$;
create trigger sale_payment_counted_once after insert or update or delete on public.sale_payments
for each row execute function private.sale_recounts_visit();
create trigger sale_moved_counted_once after update of booking_id on public.sales
for each row execute function private.sale_recounts_visit();

revoke all on function private.visit_money(uuid, uuid, text, timestamptz, boolean), private.visit_spent(public.claims), private.claim_bill_once(),
  private.recount_visit(uuid, text, timestamptz, uuid), private.booking_recounts_visit(), private.sale_recounts_visit() from public, anon, authenticated;

-- The owner's own correction: the visit in all. Below what's already recorded it answers 'on_booking'.
create or replace function public.set_redemption_amount(p_business uuid, p_amount_kobo int, p_claim uuid default null, p_code text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cl public.claims%rowtype;
  l public.leads%rowtype;
  bill int := nullif(p_amount_kobo, 0);
  v_there bigint;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can change what a customer spent' using errcode = 'insufficient_privilege';
  end if;
  if p_amount_kobo is null or p_amount_kobo < 0 or p_amount_kobo > 1000000000 then
    return jsonb_build_object('kind', 'bad_amount');
  end if;
  if p_claim is not null then
    select c.* into cl from public.claims c join public.drops d on d.id = c.drop_id
    where c.id = p_claim and d.business_id = p_business for update of c;
  else
    select c.* into cl from public.claims c join public.drops d on d.id = c.drop_id
    where c.code = private.clean_code(p_code) and d.business_id = p_business for update of c;
  end if;
  if not found then
    return jsonb_build_object('kind', 'unknown');
  end if;
  if cl.redeemed_at is null then
    return jsonb_build_object('kind', 'not_used', 'code', cl.code);
  end if;
  if cl.redeemed_at < now() - interval '30 days' then
    return jsonb_build_object('kind', 'too_late', 'code', cl.code);
  end if;

  -- Already on their booking, a sale or a payment link: this can say they spent more, never less.
  v_there := private.visit_money(p_business, cl.id, cl.phone, cl.redeemed_at, null);
  if v_there > coalesce(bill, 0) then
    return jsonb_build_object('kind', 'on_booking', 'code', cl.code, 'amount_kobo', v_there);
  end if;

  update public.claims set spent_typed_kobo = bill, bill_set_at = now(), bill_set_by = auth.uid() where id = cl.id;
  -- The live feed's "redeemed" line: written with redeemed_at, in the same transaction (same time).
  update public.events set amount_kobo = bill
  where drop_id = cl.drop_id and type = 'redeemed' and created_at = cl.redeemed_at and first_name is not distinct from cl.first_name;

  select * into l from public.leads where id = cl.lead_id;
  return jsonb_build_object('kind', 'saved', 'code', cl.code, 'claim_id', cl.id, 'amount_kobo', coalesce(bill, 0),
                            'name', private.shown_name(cl.first_name, l.wa_profile_name));
end;
$$;

-- A used code at the counter and the Leads list show what the visit cost, wherever it was recorded.
create or replace function private.code_check(p_business uuid, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := private.clean_code(p_code);
  cl public.claims%rowtype;
  d public.drops%rowtype;
  l public.leads%rowtype;
  rw public.rewards%rowtype;
  came_before boolean;
begin
  select * into cl from public.claims where claims.code = v_code;
  if not found then
    return jsonb_build_object('kind', 'unknown', 'code', v_code);
  end if;
  select * into d from public.drops where id = cl.drop_id;
  if d.business_id <> p_business then
    return jsonb_build_object('kind', 'wrong_business', 'code', v_code);
  end if;
  select * into l from public.leads where id = cl.lead_id;
  if cl.redeemed_at is not null then
    return jsonb_build_object('kind', 'already_used', 'code', v_code, 'at', cl.redeemed_at,
                              'name', private.shown_name(cl.first_name, l.wa_profile_name),
                              'spent_kobo', private.visit_spent(cl),
                              'can_set_spent', cl.redeemed_at >= now() - interval '30 days');
  end if;
  if cl.kind = 'drop' then
    select r.* into rw from public.cards k join public.rewards r on r.id = k.reward_id where k.id = cl.card_id;
  end if;
  if cl.expires_at <= now() then
    return jsonb_build_object(
      'kind', 'expired', 'code', v_code, 'at', cl.expires_at,
      'name', private.shown_name(cl.first_name, l.wa_profile_name),
      'reward', case when cl.kind = 'drop' then rw.title else d.bounce_back ->> 'title' end,
      'more_time', private.more_time_until(cl));
  end if;
  -- Quiet-day drops: only on their days (1 = Monday … 7 = Sunday, in WAT). Bounce-backs work any day.
  if cl.kind = 'drop' and coalesce(array_length(d.valid_weekdays, 1), 0) > 0
     and not (extract(isodow from now() at time zone 'Africa/Lagos')::int = any (d.valid_weekdays)) then
    return jsonb_build_object('kind', 'wrong_day', 'code', v_code, 'days', to_jsonb(d.valid_weekdays));
  end if;

  select exists (
    select 1 from public.claims o join public.drops od on od.id = o.drop_id
    where o.lead_id = cl.lead_id and o.id <> cl.id and o.redeemed_at is not null and od.business_id = p_business
  ) into came_before;

  return jsonb_build_object(
    'kind', 'valid',
    'code', v_code,
    'claim_kind', cl.kind,
    'name', private.shown_name(cl.first_name, l.wa_profile_name),
    'reward', case when cl.kind = 'drop' then rw.title else d.bounce_back ->> 'title' end,
    'tier', case when cl.kind = 'drop' then rw.tier else 'common' end,
    'card_name', case when cl.kind = 'drop' then private.card_name(d.id) end,
    'expires_at', cl.expires_at,
    'action', case when cl.kind = 'drop' and rw.kind = 'action' then rw.action_text end,
    'terms', case when cl.kind = 'drop' then rw.terms end,
    'suggested_status', case when came_before or cl.kind = 'bounce_back' then 'returning' else 'new' end,
    'planned_visit_date', cl.planned_visit_date,
    'planned_visit_part', cl.planned_visit_part
  ) || case when cl.counter_check and cl.counter_checked_at is null then
    jsonb_build_object('whatsapp_check', jsonb_build_object(
      'tries_left', greatest(private.counter_tries_per_day() - private.counter_fails_today(cl.id), 0)))
  else '{}'::jsonb end;
end;
$$;

create or replace function public.get_leads(p_business uuid)
returns table (
  claim_id uuid, lead_id uuid, drop_id uuid, first_name text, profile_name text, phone text, source text,
  is_new_lead boolean, claimed_at timestamptz, expires_at timestamptz, redeemed_at timestamptz, bill_amount_kobo int,
  planned_visit_date date, planned_visit_part text, tier text, reward text, marketing_opt_in boolean, last_followup_at timestamptz,
  phone_confirmed boolean, counter_checked boolean, extended_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sees leads' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, l.id, c.drop_id, c.first_name, l.wa_profile_name, c.phone, c.source,
           c.is_new_lead, c.claimed_at, c.expires_at, c.redeemed_at, private.visit_spent(c),
           c.planned_visit_date, c.planned_visit_part, r.tier, r.title, l.marketing_opt_in, l.last_followup_at,
           c.phone_confirmed, c.counter_checked_at is not null, c.extended_at
    from public.claims c
    join public.leads l on l.id = c.lead_id
    join public.drops d on d.id = c.drop_id
    join public.cards k on k.id = c.card_id
    join public.rewards r on r.id = k.reward_id
    where d.business_id = p_business and c.kind = 'drop'
    order by c.claimed_at desc;
end;
$$;

-- The drop's results: the same money, once.
create or replace function public.get_drop_report_data(p_drop uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.drops%rowtype;
  v public.drop_vouchers%rowtype;
begin
  select * into d from public.drops where id = p_drop;
  if not found or not private.is_owner(d.business_id) then
    raise exception 'Only the owner sees the report' using errcode = 'insufficient_privilege';
  end if;
  select * into v from public.drop_vouchers where id = d.voucher_id;
  return jsonb_build_object(
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', c.kind,
        'redeemed', c.redeemed_at is not null,
        'bill_kobo', c.bill_amount_kobo,
        'customer_status', c.customer_status,
        'reward_kind', coalesce(r.kind, d.bounce_back ->> 'kind', 'percent_off'),
        'reward_value', coalesce(r.value, (d.bounce_back ->> 'value')::numeric),
        'cost_kobo', r.cost_kobo))
      from public.claims c
      left join public.cards k on k.id = c.card_id
      left join public.rewards r on r.id = k.reward_id
      where c.drop_id = p_drop), '[]'),
    'fee', case
      when d.paid_with = 'payment' then jsonb_build_object('kind', 'paid', 'amount_kobo',
        (select coalesce(sum(p.amount_kobo), 0) from public.payments p where p.drop_id = p_drop and p.status = 'paid'))
      when v.source = 'plus' then jsonb_build_object('kind', 'plus')
      when v.source = 'pack' then jsonb_build_object('kind', 'pack')
      when v.source = 'guarantee' then jsonb_build_object('kind', 'earned')
      when v.source = 'admin' then jsonb_build_object('kind', 'gift')
      when v.source = 'paid' then jsonb_build_object('kind', 'paid', 'amount_kobo', (select t.price_kobo from public.drop_tiers t where t.id = v.tier_id))
      else jsonb_build_object('kind', 'free')
    end,
    'booking_kobo', coalesce((
      select sum(
        case when b.deposit_pay_link is not null and exists (select 1 from public.pay_links pl where pl.id = b.deposit_pay_link and pl.claim_id is not null)
             then 0 else coalesce(b.deposit_paid_kobo, 0) end
        + coalesce((select sum(sp.kobo) from public.sales s join public.sale_payments sp on sp.sale_id = s.id where s.booking_id = b.id), 0))
      from public.bookings b join public.claims c on c.id = b.claim_id
      where c.drop_id = p_drop), 0)
      -- Typed at the counter too, and already on a booking or sale that isn't connected to the Tikka.
      + coalesce((
      select sum(least(c.spent_typed_kobo - coalesce(c.bill_amount_kobo, 0),
                       private.visit_money(d.business_id, c.id, c.phone, c.redeemed_at, false)))
      from public.claims c
      where c.drop_id = p_drop and c.kind = 'drop' and c.redeemed_at is not null and c.spent_typed_kobo is not null), 0),
    'bookings', (select count(*) from public.bookings b join public.claims c on c.id = b.claim_id where c.drop_id = p_drop and b.status not in ('cancelled', 'held')),
    'shares', (select count(*) from public.events e where e.drop_id = p_drop and e.type = 'share')
  );
end;
$$;

-- The visits already recorded twice. What was typed stays in spent_typed_kobo.
update public.claims set spent_typed_kobo = bill_amount_kobo where bill_amount_kobo is not null;
