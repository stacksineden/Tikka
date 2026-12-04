-- One name per customer (4 Dec 2026). The number is who a customer is; the name the owner typed
-- can differ from one booking or sale to the next ("Mofinyinfoluwa", then "Mofyn"). The client book
-- shows the name from the customer's first booking, sale or Tikka, unless the owner has saved one:
-- "Change their name to …" when a known number is typed with another name (New sale, Add a booking,
-- a payment link), or "Change name" on the customer's page. It's kept with the notes and birthday
-- (owners only, rule 4), so forgetting the person deletes it with them.

alter table public.client_notes add column name text check (char_length(name) between 1 and 30);
alter table public.client_notes drop constraint client_notes_check;
alter table public.client_notes add constraint client_notes_check check (notes is not null or birthday is not null or name is not null);

-- Every note the owner keeps, by number: {"+234…": {"notes": …, "birthday": "MM-DD", "name": …}}.
create or replace function public.get_client_notes(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((
    select jsonb_object_agg(n.phone, jsonb_strip_nulls(jsonb_build_object('notes', n.notes, 'birthday', n.birthday, 'name', n.name)))
    from public.client_notes n where n.business_id = p_business), '{}'::jsonb);
end;
$$;

-- Saves a customer's notes and birthday (the saved name stays); nothing left removes the row.
create or replace function public.save_client_note(p_business uuid, p_phone text, p_notes text, p_birthday text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_notes text := nullif(left(trim(coalesce(p_notes, '')), 500), '');
  v_birthday text := nullif(trim(coalesce(p_birthday, '')), '');
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Use the number in international format' using errcode = 'check_violation';
  end if;
  if v_birthday is not null and v_birthday !~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then
    v_birthday := null;
  end if;
  insert into public.client_notes (business_id, phone, notes, birthday, name)
  select p_business, p_phone, v_notes, v_birthday, null
  where v_notes is not null or v_birthday is not null
  on conflict (business_id, phone) do update set notes = excluded.notes, birthday = excluded.birthday, updated_at = now();
  if v_notes is null and v_birthday is null then
    update public.client_notes set notes = null, birthday = null, updated_at = now()
    where business_id = p_business and phone = p_phone and name is not null;
    delete from public.client_notes where business_id = p_business and phone = p_phone and name is null;
  end if;
  return true;
end;
$$;

-- The name the owner calls this customer, everywhere in the client book; empty goes back to the
-- name from their first visit. Spaces are tidied; at most 30 characters (like the name on a booking).
create function public.save_client_name(p_business uuid, p_phone text, p_name text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := nullif(left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 30), '');
begin
  perform private.owner_or_raise(p_business);
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Use the number in international format' using errcode = 'check_violation';
  end if;
  if v_name is not null and char_length(v_name) < 2 then
    raise exception 'Type at least 2 letters' using errcode = 'check_violation';
  end if;
  if v_name is null then
    update public.client_notes set name = null, updated_at = now() where business_id = p_business and phone = p_phone;
    delete from public.client_notes where business_id = p_business and phone = p_phone and notes is null and birthday is null and name is null;
    return true;
  end if;
  insert into public.client_notes (business_id, phone, name) values (p_business, p_phone, v_name)
  on conflict (business_id, phone) do update set name = excluded.name, updated_at = now();
  return true;
end;
$$;

revoke all on function public.save_client_name(uuid, text, text) from public, anon;
grant execute on function public.save_client_name(uuid, text, text) to authenticated;
