-- Prepaid packages, finished (docs/PACKAGES.md parts 2 and 3): customers buy one on the business page,
-- and Things to do reminds the owner about visits still to use.
--
-- * service_packages.on_page: shown on the business page unless the owner hides it (show_package()).
-- * page_packages() (server only) lists the ones that can be bought now: Tikka Plus, an approved ID, a
--   way to pay, still a real price, never dearer than paying each time.
-- * buy_package() (server only, /api/package/buy, rate-limited) makes the customer's package with an
--   ordinary payment link behind it, like the owner's Sell it. The number is typed, not proven, so it
--   never answers with a package someone else started with that number: always a new one, at most 3
--   unpaid at once.
-- * close_unpaid_packages() (server only, the daily job): one started on the page and not paid after 7
--   days stops, unless they say they sent the money.

alter table public.service_packages add column on_page boolean not null default true;
alter table public.customer_packages add column bought_online boolean not null default false;

-- Why a package can't be bought on the page now; null when it can.
create function private.package_sale_problem(o public.service_packages, p_mode text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when o.id is null or o.removed_at is not null or not o.on_page then 'not_found'
    when not private.has_plus(o.business_id) then 'not_found'
    when private.payments_problem(o.business_id) is not null or private.pay_route(o.business_id, coalesce(p_mode, '')) is null then 'no_pay'
    when o.price_kobo > (select max_kobo from public.business_payments where business_id = o.business_id) then 'no_pay'
    -- Its service is gone or got cheaper: the owner changes the package first.
    when coalesce(private.package_each(o.business_id, o.service_name, o.option_label), 0)::bigint * o.visits < o.price_kobo then 'not_found'
  end;
$$;

create function public.page_packages(p_business uuid, p_mode text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'service', o.service_name, 'option', o.option_label, 'visits', o.visits,
      'price_kobo', o.price_kobo, 'months', o.months, 'each_kobo', private.package_each(o.business_id, o.service_name, o.option_label)) order by o.created_at), '[]'::jsonb)
  from public.service_packages o
  where o.business_id = p_business and o.removed_at is null and private.package_sale_problem(o, p_mode) is null;
$$;

-- {kind: sold, token} | not_found | no_pay | bad_name | bad_phone | too_many
create function public.buy_package(p_business uuid, p_offer uuid, p_name text, p_phone text, p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.service_packages%rowtype;
  a public.business_payouts%rowtype;
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 30);
  v_problem text;
  v_route text;
  v_token text;
  v_pay text;
  v_link uuid;
begin
  select * into o from public.service_packages where id = p_offer and business_id = p_business for update;
  v_problem := private.package_sale_problem(o, p_mode);
  if v_problem is not null then
    return jsonb_build_object('kind', v_problem);
  end if;
  if char_length(v_name) < 2 then
    return jsonb_build_object('kind', 'bad_name');
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    return jsonb_build_object('kind', 'bad_phone');
  end if;
  if (select count(*) from public.customer_packages c join public.pay_links l on l.id = c.pay_link_id
      where c.business_id = p_business and c.phone = p_phone and c.bought_online and c.started_at is null
        and c.cancelled_at is null and l.status = 'open') >= 3 then
    return jsonb_build_object('kind', 'too_many');
  end if;
  v_route := private.pay_route(p_business, coalesce(p_mode, ''));
  select * into a from public.business_payouts where business_id = p_business;
  loop
    v_pay := (select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(private.crypto_random() * 31)::int, 1), '') from generate_series(1, 10));
    exit when not exists (select 1 from public.pay_links where token = v_pay);
  end loop;
  loop
    v_token := (select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(private.crypto_random() * 31)::int, 1), '') from generate_series(1, 12));
    exit when not exists (select 1 from public.customer_packages where token = v_token);
  end loop;
  insert into public.pay_links (business_id, token, amount_kobo, note, customer_name, phone, subaccount_code, paystack_mode, pay_by, transfer_account)
  values (p_business, v_pay, o.price_kobo, private.package_title(o.visits, o.service_name, o.option_label), v_name, p_phone,
          case when v_route = 'paystack' then a.subaccount_code end, case when v_route = 'paystack' then a.paystack_mode end,
          v_route, case when v_route = 'transfer' then private.transfer_account(p_business) end)
  returning id into v_link;
  insert into public.customer_packages (business_id, offer_id, token, phone, name, service_name, option_label, visits, price_kobo, each_kobo, months, pay_link_id, bought_online)
  values (p_business, o.id, v_token, p_phone, v_name, o.service_name, o.option_label, o.visits, o.price_kobo,
          private.package_each(p_business, o.service_name, o.option_label), o.months, v_link, true);
  return jsonb_build_object('kind', 'sold', 'token', v_token);
end;
$$;

-- The owner shows one on the business page, or keeps it for people they send it to.
create function public.show_package(p_business uuid, p_id uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.service_packages set on_page = coalesce(p_on, true) where id = p_id and business_id = p_business and removed_at is null;
  return found;
end;
$$;

create function public.close_unpaid_packages() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  with closed as (
    update public.pay_links l set status = 'cancelled', cancelled_at = now()
    from public.customer_packages c
    where c.pay_link_id = l.id and c.bought_online and c.started_at is null and c.cancelled_at is null
      and c.created_at < now() - interval '7 days' and l.status = 'open'
      and (l.transfer_sent_at is null or l.transfer_answer = 'not_received')
    returning l.id
  )
  update public.customer_packages set cancelled_at = now() where pay_link_id in (select id from closed);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The owner's screens: whether it's on the page, and who bought theirs there.
create or replace function public.my_packages(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return jsonb_build_object(
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'service', o.service_name, 'option', o.option_label, 'visits', o.visits,
          'price_kobo', o.price_kobo, 'months', o.months, 'on_page', o.on_page, 'each_kobo', private.package_each(o.business_id, o.service_name, o.option_label)) order by o.created_at)
      from public.service_packages o where o.business_id = p_business and o.removed_at is null), '[]'::jsonb),
    'sold', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'token', c.token, 'phone', c.phone, 'name', c.name, 'service', c.service_name,
          'option', c.option_label, 'visits', c.visits, 'price_kobo', c.price_kobo, 'each_kobo', c.each_kobo, 'months', c.months,
          'created_at', c.created_at, 'started_at', c.started_at, 'last_day', c.last_day, 'by_hand', c.pay_link_id is null, 'bought_online', c.bought_online,
          'cancelled', c.started_at is null and (c.cancelled_at is not null or coalesce(l.status, 'cancelled') = 'cancelled'),
          'says_paid', c.started_at is null and l.status = 'open' and l.transfer_sent_at is not null and l.transfer_answer is distinct from 'not_received',
          'uses', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'day', u.used_on, 'missed', u.missed, 'booking_id', u.booking_id) order by u.used_on, u.created_at)
                            from public.package_uses u where u.package_id = c.id), '[]'::jsonb)) order by c.created_at desc)
      from public.customer_packages c left join public.pay_links l on l.id = c.pay_link_id
      where c.business_id = p_business and c.created_at > now() - interval '3 years'), '[]'::jsonb));
end;
$$;

-- "Bisi has 2 visits left and 3 weeks to use them" on Things to do.
alter table public.job_marks drop constraint job_marks_kind_check;
alter table public.job_marks add constraint job_marks_kind_check check (kind in ('owed', 'tomorrow', 'quiet', 'status', 'setup', 'report', 'part', 'package'));

create or replace function public.mark_job(p_business uuid, p_kind text, p_ref text, p_skipped boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  if p_kind not in ('owed', 'tomorrow', 'quiet', 'status', 'setup', 'report', 'part', 'package') or char_length(coalesce(p_ref, '')) not between 1 and 80 then
    return false;
  end if;
  insert into public.job_marks (business_id, kind, ref, skipped)
  values (p_business, p_kind, p_ref, coalesce(p_skipped, false))
  on conflict (business_id, kind, ref) do update set skipped = excluded.skipped, done_at = now();
  return true;
end;
$$;

revoke all on function private.package_sale_problem(public.service_packages, text) from public, anon, authenticated;
revoke all on function public.page_packages(uuid, text), public.buy_package(uuid, uuid, text, text, text), public.close_unpaid_packages() from public, anon, authenticated;
grant execute on function public.page_packages(uuid, text), public.buy_package(uuid, uuid, text, text, text), public.close_unpaid_packages() to service_role;
revoke all on function public.show_package(uuid, uuid, boolean) from public, anon;
grant execute on function public.show_package(uuid, uuid, boolean) to authenticated;
