-- Tikka Plus for 3 months (docs/PLAN_DEC_2026.md, Step 3): ₦25,000 for 90 days with 3 drops, next to
-- ₦10,000 for 30 days with 1 drop. The 3 drops can be run any time while Plus lasts (one live drop
-- at a time still applies) and run out when it ends.
--
-- * plus_prices.drops: drops included (monthly 1, quarter 3); a 'quarter' row.
-- * buy_plus(p_business, p_plan default 'monthly'): replaces buy_plus(uuid); deployed code calling it
--   with p_business only gets the month, as before.
-- * payments.plus_drops: copied at purchase. complete_payment() still adds the days and the first
--   drop; a trigger adds the others when the payment is marked paid (same expiry: when Plus ends).
-- * plus_state() also returns the 3-month price and how many Plus drops are left.
-- * admin_save_plus_prices(month, extra drop, 3 months).

alter table public.plus_prices add column drops int not null default 1 check (drops between 1 and 12);
insert into public.plus_prices (id, price_kobo, days, drops, extra_drop_kobo) values ('quarter', 2500000, 90, 3, 500000)
on conflict (id) do nothing;

alter table public.payments add column plus_drops int check (plus_drops between 1 and 12);

drop function public.buy_plus(uuid);
create function public.buy_plus(p_business uuid, p_plan text default 'monthly') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pr public.plus_prices%rowtype;
  pay public.payments;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can buy Tikka Plus' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.businesses where id = p_business and (suspended or is_demo)) then
    raise exception 'Not available for this business' using errcode = 'check_violation';
  end if;
  if p_plan not in ('monthly', 'quarter') then
    raise exception 'Unknown plan' using errcode = 'check_violation';
  end if;
  select * into pr from public.plus_prices where id = p_plan and active;
  if not found then
    raise exception 'Tikka Plus is not on sale' using errcode = 'no_data_found';
  end if;
  pay := private.new_payment(p_business, 'plus', pr.price_kobo, null, null, null, null, null);
  update public.payments set plus_days = pr.days, plus_drops = pr.drops where id = pay.id;
  return jsonb_build_object('payment_id', pay.id, 'reference', pay.paystack_reference, 'amount_kobo', pay.amount_kobo, 'plan', p_plan);
end;
$$;
revoke all on function public.buy_plus(uuid, text) from public, anon;
grant execute on function public.buy_plus(uuid, text) to authenticated;

-- The extra drops of a paid Plus payment (complete_payment() gives the first). Runs before
-- complete_payment() moves plus_until, so the expiry is worked out the same way it will be.
create function private.plus_extra_drops() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz;
  i int;
begin
  if new.kind = 'plus' and new.status = 'paid' and old.status is distinct from 'paid' and coalesce(new.plus_drops, 1) > 1 then
    select greatest(coalesce(b.plus_until, now()), now()) + make_interval(days => new.plus_days) into v_until
    from public.businesses b where b.id = new.business_id;
    for i in 2..new.plus_drops loop
      insert into public.drop_vouchers (business_id, tier_id, source, pack_payment_id, expires_at)
      values (new.business_id, (private.paid_tier()).id, 'plus', new.id, v_until);
    end loop;
  end if;
  return new;
end;
$$;
create trigger payments_plus_extra_drops after update of status on public.payments
for each row execute function private.plus_extra_drops();
revoke all on function private.plus_extra_drops() from public, anon, authenticated;

create or replace function public.plus_state(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_business) then
    raise exception 'Not your business' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'until', (select case when plus_until > now() then plus_until end from public.businesses where id = p_business),
    'price_kobo', (select price_kobo from public.plus_prices where id = 'monthly' and active),
    'days', (select days from public.plus_prices where id = 'monthly' and active),
    'quarter_kobo', (select price_kobo from public.plus_prices where id = 'quarter' and active),
    'quarter_days', (select days from public.plus_prices where id = 'quarter' and active),
    'quarter_drops', (select drops from public.plus_prices where id = 'quarter' and active),
    'drop_left', exists (select 1 from public.drop_vouchers v where v.business_id = p_business and v.source = 'plus'
                         and v.used_by_drop_id is null and v.expires_at > now()),
    'drops_left', (select count(*) from public.drop_vouchers v where v.business_id = p_business and v.source = 'plus'
                   and v.used_by_drop_id is null and v.expires_at > now()),
    'domain', (select jsonb_build_object('domain', r.domain, 'status', r.status, 'at', r.created_at) from public.domain_requests r
               where r.business_id = p_business and r.status in ('new', 'contacted') limit 1));
end;
$$;

create function public.admin_save_plus_prices(p_price_kobo int, p_extra_drop_kobo int, p_quarter_kobo int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if p_price_kobo <= 0 or p_extra_drop_kobo <= 0 or p_quarter_kobo <= 0 then
    raise exception 'Prices must be above zero' using errcode = 'check_violation';
  end if;
  update public.plus_prices set price_kobo = p_price_kobo, extra_drop_kobo = p_extra_drop_kobo where id = 'monthly';
  update public.plus_prices set price_kobo = p_quarter_kobo, extra_drop_kobo = p_extra_drop_kobo where id = 'quarter';
end;
$$;
revoke all on function public.admin_save_plus_prices(int, int, int) from public, anon;
grant execute on function public.admin_save_plus_prices(int, int, int) to authenticated;
