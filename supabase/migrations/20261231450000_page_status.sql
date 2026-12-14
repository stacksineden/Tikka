-- A business page that's switched off says so (14 Dec 2026). Visitors can't read a suspended business
-- (the businesses policy hides it), so its link looked exactly like a typo: Next's bare "404". This
-- answers only whether a link belongs to a business that's switched off, nothing about it (no name,
-- no id), so the page can say "This page isn't available right now" instead of "not here".

create function public.page_status(p_slug text) returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.businesses where slug = lower(p_slug) and suspended) then 'unavailable' end;
$$;

revoke all on function public.page_status(text) from public;
grant execute on function public.page_status(text) to anon, authenticated;
