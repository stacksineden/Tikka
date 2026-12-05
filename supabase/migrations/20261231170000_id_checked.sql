-- "ID checked by Tikka" (docs/PLAN_DEC_2026.md, Step 13, 5 Dec 2026): customers see that Tikka
-- checked the owner's ID before paying a deposit. businesses.id_checked is public (the page reads
-- the businesses row) and says only true or false: true while the business's ID check is approved,
-- nothing else about the ID. Only this trigger writes it; owners can't (businesses' update grants
-- are column by column and don't include it).

alter table public.businesses add column id_checked boolean not null default false;

create function private.sync_id_checked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.businesses set id_checked = false where id = old.business_id;
    return old;
  end if;
  update public.businesses set id_checked = (new.status = 'approved') where id = new.business_id and id_checked is distinct from (new.status = 'approved');
  return new;
end;
$$;
revoke all on function private.sync_id_checked() from public, anon, authenticated;
create trigger business_kyc_id_checked after insert or update of status or delete on public.business_kyc
for each row execute function private.sync_id_checked();

update public.businesses b set id_checked = true
where exists (select 1 from public.business_kyc k where k.business_id = b.id and k.status = 'approved');
