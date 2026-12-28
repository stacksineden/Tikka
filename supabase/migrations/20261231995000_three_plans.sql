-- Three plans (decided 28 Dec 2026, replacing one Tikka Plus): Free, Tikka Plus (₦10,000 a month) and
-- Tikka Pro (₦25,000 a month, or ₦65,000 for 3 months). Plus and Pro have the same tools; Pro has more
-- space and the whole team. Push this on the day the plans go live: the prices change when it runs.
--
-- * businesses.pro_until, next to plus_until. plus_until stays "has the tools", for either plan, so every
--   check that reads it (private.has_plus()) is right for both. Pro is pro_until, which is never later.
-- * Paid days are never lost: buying Pro while on Plus starts Pro now and the Plus days left follow it.
--   Buying Plus while on Pro adds Plus after Pro ends.
-- * Everyone on Tikka Plus when this runs is on Pro until the day they've paid for.
-- * Space for clients' photos and videos (client_files): 50 GB on Plus or 200 GB on Pro held at once,
--   instead of 100 GB sent in a month. Deleting files, or a link ending, gives the room back. None on Free.
-- * Staff who can sign in: 1 on Free and Plus, no limit on Pro. Who does the work: on Plus the owner and
--   one other. Nobody already there is ever taken off, and links already sent keep working.

alter table public.businesses add column pro_until timestamptz;
update public.businesses set pro_until = plus_until where plus_until > now();

alter table public.plus_prices add column plan text not null default 'plus' check (plan in ('plus', 'pro'));
update public.plus_prices set price_kobo = 1000000 where id = 'monthly';
insert into public.plus_prices (id, price_kobo, days, drops, extra_drop_kobo, plan)
  select 'pro', 2500000, 30, 1, extra_drop_kobo, 'pro' from public.plus_prices where id = 'monthly';
update public.plus_prices set plan = 'pro' where id = 'quarter';

alter table public.payments add column plus_plan text check (plus_plan in ('plus', 'pro'));
-- Started at the old price and not paid yet: what they were buying is Pro now.
update public.payments set plus_plan = 'pro' where kind = 'plus' and status in ('pending', 'abandoned');
alter table public.plus_gifts add column plan text not null default 'plus' check (plan in ('plus', 'pro'));

create function private.has_pro(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.businesses where id = p_business and plus_until > now() and pro_until > now());
$$;

-- A paid Pro payment. complete_payment() then adds the same days to plus_until, as for Plus.
create function private.pro_paid() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'plus' and new.plus_plan = 'pro' and new.status = 'paid' and old.status is distinct from 'paid' then
    update public.businesses set pro_until = greatest(coalesce(pro_until, now()), now()) + make_interval(days => new.plus_days)
    where id = new.business_id;
  end if;
  return new;
end;
$$;
create trigger payments_pro_paid after update of status on public.payments
for each row execute function private.pro_paid();

-- Pro never outlasts plus_until (Tikka admin can bring that forward).
create function private.pro_within_plus() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.pro_until is not null and (new.plus_until is null or new.pro_until > new.plus_until) then
    new.pro_until := new.plus_until;
  end if;
  return new;
end;
$$;
create trigger businesses_pro_within_plus before update of plus_until on public.businesses
for each row execute function private.pro_within_plus();

create function private.space_limit(p_business uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when private.has_pro(p_business) then 200000000000 when private.has_plus(p_business) then 50000000000 else 0 end;
$$;

-- What a business is holding now: links that work and the ones being put together.
create or replace function private.files_used(p_business uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(f.bytes), 0)::bigint from public.client_files f join public.client_deliveries d on d.id = f.delivery_id
  where f.business_id = p_business and f.removed_at is null
    and (private.delivery_live(d) or (d.sent_at is null and d.deleted_at is null and d.booking_id is not null and d.created_at > now() - interval '7 days'));
$$;

revoke all on function private.has_pro(uuid), private.pro_paid(), private.pro_within_plus(), private.space_limit(uuid) from public, anon, authenticated;

-- plans: monthly (Tikka Plus), pro (Tikka Pro), quarter (3 months of Tikka Pro).
create or replace function public.buy_plus(p_business uuid, p_plan text default 'monthly') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pr public.plus_prices%rowtype;
  pay public.payments;
  sale public.promotions;
  amount int;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can buy Tikka Plus' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.businesses where id = p_business and (suspended or is_demo)) then
    raise exception 'Not available for this business' using errcode = 'check_violation';
  end if;
  if p_plan not in ('monthly', 'pro', 'quarter') then
    raise exception 'Unknown plan' using errcode = 'check_violation';
  end if;
  select * into pr from public.plus_prices where id = p_plan and active;
  if not found then
    raise exception 'Tikka Plus is not on sale' using errcode = 'no_data_found';
  end if;
  amount := pr.price_kobo;
  if p_plan = 'monthly' then
    sale := private.plus_sale_for(p_business);
    if sale.id is not null and sale.plus_kobo < amount then amount := sale.plus_kobo; end if;
  end if;
  pay := private.new_payment(p_business, 'plus', amount, null, null, null, null, null);
  update public.payments set plus_days = pr.days, plus_plan = pr.plan, plus_drops = pr.drops,
    plus_sale = case when amount < pr.price_kobo then sale.id end
  where id = pay.id;
  return jsonb_build_object('payment_id', pay.id, 'reference', pay.paystack_reference, 'amount_kobo', pay.amount_kobo, 'plan', p_plan,
    'sale', amount < pr.price_kobo);
end;
$$;

create or replace function public.plus_state(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  sale public.promotions;
begin
  if not private.is_member(p_business) then
    raise exception 'Not your business' using errcode = 'insufficient_privilege';
  end if;
  sale := private.plus_sale_for(p_business);
  return jsonb_build_object(
    'until', (select case when plus_until > now() then plus_until end from public.businesses where id = p_business),
    'plan', case when private.has_pro(p_business) then 'pro' when private.has_plus(p_business) then 'plus' end,
    'pro_until', (select case when pro_until > now() and plus_until > now() then pro_until end from public.businesses where id = p_business),
    'pro_kobo', (select price_kobo from public.plus_prices where id = 'pro' and active),
    'pro_days', (select days from public.plus_prices where id = 'pro' and active),
    'space_used', private.files_used(p_business),
    'space_limit', private.space_limit(p_business),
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
               where r.business_id = p_business and r.status in ('new', 'contacted') limit 1),
    'sale', case when sale.id is null then null
                 else jsonb_build_object('id', sale.id, 'label', sale.label, 'price_kobo', sale.plus_kobo, 'ends_at', sale.ends_at) end);
end;
$$;

create or replace function public.open_delivery(p_business uuid, p_booking uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.bookings%rowtype;
  d public.client_deliveries%rowtype;
begin
  perform private.owner_or_raise(p_business);
  select * into k from public.bookings where id = p_booking and business_id = p_business for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  select * into d from public.client_deliveries x where x.booking_id = p_booking and private.delivery_live(x) limit 1;
  if found then return jsonb_build_object('kind', 'sent', 'delivery', private.delivery_json(d), 'used', private.files_used(p_business), 'limit', private.space_limit(p_business)); end if;
  if not private.has_plus(p_business) then return jsonb_build_object('kind', 'needs_plus'); end if;
  if k.status not in ('booked', 'arrived') then return jsonb_build_object('kind', 'cancelled'); end if;
  select * into d from public.client_deliveries x
    where x.booking_id = p_booking and x.sent_at is null and x.deleted_at is null and x.created_at > now() - interval '7 days' order by x.created_at desc limit 1;
  if not found then
    insert into public.client_deliveries (business_id, booking_id, token)
    values (p_business, p_booking, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(md5(gen_random_uuid()::text || random()::text), 1, 12))
    returning * into d;
  end if;
  return jsonb_build_object('kind', 'open', 'delivery', private.delivery_json(d), 'used', private.files_used(p_business), 'limit', private.space_limit(p_business));
end;
$$;

create or replace function public.add_client_file(p_delivery uuid, p_name text, p_kind text, p_mime text, p_bytes bigint, p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_deliveries%rowtype;
  f public.client_files%rowtype;
begin
  select * into d from public.client_deliveries where id = p_delivery;
  if not found or not private.is_owner(d.business_id) then return jsonb_build_object('kind', 'not_found'); end if;
  if not private.has_plus(d.business_id) then return jsonb_build_object('kind', 'needs_plus'); end if;
  -- One at a time per business, so two uploads can't both take the last of the space.
  perform 1 from public.businesses where id = d.business_id for update;
  select * into d from public.client_deliveries where id = p_delivery;
  if d.booking_id is null or d.deleted_at is not null or (d.sent_at is null and d.created_at < now() - interval '7 days') or (d.sent_at is not null and not private.delivery_live(d)) then return jsonb_build_object('kind', 'not_found'); end if;
  select * into f from public.client_files where delivery_id = d.id and fingerprint = p_fingerprint;
  if found then
    return jsonb_build_object('kind', 'added', 'id', f.id, 'done', f.done_at is not null, 'upload_id', f.upload_id);
  end if;
  if p_kind is null or p_kind not in ('photo', 'video') or p_mime is null or p_mime !~ '^(image|video)/[a-z0-9.+-]{1,60}$' or p_mime = 'image/svg+xml'
     or p_bytes is null or p_bytes not between 1 and 50000000000 or char_length(coalesce(p_fingerprint, '')) not between 1 and 300 or btrim(coalesce(p_name, '')) = '' then
    return jsonb_build_object('kind', 'bad');
  end if;
  if (select count(*) from public.client_files where delivery_id = d.id and removed_at is null) >= 500 then return jsonb_build_object('kind', 'too_many'); end if;
  if private.files_used(d.business_id) + p_bytes > private.space_limit(d.business_id) then return jsonb_build_object('kind', 'too_big'); end if;
  insert into public.client_files (delivery_id, business_id, name, kind, mime, bytes, fingerprint)
  values (d.id, d.business_id, left(btrim(p_name), 120), p_kind, p_mime, p_bytes, p_fingerprint) returning * into f;
  return jsonb_build_object('kind', 'added', 'id', f.id, 'done', false, 'upload_id', null);
end;
$$;

create or replace function public.invite_person(p_business uuid, p_person uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.booking_people%rowtype;
  i public.business_invites%rowtype;
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner can invite staff' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.booking_people where id = p_person and business_id = p_business and removed_at is null for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;
  if p.user_id is not null then
    return jsonb_build_object('kind', 'connected');
  end if;
  if (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff') >= 20 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  if not private.has_pro(p_business)
     and (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff')
       + (select count(*) from public.business_invites v where v.business_id = p_business and v.accepted_at is null
            and v.expires_at > now() and v.person_id is distinct from p_person) >= 1 then
    return jsonb_build_object('kind', 'needs_pro');
  end if;
  select * into i from public.business_invites where person_id = p_person and accepted_at is null and expires_at > now() + interval '1 day'
  order by created_at desc limit 1;
  if not found then
    delete from public.business_invites where person_id = p_person and accepted_at is null;
    insert into public.business_invites (business_id, person_id, invited_by) values (p_business, p_person, auth.uid()) returning * into i;
  end if;
  return jsonb_build_object('kind', 'invited', 'token', i.token, 'expires_at', i.expires_at);
end;
$$;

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
  -- Without Tikka Pro: one staff member, counting an open invite to someone else.
  if not private.has_pro(p_business)
     and (select count(*) from public.business_members m where m.business_id = p_business and m.role = 'staff')
       + (select count(*) from public.business_invites v where v.business_id = p_business and v.accepted_at is null
            and v.expires_at > now() and lower(v.email) is distinct from v_email) >= 1 then
    return jsonb_build_object('kind', 'needs_pro');
  end if;
  delete from public.business_invites where business_id = p_business and lower(business_invites.email) = v_email and accepted_at is null;
  insert into public.business_invites (business_id, email, invited_by) values (p_business, v_email, auth.uid()) returning * into i;
  return jsonb_build_object('kind', 'invited', 'token', i.token, 'email', i.email, 'expires_at', i.expires_at);
end;
$$;

create or replace function public.save_booking_person(p_business uuid, p_person uuid, p_name text, p_user uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id uuid;
  v_owner uuid := private.owner_person(p_business);
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner names people' using errcode = 'insufficient_privilege';
  end if;
  -- The owner's own name never needs Tikka Plus, and stays tied to them.
  if v_owner is not null and p_person = v_owner then
    p_user := auth.uid();
  elsif not private.has_plus(p_business) and not (p_person is null and p_user is not distinct from auth.uid()) then
    return jsonb_build_object('kind', 'needs_plus');
  end if;
  if char_length(v_name) not between 2 and 30 then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  perform 1 from public.businesses where id = p_business for update;
  if p_user is not null and not exists (select 1 from public.business_members m where m.business_id = p_business and m.user_id = p_user) then
    return jsonb_build_object('kind', 'not_on_team');
  end if;
  if exists (select 1 from public.booking_people p where p.business_id = p_business and p.removed_at is null
             and lower(p.name) = lower(v_name) and p.id is distinct from p_person) then
    return jsonb_build_object('kind', 'name_taken');
  end if;
  if p_user is not null and exists (select 1 from public.booking_people p where p.business_id = p_business and p.removed_at is null
             and p.user_id = p_user and p.id is distinct from p_person) then
    return jsonb_build_object('kind', 'sign_in_taken');
  end if;
  if p_person is null then
    -- Tikka Plus: the owner and one other. Anyone already on the list stays, whatever the plan.
    if p_user is distinct from auth.uid() and not private.has_pro(p_business)
       and exists (select 1 from public.booking_people p where p.business_id = p_business and p.removed_at is null and p.id is distinct from v_owner) then
      return jsonb_build_object('kind', 'needs_pro');
    end if;
    if (select count(*) from public.booking_people p where p.business_id = p_business and p.removed_at is null) >= 30 then
      return jsonb_build_object('kind', 'too_many');
    end if;
    insert into public.booking_people (business_id, name, user_id) values (p_business, v_name, p_user) returning id into v_id;
  else
    update public.booking_people set name = v_name, user_id = p_user
    where id = p_person and business_id = p_business and removed_at is null returning id into v_id;
    if v_id is null then
      return jsonb_build_object('kind', 'not_found');
    end if;
  end if;
  return jsonb_build_object('kind', 'saved', 'id', v_id);
end;
$$;

drop function public.admin_gift_plus(uuid, int, text);
create function public.admin_gift_plus(p_business uuid, p_days int default 30, p_note text default null, p_plan text default 'plus') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz;
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if p_days is null or p_days not between 1 and 366 then
    raise exception 'Between 1 and 366 days' using errcode = 'check_violation';
  end if;
  if p_plan is null or p_plan not in ('plus', 'pro') then
    raise exception 'Unknown plan' using errcode = 'check_violation';
  end if;
  update public.businesses
  set plus_until = greatest(coalesce(plus_until, now()), now()) + make_interval(days => p_days),
    pro_until = case when p_plan = 'pro' then greatest(coalesce(pro_until, now()), now()) + make_interval(days => p_days) else pro_until end
  where id = p_business and not is_demo
  returning plus_until into v_until;
  if v_until is null then
    raise exception 'Business not found' using errcode = 'no_data_found';
  end if;
  insert into public.drop_vouchers (business_id, tier_id, source, expires_at)
  values (p_business, (private.paid_tier()).id, 'plus', v_until);
  insert into public.plus_gifts (business_id, days, plan, note, given_by) values (p_business, p_days, p_plan, left(nullif(trim(coalesce(p_note, '')), ''), 200), auth.uid());
  return jsonb_build_object('until', v_until);
end;
$$;
revoke all on function public.admin_gift_plus(uuid, int, text, text) from public, anon;
grant execute on function public.admin_gift_plus(uuid, int, text, text) to authenticated;

create or replace function public.admin_plus() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'slug', b.slug, 'until', b.plus_until, 'active', b.plus_until > now(), 'pro', private.has_pro(b.id)) order by b.plus_until)
                            from public.businesses b where b.plus_until > now() - interval '30 days'), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'business', b.name, 'slug', b.slug, 'domain', r.domain, 'note', r.note,
                                                              'status', r.status, 'at', r.created_at) order by r.created_at desc)
                          from public.domain_requests r join public.businesses b on b.id = r.business_id), '[]'::jsonb));
end;
$$;

create function public.admin_save_plan_prices(p_plus_kobo int, p_pro_kobo int, p_pro_quarter_kobo int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = 'insufficient_privilege';
  end if;
  if p_plus_kobo is null or p_pro_kobo is null or p_pro_quarter_kobo is null or least(p_plus_kobo, p_pro_kobo, p_pro_quarter_kobo) <= 0 then
    raise exception 'Prices must be above zero' using errcode = 'check_violation';
  end if;
  update public.plus_prices set price_kobo = case id when 'monthly' then p_plus_kobo when 'pro' then p_pro_kobo else p_pro_quarter_kobo end
  where id in ('monthly', 'pro', 'quarter');
end;
$$;
revoke all on function public.admin_save_plan_prices(int, int, int) from public, anon;
grant execute on function public.admin_save_plan_prices(int, int, int) to authenticated;

-- The plan that ends first: Pro while they're on it, then Plus.
drop function public.plus_reminders();
create function public.plus_reminders() returns table (business_id uuid, business_name text, kind text, plus_until timestamptz, drops_left int, subscriptions jsonb, plan text)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Africa/Lagos')::date d),
  due as (
    select b.id, b.name, x.ends as plus_until, x.plan,
           case ((x.ends at time zone 'Africa/Lagos')::date - t.d) when 3 then 'three_days' when 0 then 'last_day' end as kind
    from public.businesses b
    cross join lateral (select case when b.pro_until > now() then b.pro_until else b.plus_until end as ends,
                               case when b.pro_until > now() then 'pro' else 'plus' end as plan) x, today t
    where b.plus_until > now() and not b.suspended and not b.is_demo
  ),
  phones as (
    select s.business_id, jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) subs
    from public.push_subscriptions s
    join public.business_members m on m.business_id = s.business_id and m.user_id = s.user_id and m.role = 'owner'
    group by s.business_id
  )
  select d.id, d.name, d.kind, d.plus_until,
         (select count(*)::int from public.drop_vouchers v where v.business_id = d.id and v.source = 'plus' and v.used_by_drop_id is null and v.expires_at > now()),
         p.subs, d.plan
  from due d join phones p on p.business_id = d.id
  where d.kind is not null
    and not exists (select 1 from public.plus_reminders_sent r where r.business_id = d.id and r.kind = d.kind and r.plus_until = d.plus_until);
$$;
revoke all on function public.plus_reminders() from public, anon, authenticated;
grant execute on function public.plus_reminders() to service_role;
