-- Public wishlist: anyone with a favorites share code sees the owner's name and their favourite bouquets.
create or replace function public.shared_wishlist(p_code text)
returns table (owner_name text, card jsonb)
language sql stable security definer set search_path = public as $$
  select p.display_name, to_jsonb(c)
  from public.share_links s
  join public.profiles p on p.id = s.owner_id and p.status = 'active'
  join public.favorites f on f.user_id = s.owner_id
  join lateral public.listing_cards(array[f.listing_id]) c on true
  where s.code = lower(p_code) and s.target_type = 'favorites'
  order by f.created_at desc;
$$;
grant execute on function public.shared_wishlist(text) to anon, authenticated;
