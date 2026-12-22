-- The assistant's name (22 Dec 2026, Tikka Plus phase 2): each business can give Spark its own name
-- ("Ada"), shown everywhere the owner meets their assistant, and later on the customer side too.
-- Empty means "Spark". Any name the owner wants (decided 22 Dec 2026: it should feel like theirs), up
-- to 24 characters on one line; only a web link or a phone number is refused, because the name will
-- face customers too. Owners only, through set_assistant_name(); no Tikka Plus needed to name it.

create function private.assistant_name_ok(p_name text) returns boolean
language sql immutable set search_path = '' as $$
  select p_name is null or (
    char_length(p_name) between 1 and 24
    and p_name !~ '[[:cntrl:]]'
    and p_name !~* '(https?:|www\.|\.(com|ng|net|org|io|co|me|app|link)\y|@)'
    and (select count(*) from regexp_matches(p_name, '[0-9]', 'g')) < 7)
$$;

alter table public.businesses add column assistant_name text check (private.assistant_name_ok(assistant_name));

-- Answers {kind: saved, name} | {kind: bad}. An empty or null name goes back to Spark.
create function public.set_assistant_name(p_business uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n text := nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
begin
  if not private.is_owner(p_business) then
    raise exception 'Only the owner names the assistant' using errcode = 'insufficient_privilege';
  end if;
  if not private.assistant_name_ok(n) then
    return jsonb_build_object('kind', 'bad');
  end if;
  if lower(n) = 'spark' then
    n := null;
  end if;
  update public.businesses set assistant_name = n where id = p_business;
  return jsonb_build_object('kind', 'saved', 'name', coalesce(n, 'Spark'));
end;
$$;

revoke all on function public.set_assistant_name(uuid, text) from public, anon;
grant execute on function public.set_assistant_name(uuid, text) to authenticated;
