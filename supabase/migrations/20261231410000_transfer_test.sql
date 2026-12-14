-- A direct-transfers test for one business (14 Dec 2026). Tikka admin can switch transfers on for a
-- single business (Tikka's own, for the live test) while app_switches.direct_transfers stays off for
-- everyone else. private.transfers_on() is the switch for one business: the main switch, or this
-- business's test. Every place that asked the main switch about a business now asks this instead:
-- how a deposit or payment link is paid (pay_route), Get paid (transfer_state, payout_state) and a
-- payment link's "account waiting for Tikka's check". The public wording (For businesses, help,
-- the sign-in demo) still follows only the main switch.

alter table public.business_payments add column transfer_test boolean not null default false;

create function private.transfers_on(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.direct_transfers_on()
      or coalesce((select transfer_test from public.business_payments where business_id = p_business), false);
$$;

-- Admin: switch the test on or off for one business.
create function public.admin_set_transfer_test(p_business uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  insert into public.business_payments (business_id, enabled, transfer_test) values (p_business, false, coalesce(p_on, false))
  on conflict (business_id) do update set transfer_test = coalesce(p_on, false);
end;
$$;
revoke all on function public.admin_set_transfer_test(uuid, boolean) from public, anon;
grant execute on function public.admin_set_transfer_test(uuid, boolean) to authenticated;

-- How a deposit or payment link is paid.
CREATE OR REPLACE FUNCTION private.pay_route(p_business uuid, p_mode text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when private.payments_problem(p_business) is not null then null
    when private.transfers_on(p_business) and coalesce(p.method, 'transfer') in ('transfer', 'both')
         and o.account_number is not null and o.account_checked_at is not null
         and o.account_checked_at >= coalesce(o.number_set_at, o.account_checked_at) then 'transfer'
    when o.subaccount_code is not null and o.paystack_mode = p_mode
         and (not private.transfers_on(p_business) or coalesce(p.method, 'transfer') in ('card', 'both')) then 'paystack'
  end
  from (select p_business as id) x
  left join public.business_payouts o on o.business_id = x.id
  left join public.business_payments p on p.business_id = x.id;
$function$;

-- Get paid.
CREATE OR REPLACE FUNCTION public.transfer_state(p_business uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.business_payouts%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into o from public.business_payouts where business_id = p_business;
  return jsonb_build_object(
    'on', private.transfers_on(p_business),
    'method', coalesce((select method from public.business_payments where business_id = p_business), 'transfer'),
    'has_number', o.account_number is not null,
    'bank_name', o.bank_name, 'last4', o.account_last4, 'account_name', o.account_name,
    'checked', o.account_number is not null and o.account_checked_at is not null and o.account_checked_at >= coalesce(o.number_set_at, o.account_checked_at),
    'route', private.pay_route(p_business, coalesce(o.paystack_mode, '')),
    'waiting', (select count(*) from public.bookings b where b.business_id = p_business and b.pay_by = 'transfer' and b.status = 'held'
                  and b.transfer_sent_at is not null and b.transfer_answer is null)
             + (select count(*) from public.pay_links p where p.business_id = p_business and p.pay_by = 'transfer' and p.status = 'open'
                  and p.transfer_sent_at is not null and p.transfer_answer is null));
end;
$function$;

CREATE OR REPLACE FUNCTION public.payout_state(p_business uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.business_payouts%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner sets up getting paid' using errcode = 'insufficient_privilege';
  end if;
  select * into o from public.business_payouts where business_id = p_business;
  return jsonb_build_object(
    'problem', private.payments_problem(p_business),
    'max_kobo', coalesce((select max_kobo from public.business_payments where business_id = p_business), 2000000),
    'payout', (select jsonb_build_object('bank_name', o.bank_name, 'last4', o.account_last4, 'account_name', o.account_name,
                                          'confirmed_at', o.confirmed_at, 'mode', o.paystack_mode)
               where o.business_id is not null),
    'kyc', (select jsonb_build_object('status', k.status, 'note', k.review_note, 'id_type', k.id_type,
                                       'registered', k.registered, 'submitted_at', k.submitted_at)
            from public.business_kyc k where k.business_id = p_business),
    'grace_until', (select kyc_grace_until from public.business_payments where business_id = p_business and kyc_grace_until > now()),
    'transfer', jsonb_build_object(
      'on', private.transfers_on(p_business),
      'method', coalesce((select method from public.business_payments where business_id = p_business), 'transfer'),
      'has_number', o.account_number is not null,
      'checked', o.account_number is not null and o.account_checked_at is not null and o.account_checked_at >= coalesce(o.number_set_at, o.account_checked_at),
      'ready', private.pay_route(p_business, 'live') = 'transfer'));
end;
$function$;

-- A payment link (6 arguments; the 8-argument one calls it).
CREATE OR REPLACE FUNCTION public.create_pay_link(p_business uuid, p_amount_kobo integer, p_note text, p_name text, p_claim uuid, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  problem text := private.payments_problem(p_business);
  v_route text := private.pay_route(p_business, coalesce(p_mode, ''));
  o public.business_payouts%rowtype;
  max_k int;
  v_claim uuid;
  v_lead uuid;
  v_first text;
  v_token text;
  v_note text := left(trim(coalesce(p_note, '')), 80);
  v_name text := nullif(left(trim(coalesce(p_name, '')), 30), '');
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner makes pay links' using errcode = 'insufficient_privilege';
  end if;
  if problem is not null then
    return jsonb_build_object('kind', problem);
  end if;
  select * into o from public.business_payouts where business_id = p_business;
  if not found then
    return jsonb_build_object('kind', 'no_account');
  end if;
  if v_route is null then
    -- An account that isn't ready: waiting for Tikka's check, or made with the other Paystack mode.
    return jsonb_build_object('kind', case when o.account_number is not null and private.transfers_on(p_business) then 'account_check' else 'account_again' end);
  end if;
  select max_kobo into max_k from public.business_payments where business_id = p_business;
  if p_amount_kobo is null or p_amount_kobo < 10000 then
    return jsonb_build_object('kind', 'too_small');
  end if;
  if p_amount_kobo > max_k then
    return jsonb_build_object('kind', 'too_big', 'max_kobo', max_k);
  end if;
  if char_length(v_note) < 2 then
    return jsonb_build_object('kind', 'bad_note');
  end if;
  if p_claim is not null then
    select cl.id, cl.first_name, cl.lead_id into v_claim, v_first, v_lead
    from public.claims cl join public.drops d on d.id = cl.drop_id
    where cl.id = p_claim and d.business_id = p_business;
    if v_claim is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
    v_name := v_first;
  end if;
  loop
    v_token := (select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(private.crypto_random() * 31)::int, 1), '') from generate_series(1, 10));
    exit when not exists (select 1 from public.pay_links where token = v_token);
  end loop;
  insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, claim_id, lead_id,
                                subaccount_code, paystack_mode, created_by, pay_by, transfer_account)
  values (p_business, v_token, p_amount_kobo, v_note, v_name, v_claim, v_lead,
          case when v_route = 'paystack' then o.subaccount_code end, case when v_route = 'paystack' then o.paystack_mode end,
          auth.uid(), v_route, case when v_route = 'transfer' then private.transfer_account(p_business) end);
  return jsonb_build_object('kind', 'created', 'token', v_token, 'pay_by', v_route);
end;
$function$;

-- Admin: each business's payments, now with the test.
create or replace function public.admin_payment_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.admin_only();
  return coalesce((
    select jsonb_object_agg(x.business_id, jsonb_build_object(
      'enabled', coalesce(p.enabled, false), 'max_kobo', coalesce(p.max_kobo, 2000000),
      'bank_name', o.bank_name, 'last4', o.account_last4, 'account_name', o.account_name, 'mode', o.paystack_mode,
      'transfer_test', coalesce(p.transfer_test, false), 'has_number', o.account_number is not null))
    from (select business_id from public.business_payments union select business_id from public.business_payouts) x
    left join public.business_payments p on p.business_id = x.business_id
    left join public.business_payouts o on o.business_id = x.business_id), '{}'::jsonb);
end;
$$;
