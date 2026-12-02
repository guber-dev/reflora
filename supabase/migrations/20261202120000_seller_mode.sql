-- Seller mode: exact shop address with a 2GIS link, and seller statistics (views, favorites, orders).
-- Districts are no longer asked for in the app; the columns stay (nullable) for old rows.

-- ---------------------------------------------------------------------------
-- Shop location: exact address (already exists) + a link to the place in 2GIS
-- ---------------------------------------------------------------------------
alter table public.sellers add column if not exists map_url text;
alter table public.sellers drop constraint if exists sellers_map_url_check;
alter table public.sellers add constraint sellers_map_url_check check (
  map_url is null
  or (length(map_url) <= 500 and map_url ~* '^https://([a-z0-9-]+\.)*2gis\.[a-z]{2,3}(/|$)')
);

create or replace function public.get_seller_page(p_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'type', s.type,
    'is_demo', s.is_demo,
    'verified', s.verified_at is not null,
    'verified_at', s.verified_at,
    'description', s.description,
    'address', s.address,
    'map_url', s.map_url,
    'instagram', s.instagram,
    'district_name', d.name_ru,
    'created_at', s.created_at,
    'is_mine', s.user_id = auth.uid(),
    'listings', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.published_at desc nulls last)
      from public.listings l
      join lateral public.listing_cards(array[l.id]) c on true
      where l.seller_id = s.id and l.status = 'active' and not l.is_anonymous
    ), '[]'::jsonb))
  from public.sellers s
  left join public.districts d on d.id = s.district_id
  where s.id = p_id and s.status = 'active';
$$;
grant execute on function public.get_seller_page(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Seller statistics for the seller's own listings.
--   impressions: the bouquet was shown in the swipe feed (one swipe = one showing)
--   views:       the bouquet page was opened
--   viewers:     distinct people (signed-in or anonymous device) who opened it
-- The seller's own actions are not counted. Events are read with definer rights
-- because the events table is admin-only.
-- ---------------------------------------------------------------------------
create index if not exists events_listing_idx on public.events ((props->>'listing_id'), name, created_at desc)
  where props ? 'listing_id';

create or replace function public.my_seller_stats(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_seller uuid;
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_since timestamptz;
  v_result jsonb;
begin
  select id into v_seller from public.sellers where user_id = auth.uid();
  if v_seller is null then
    return null;
  end if;
  v_since := date_trunc('day', now()) - make_interval(days => v_days - 1);

  with mine as (
    select l.id, l.title, l.status, l.rejection_reason, l.price_minor, l.created_at
    from public.listings l
    where l.seller_id = v_seller
  ),
  ev as (
    select e.props->>'listing_id' as lid, e.name, e.created_at,
           coalesce(e.user_id::text, e.anon_id) as who
    from public.events e
    where e.props ? 'listing_id'
      and e.name in ('swipe', 'listing_opened')
      and e.created_at >= v_since
      and e.user_id is distinct from auth.uid()
      and (e.props->>'listing_id') in (select id::text from mine)
  ),
  per as (
    select m.id,
      count(*) filter (where ev.name = 'swipe') as impressions,
      count(*) filter (where ev.name = 'listing_opened') as views,
      count(distinct ev.who) filter (where ev.name = 'listing_opened') as viewers
    from mine m
    left join ev on ev.lid = m.id::text
    group by m.id
  ),
  fav as (
    select f.listing_id as id, count(*) as favorites
    from public.favorites f
    where f.listing_id in (select id from mine)
    group by f.listing_id
  ),
  ord as (
    select o.listing_id as id,
      count(*) filter (where o.status not in ('cancelled', 'refunded')) as orders,
      coalesce(sum(o.total_minor) filter (where o.status in ('paid', 'accepted', 'in_delivery', 'ready_for_pickup', 'completed')), 0) as revenue_minor
    from public.orders o
    where o.seller_id = v_seller and o.created_at >= v_since
    group by o.listing_id
  ),
  lst as (
    select m.id, m.title, m.status, m.rejection_reason, m.price_minor, m.created_at,
      (select p.storage_path from public.listing_photos p
        where p.listing_id = m.id and coalesce(p.kind, 'photo') <> 'video'
        order by p.position limit 1) as photo,
      coalesce(per.impressions, 0) as impressions,
      coalesce(per.views, 0) as views,
      coalesce(per.viewers, 0) as viewers,
      coalesce(fav.favorites, 0) as favorites,
      coalesce(ord.orders, 0) as orders,
      coalesce(ord.revenue_minor, 0) as revenue_minor
    from mine m
    left join per on per.id = m.id
    left join fav on fav.id = m.id
    left join ord on ord.id = m.id
  ),
  daily as (
    select g::date as day,
      (select count(*) from ev where ev.name = 'listing_opened' and ev.created_at::date = g::date) as views,
      (select count(*) from ev where ev.name = 'swipe' and ev.created_at::date = g::date) as impressions
    from generate_series(v_since, date_trunc('day', now()), interval '1 day') g
  )
  select jsonb_build_object(
    'period_days', v_days,
    'totals', jsonb_build_object(
      'impressions', coalesce((select sum(impressions) from lst), 0),
      'views', coalesce((select sum(views) from lst), 0),
      'viewers', (select count(distinct who) from ev where name = 'listing_opened'),
      'favorites', coalesce((select sum(favorites) from lst), 0),
      'orders', coalesce((select sum(orders) from lst), 0),
      'revenue_minor', coalesce((select sum(revenue_minor) from lst), 0),
      'active_listings', (select count(*) from mine where status = 'active')
    ),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'views', views, 'impressions', impressions) order by day) from daily), '[]'::jsonb),
    'listings', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from lst r), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.my_seller_stats(int) from public, anon;
grant execute on function public.my_seller_stats(int) to authenticated;

-- Seller's sales list (orders for the seller's listings), newest first.
create or replace function public.my_sales(p_limit int default 50)
returns table (
  id uuid, number bigint, status text, delivery_type text, total_minor bigint, currency text,
  created_at timestamptz, listing_id uuid, listing_title text
)
language sql stable security invoker set search_path = public as $$
  select o.id, o.number, o.status, o.delivery_type, o.total_minor, o.currency, o.created_at, l.id, l.title
  from public.orders o
  join public.listings l on l.id = o.listing_id
  where o.seller_id = public.my_seller_id()
  order by o.created_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;
grant execute on function public.my_sales(int) to authenticated;
