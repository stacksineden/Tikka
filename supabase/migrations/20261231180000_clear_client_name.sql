-- Fix (found by test 111 on 5 Dec 2026): clearing a customer's saved name when they have no notes or
-- birthday failed, because the name was set to null before the empty row was removed, and
-- client_notes_check doesn't allow an empty row. Now the empty row goes first; otherwise only the
-- name is cleared.

create or replace function public.save_client_name(p_business uuid, p_phone text, p_name text) returns boolean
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
    delete from public.client_notes where business_id = p_business and phone = p_phone and notes is null and birthday is null;
    update public.client_notes set name = null, updated_at = now() where business_id = p_business and phone = p_phone;
    return true;
  end if;
  insert into public.client_notes (business_id, phone, name) values (p_business, p_phone, v_name)
  on conflict (business_id, phone) do update set name = excluded.name, updated_at = now();
  return true;
end;
$$;

revoke all on function public.save_client_name(uuid, text, text) from public, anon;
grant execute on function public.save_client_name(uuid, text, text) to authenticated;
