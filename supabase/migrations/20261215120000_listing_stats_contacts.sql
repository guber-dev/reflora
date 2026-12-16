-- Flava 2.0 (owner's notes after build 21):
-- 1) Bouquet cards show how many people saw a bouquet and how many liked it (design kit: eye + heart counters).
-- 2) «Близкие» saved from someone's wishlist remember that wishlist, so checkout can show their avatar
--    and deliver to the hidden wishlist address.

-- 1. Counters. Views = distinct people (signed-in or anonymous device) who got the bouquet in the feed
--    or opened it; likes = people who keep it in favourites. Only the numbers leave the database.
create index if not exists events_listing_seen_idx on public.events ((props->>'listing_id'))
  where name in ('swipe', 'listing_opened');
create index if not exists favorites_listing_idx on public.favorites(listing_id);

create or replace function public.listing_stats(p_ids uuid[])
returns table (id uuid, views int, likes int)
language sql stable security definer set search_path = public as $$
  select l.id,
         (select count(distinct coalesce(e.user_id::text, e.anon_id))::int
            from public.events e
           where e.name in ('swipe', 'listing_opened') and e.props->>'listing_id' = l.id::text),
         (select count(*)::int from public.favorites f where f.listing_id = l.id)
  from public.listings l
  where l.id = any(p_ids[1:100]) and l.status = 'active';
$$;
revoke execute on function public.listing_stats(uuid[]) from public;
grant execute on function public.listing_stats(uuid[]) to anon, authenticated;

-- 2. A contact saved from a wishlist link keeps the link's code.
alter table public.gift_contacts add column if not exists wishlist_code text;
alter table public.gift_contacts drop constraint if exists gift_contacts_wishlist_code_len;
alter table public.gift_contacts add constraint gift_contacts_wishlist_code_len check (wishlist_code is null or length(wishlist_code) <= 64);

-- Avatars of my contacts that came from a wishlist: the photo the person set in their own profile.
-- Only my own contacts, only active people, never across a block.
create or replace function public.my_contact_avatars()
returns table (contact_id uuid, avatar_path text)
language plpgsql stable security definer set search_path = public as $$
declare c record; r record;
begin
  if auth.uid() is null then return; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and status <> 'active') then return; end if;
  for c in select g.id, g.wishlist_code from public.gift_contacts g
           where g.owner_id = auth.uid() and g.deleted_at is null and g.wishlist_code is not null loop
    select * into r from public._resolve_wishlist(c.wishlist_code);
    if r.owner is null or r.owner = auth.uid() or public.is_blocked_between(r.owner, auth.uid()) then continue; end if;
    return query select c.id, p.avatar_path from public.profiles p
                 where p.id = r.owner and p.status = 'active' and p.avatar_path is not null;
  end loop;
end;
$$;
revoke execute on function public.my_contact_avatars() from public, anon;
grant execute on function public.my_contact_avatars() to authenticated;
