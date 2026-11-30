-- Feed, listing details, swipes and demo bouquets.

-- Demo/test bouquets belong to a seller without a user account.
alter table public.sellers alter column user_id drop not null;
alter table public.sellers add column if not exists is_demo boolean not null default false;

-- Card shape shared by the feed, catalog and listing screen.
create or replace function public.listing_cards(p_ids uuid[])
returns table (
  id uuid, title text, description text, composition text,
  price_minor bigint, old_price_minor bigint, currency text,
  condition text, received_at date,
  pickup_available boolean, delivery_available boolean, delivery_price_minor bigint,
  status text, available_qty int,
  seller_id uuid, seller_name text, seller_type text, seller_is_demo boolean,
  district_name text, photos text[], tags jsonb, published_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select l.id, l.title, l.description, l.composition,
         l.price_minor, l.old_price_minor, l.currency,
         l.condition, l.received_at,
         l.pickup_available, l.delivery_available, l.delivery_price_minor,
         l.status, public.listing_available_qty(l.id),
         s.id, s.name, s.type, s.is_demo,
         d.name_ru,
         coalesce((select array_agg(p.storage_path order by p.position) from public.listing_photos p where p.listing_id = l.id), '{}'),
         coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'slug', t.slug, 'name', t.name_ru) order by t.kind, t.sort)
                   from public.listing_tags lt join public.taxonomy t on t.id = lt.taxonomy_id
                   where lt.listing_id = l.id), '[]'::jsonb),
         l.published_at
  from public.listings l
  join public.sellers s on s.id = l.seller_id
  left join public.districts d on d.id = coalesce(l.district_id, s.district_id)
  where l.id = any(p_ids);
$$;

-- Personal feed: active, available, not swiped recently, ranked by learned tag preferences.
create or replace function public.get_feed(p_limit int default 20, p_exclude uuid[] default '{}')
returns setof jsonb
language sql stable security invoker set search_path = public as $$
  with candidates as (
    select l.id,
           coalesce((select sum(up.weight) from public.listing_tags lt
                     join public.user_preferences up on up.taxonomy_id = lt.taxonomy_id and up.user_id = auth.uid()
                     where lt.listing_id = l.id), 0)
           + greatest(0, 1 - extract(epoch from (now() - coalesce(l.published_at, l.created_at))) / 604800.0) * 0.3
           + random() * 0.25 as score
    from public.listings l
    where l.status = 'active'
      and l.id <> all(p_exclude)
      and public.listing_available_qty(l.id) > 0
      and not exists (select 1 from public.sellers s where s.id = l.seller_id and s.user_id = auth.uid())
      and not exists (select 1 from public.swipes w where w.user_id = auth.uid() and w.listing_id = l.id
                      and w.created_at > now() - interval '3 days')
    order by score desc
    limit greatest(1, least(p_limit, 50))
  )
  select to_jsonb(c) || jsonb_build_object('score', cand.score)
  from candidates cand
  join lateral public.listing_cards(array[cand.id]) c on true
  order by cand.score desc;
$$;

create or replace function public.get_listing(p_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select to_jsonb(c) || jsonb_build_object(
    'is_favorite', exists (select 1 from public.favorites f where f.user_id = auth.uid() and f.listing_id = c.id),
    'is_mine', exists (select 1 from public.sellers s where s.id = c.seller_id and s.user_id = auth.uid()))
  from public.listing_cards(array[p_id]) c;
$$;

-- Catalog with optional tag filter (any of the given tags) and price range.
create or replace function public.search_listings(
  p_tags uuid[] default null, p_min bigint default null, p_max bigint default null,
  p_sort text default 'new', p_limit int default 40, p_offset int default 0)
returns setof jsonb language sql stable security invoker set search_path = public as $$
  with ids as (
    select l.id, l.price_minor, coalesce(l.published_at, l.created_at) as at
    from public.listings l
    where l.status = 'active'
      and (p_tags is null or cardinality(p_tags) = 0 or exists (
            select 1 from public.listing_tags lt where lt.listing_id = l.id and lt.taxonomy_id = any(p_tags)))
      and (p_min is null or l.price_minor >= p_min)
      and (p_max is null or l.price_minor <= p_max)
    order by case when p_sort = 'cheap' then l.price_minor end asc,
             case when p_sort = 'expensive' then l.price_minor end desc,
             coalesce(l.published_at, l.created_at) desc
    limit least(p_limit, 100) offset p_offset
  )
  select to_jsonb(c) from ids join lateral public.listing_cards(array[ids.id]) c on true
  order by case when p_sort = 'cheap' then ids.price_minor end asc,
           case when p_sort = 'expensive' then ids.price_minor end desc,
           ids.at desc;
$$;

-- Swipe: left = skip, up = save to favorites, right = want to buy. Updates tag preferences.
create or replace function public.record_swipe(p_listing uuid, p_direction text, p_source text default 'general')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_delta numeric;
begin
  if v_me is null then return; end if;
  if p_direction not in ('left', 'up', 'right') then raise exception 'bad direction'; end if;
  insert into public.swipes (user_id, listing_id, direction, feed_source)
  values (v_me, p_listing, p_direction, coalesce(p_source, 'general'));
  if p_direction = 'up' then
    insert into public.favorites (user_id, listing_id) values (v_me, p_listing) on conflict do nothing;
  end if;
  v_delta := case p_direction when 'right' then 0.15 when 'up' then 0.1 else -0.05 end;
  insert into public.user_preferences (user_id, taxonomy_id, weight, source)
  select v_me, lt.taxonomy_id, greatest(-1, least(1, v_delta)), 'swipe'
  from public.listing_tags lt where lt.listing_id = p_listing
  on conflict (user_id, taxonomy_id) do update
    set weight = greatest(-1, least(1, public.user_preferences.weight + v_delta)),
        updated_at = now();
end;
$$;

create or replace function public.toggle_favorite(p_listing uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  delete from public.favorites where user_id = auth.uid() and listing_id = p_listing;
  if found then return false; end if;
  insert into public.favorites (user_id, listing_id) values (auth.uid(), p_listing);
  return true;
end;
$$;

create or replace function public.my_favorites()
returns setof jsonb language sql stable security invoker set search_path = public as $$
  select to_jsonb(c) from public.favorites f
  join lateral public.listing_cards(array[f.listing_id]) c on true
  where f.user_id = auth.uid()
  order by f.created_at desc;
$$;

-- ---------------------------------------------------------------------------
-- Demo bouquets (test data until launch). Remove with:
--   update public.listings set status = 'hidden' where seller_id in (select id from public.sellers where is_demo);
-- ---------------------------------------------------------------------------
do $$
declare
  v_seller uuid;
  v_district uuid;
  v_id uuid;
  r record;
begin
  if exists (select 1 from public.sellers where is_demo) then return; end if;
  select id into v_district from public.districts where city_id = 'bishkek' order by sort limit 1;
  insert into public.sellers (user_id, type, name, district_id, is_demo)
  values (null, 'shop', 'Reflora · тестовый магазин', v_district, true) returning id into v_seller;

  for r in select * from (values
    ('Нежность в розовом', '15 пионовидных роз, эвкалипт', 350000::bigint, 420000::bigint, array['peony_roses','pink','gentle','bouquet']),
    ('Белое облако', 'Гортензия, белые розы, лизиантус', 480000, null, array['hydrangeas','roses','eustomas','white','minimal','bouquet']),
    ('Тюльпаны 25 шт.', 'Микс тюльпанов из Голландии', 220000, 260000, array['tulips','mixed','bright','mono']),
    ('Красная классика', '25 красных роз 60 см', 550000, null, array['roses','red','classic','mono']),
    ('Полевой сбор', 'Ромашки, гипсофила, лаванда', 180000, null, array['mix','mixed','wild','bouquet']),
    ('Коробка с пионами', 'Пионы в шляпной коробке', 650000, 750000, array['peonies','pink','luxury','box']),
    ('Хризантемы в корзине', 'Кустовые хризантемы, зелень', 290000, null, array['chrysanthemums','yellow','bright','basket']),
    ('Монобукет лилий', '7 белых лилий', 310000, null, array['lilies','white','classic','mono'])
  ) as t(title, composition, price, old_price, tags)
  loop
    insert into public.listings (seller_id, title, composition, description, price_minor, old_price_minor,
                                 quantity, condition, received_at, district_id, pickup_available,
                                 delivery_available, delivery_price_minor, status, published_at)
    values (v_seller, r.title, r.composition, 'Тестовый букет — заказ не будет выполнен.', r.price, r.old_price,
            3, 'new', current_date, v_district, true, true, 30000, 'active', now() - (random() * interval '3 days'))
    returning id into v_id;
    insert into public.listing_tags (listing_id, taxonomy_id)
    select v_id, t.id from public.taxonomy t where t.slug = any(r.tags)
    on conflict do nothing;
  end loop;
end $$;
