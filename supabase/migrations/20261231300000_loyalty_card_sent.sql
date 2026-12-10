-- "Sent" on the loyalty card (10 Dec 2026): the owner sends each customer their card from their own
-- WhatsApp; Tikka can't see the message go, so it records the tap on Send (the latest one). The
-- loyalty page shows "Sent 10 Dec" and who hasn't had theirs, and the first message differs from later ones.

alter table public.loyalty_cards add column sent_at timestamptz;

-- The owner tapped Send for this customer's card (owner only). The card must exist (saved just before).
create function public.mark_loyalty_card_sent(p_business uuid, p_phone text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  update public.loyalty_cards set sent_at = now() where business_id = p_business and phone = p_phone;
  return found;
end;
$$;

-- When each card was last sent, by number (owner only).
create function public.loyalty_cards_sent(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.owner_or_raise(p_business);
  return coalesce((select jsonb_object_agg(phone, sent_at) from public.loyalty_cards
                   where business_id = p_business and sent_at is not null), '{}'::jsonb);
end;
$$;

revoke all on function public.mark_loyalty_card_sent(uuid, text), public.loyalty_cards_sent(uuid) from public, anon;
grant execute on function public.mark_loyalty_card_sent(uuid, text), public.loyalty_cards_sent(uuid) to authenticated;
