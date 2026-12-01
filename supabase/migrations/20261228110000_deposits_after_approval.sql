-- Deposits start the moment Tikka approves the owner's ID (1 Dec 2026). Real owners now pick their
-- deposit in setup (or "No deposit for now"); it's saved straight into booking_settings through
-- save_deposit_settings(), which never needed payments to be ready. private.deposit_on() already
-- charges nothing until payments_problem() is clear and there's a bank account, so the saved deposit
-- simply starts when both are true, whichever comes last. Nothing to switch on by hand.
--
-- This records the moment deposits went live, once, so the owner hears about it:
-- * booking_settings.deposit_live_at: when the business first had a deposit, an approved ID and a
--   bank account all at once; deposit_live_seen_at: when the owner closed the card on Today.
-- * private.mark_deposits_live(): sets deposit_live_at the first time it's true; true only then.
--   admin_review_kyc() calls it on approval and says 'deposits_live'; note_deposits_live() is the
--   same for the server after the owner adds their bank account (Get paid), so whichever comes last
--   sends the "You're approved. Deposits are on." web push exactly once.
-- * deposit_live_notice() / seen_deposit_live(): the Today card (owner only).

alter table public.booking_settings
  add column deposit_live_at timestamptz,
  add column deposit_live_seen_at timestamptz;

create function private.mark_deposits_live(p_business uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.booking_settings s set deposit_live_at = now()
  where s.business_id = p_business and s.deposit_live_at is null and s.deposit_mode <> 'off'
    and private.payments_problem(p_business) is null
    and exists (select 1 from public.business_payouts o where o.business_id = p_business);
  return found;
end;
$$;

-- Approving also says whether deposits went live just now (the server then tells the owner).
create or replace function public.admin_review_kyc(p_business uuid, p_approve boolean, p_note text, p_max_kobo int) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  if not exists (select 1 from public.business_kyc where business_id = p_business) then
    return jsonb_build_object('kind', 'nothing_to_review');
  end if;
  if p_approve then
    if p_max_kobo is null or p_max_kobo < 100000 or p_max_kobo > 100000000 then
      return jsonb_build_object('kind', 'bad_limit');
    end if;
    update public.business_kyc set status = 'approved', review_note = null, reviewed_by = auth.uid(), reviewed_at = now()
    where business_id = p_business;
    update public.businesses set verified = true where id = p_business;
    insert into public.business_payments (business_id, enabled, max_kobo, updated_by, kyc_grace_until)
    values (p_business, true, p_max_kobo, auth.uid(), null)
    on conflict (business_id) do update
      set enabled = true, max_kobo = excluded.max_kobo, updated_at = now(), updated_by = auth.uid(), kyc_grace_until = null;
    return jsonb_build_object('kind', 'approved', 'deposits_live', private.mark_deposits_live(p_business));
  end if;
  if p_note is null or trim(p_note) = '' or char_length(trim(p_note)) > 200 then
    return jsonb_build_object('kind', 'needs_note');
  end if;
  update public.business_kyc set status = 'again', review_note = trim(p_note), reviewed_by = auth.uid(), reviewed_at = now()
  where business_id = p_business;
  return jsonb_build_object('kind', 'asked_again');
end;
$$;

-- After the owner adds their bank account (or changes their deposit): did deposits just go live?
-- Server only (the caller has checked the owner).
create function public.note_deposits_live(p_business uuid) returns boolean
language sql security definer set search_path = '' as $$
  select private.mark_deposits_live(p_business);
$$;

-- What the "Deposits are on" web push needs (server only): the business, its deposit, and the
-- phones of people who still own it (never staff).
create function public.deposits_live_alert(p_business uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'business_name', z.name, 'mode', s.deposit_mode, 'percent', s.deposit_percent, 'fixed_kobo', s.deposit_fixed_kobo,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth))
      from public.push_subscriptions p
      join public.business_members m on m.business_id = p.business_id and m.user_id = p.user_id and m.role = 'owner'
      where p.business_id = z.id), '[]'::jsonb))
  from public.businesses z join public.booking_settings s on s.business_id = z.id
  where z.id = p_business;
$$;

-- The Today card, the first time the owner opens Today after deposits went live (two weeks at most).
create function public.deposit_live_notice(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.booking_settings%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into s from public.booking_settings where business_id = p_business;
  if s.deposit_live_at is null or s.deposit_live_seen_at is not null or s.deposit_live_at < now() - interval '14 days' then
    return null;
  end if;
  return jsonb_build_object('live_at', s.deposit_live_at, 'mode', s.deposit_mode, 'percent', s.deposit_percent, 'fixed_kobo', s.deposit_fixed_kobo);
end;
$$;

create function public.seen_deposit_live(p_business uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.booking_settings set deposit_live_seen_at = now() where business_id = p_business and deposit_live_seen_at is null;
end;
$$;

revoke all on function private.mark_deposits_live(uuid) from public, anon, authenticated;
revoke all on function public.note_deposits_live(uuid), public.deposits_live_alert(uuid) from public, anon, authenticated;
grant execute on function public.note_deposits_live(uuid), public.deposits_live_alert(uuid) to service_role;
revoke all on function public.deposit_live_notice(uuid), public.seen_deposit_live(uuid) from public, anon;
grant execute on function public.deposit_live_notice(uuid), public.seen_deposit_live(uuid) to authenticated;
