-- Drops as many as you like with Tikka Plus (decided 22 Dec 2026, docs/PLUS_PHASES.md): Tikka is a
-- tool, so drops aren't sold one at a time. While Plus lasts, a drop with no voucher left is included:
-- publish_drop() makes a 'plus' voucher for it on the spot (ending with Plus) and uses it, so reports,
-- "With Tikka Plus" and everything that reads the voucher's source stay as they were. The rule of one
-- live drop and one scheduled next (window_problem()) is unchanged. The ₦5,000 extra drop
-- (plus_prices.extra_drop_kobo) is no longer charged; the column stays for old rows and admin.
--
-- The drop guarantee ends: with drops included there's no "next drop free" to give. Vouchers it
-- already gave still work. The Tikka Plus guarantee (a month free) is handled by Tikka admin with
-- admin_gift_plus().

create or replace function private.quote(p_business uuid, p_total int) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v public.drop_vouchers;
  t public.drop_tiers%rowtype;
  plus boolean := coalesce((select plus_until > now() from public.businesses where id = p_business), false);
  pr public.plus_prices%rowtype;
  largest int := (select max(max_cards) from public.drop_tiers where active and price_kobo > 0);
begin
  if p_total > largest then
    return jsonb_build_object('kind', 'contact', 'max', largest);
  end if;
  v := private.pick_voucher(p_business, p_total);
  if v.id is not null then
    return jsonb_build_object('kind', 'voucher', 'tier', v.tier_id, 'voucher_id', v.id, 'source', v.source);
  end if;
  select * into t from public.drop_tiers where active and price_kobo > 0 and max_cards >= p_total order by max_cards limit 1;
  if plus then
    -- Included with Plus: no voucher yet; publish_drop() makes one.
    return jsonb_build_object('kind', 'voucher', 'tier', t.id, 'voucher_id', null, 'source', 'plus', 'plus_included', true);
  end if;
  select * into pr from public.plus_prices where id = 'monthly';
  return jsonb_build_object('kind', 'plus', 'tier', t.id, 'plus_kobo', pr.price_kobo);
end;
$$;

create or replace function public.publish_drop(p_drop uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.drops%rowtype;
  problem text;
  q jsonb;
  pay public.payments;
  rewards_total int;
  v_voucher uuid;
begin
  select * into d from public.drops where id = p_drop for update;
  if not found or not private.is_owner(d.business_id) then
    raise exception 'Only the owner can publish' using errcode = 'insufficient_privilege';
  end if;
  if d.status <> 'draft' then
    return jsonb_build_object('kind', 'problem', 'problem', 'already_published');
  end if;
  -- One publish at a time per business, so two tabs can't both pass the window check.
  perform 1 from public.businesses where id = d.business_id for update;

  select coalesce(sum(quantity), 0) into rewards_total from public.rewards where drop_id = d.id;
  if rewards_total <> d.total_cards then
    return jsonb_build_object('kind', 'problem', 'problem', 'rewards_dont_add_up');
  end if;
  problem := private.window_problem(d);
  if problem is not null then
    return jsonb_build_object('kind', 'problem', 'problem', problem);
  end if;

  q := private.quote(d.business_id, d.total_cards);
  if q ->> 'kind' in ('contact', 'plus') then
    return q;
  end if;
  if q ->> 'kind' = 'voucher' then
    v_voucher := (q ->> 'voucher_id')::uuid;
    if v_voucher is null then
      -- Included with Plus: a voucher for this drop, ending when Plus ends.
      insert into public.drop_vouchers (business_id, tier_id, source, expires_at)
      select d.business_id, q ->> 'tier', 'plus', b.plus_until from public.businesses b where b.id = d.business_id
      returning id into v_voucher;
    end if;
    update public.drop_vouchers set used_by_drop_id = d.id, used_at = now() where id = v_voucher;
    perform private.go_live(d.id, q ->> 'tier', 'voucher', v_voucher);
    return jsonb_build_object('kind', 'published', 'source', q ->> 'source', 'tier', q ->> 'tier');
  end if;

  -- Paid (no longer reached: kept for a price kind added later).
  select * into pay from public.payments
  where drop_id = d.id and kind = 'drop' and status = 'pending' and amount_kobo = (q ->> 'amount_kobo')::int and to_tier = q ->> 'tier'
  order by created_at desc limit 1;
  if pay.id is null then
    update public.payments set status = 'abandoned' where drop_id = d.id and kind = 'drop' and status = 'pending';
    pay := private.new_payment(d.business_id, 'drop', (q ->> 'amount_kobo')::int, d.id, null, null, q ->> 'tier', null);
  end if;
  update public.drops set payment_status = 'pending', tier_id = q ->> 'tier' where id = d.id;
  return jsonb_build_object('kind', 'payment', 'payment_id', pay.id, 'reference', pay.paystack_reference,
    'amount_kobo', pay.amount_kobo, 'tier', q ->> 'tier');
end;
$$;

-- The drop guarantee ends: no new "next drop free" vouchers.
create or replace function public.evaluate_due_guarantees() returns int
language sql stable security definer set search_path = '' as $$
  select 0;
$$;

-- Money's 8pm and Sunday alerts are Tikka Plus (docs/PLUS_PHASES.md, 22 Dec 2026): only businesses with Plus on.
create or replace function public.money_alert_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'business_id', b.id,
      'business_name', b.name,
      'ledger', private.ledger_json(b.id),
      'deposits', coalesce((
        select jsonb_agg(jsonb_build_object('at', coalesce(k.deposit_paid_at, k.created_at), 'kobo', k.deposit_paid_kobo, 'name', k.first_name,
                                            'item', k.service_name, 'method', k.deposit_method))
        from public.bookings k where k.business_id = b.id and k.deposit_paid_kobo is not null
          and coalesce(k.deposit_paid_at, k.created_at) > now() - interval '60 days'), '[]'::jsonb),
      'today', coalesce((
        select jsonb_agg(jsonb_build_object('id', k.id, 'starts_at', k.starts_at, 'status', k.status))
        from public.bookings k where k.business_id = b.id and k.status <> 'held'
          and (k.starts_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date), '[]'::jsonb),
      'subscriptions', (
        select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
        from public.push_subscriptions s
        join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
        where s.business_id = b.id))), '[]'::jsonb)
  from public.businesses b
  where not b.suspended and not b.is_demo and b.plus_until > now()
    and exists (select 1 from public.push_subscriptions s
                join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
                where s.business_id = b.id);
$$;

-- The team: Free is the owner and 1 staff member; more staff is Tikka Plus (docs/PLUS_PHASES.md,
-- 22 Dec 2026). Nobody already on a team is removed; without Plus, nobody new is added past one.
create or replace function public.invite_staff(p_business uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  i public.business_invites%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can invite staff' using errcode = 'insufficient_privilege';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    return jsonb_build_object('kind', 'bad_email');
  end if;
  if v_email = lower((select u.email from auth.users u where u.id = auth.uid())) then
    return jsonb_build_object('kind', 'own_email');
  end if;
  if exists (select 1 from public.business_members m join auth.users u on u.id = m.user_id where m.business_id = p_business and lower(u.email) = v_email) then
    return jsonb_build_object('kind', 'already_staff');
  end if;
  if (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff') >= 20 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  -- Without Tikka Plus: one staff member, counting an open invite to someone else.
  if not exists (select 1 from public.businesses b where b.id = p_business and b.plus_until > now())
     and (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff')
       + (select count(*) from public.business_invites v where v.business_id = p_business and v.accepted_at is null
            and v.expires_at > now() and lower(v.email) <> v_email) >= 1 then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  delete from public.business_invites where business_id = p_business and lower(business_invites.email) = v_email and accepted_at is null;
  insert into public.business_invites (business_id, email, invited_by) values (p_business, v_email, auth.uid()) returning * into i;
  return jsonb_build_object('kind', 'invited', 'token', i.token, 'email', i.email, 'expires_at', i.expires_at);
end;
$$;
