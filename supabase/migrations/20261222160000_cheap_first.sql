-- Affordable bouquets first (owner, 2026-12-22): the feed and the default catalog order go by price tier,
-- and only inside a tier by taste / novelty. Nothing is hidden.
-- Tier 0: below the threshold, 1: up to twice the threshold, 2: dearer.
-- The threshold is a setting in som (admin → Настройки); 0 switches tiers off.
insert into public.settings (key, value, comment)
select 'feed.cheap_first_som', '5000', 'Букеты до этой цены (сом) показываются первыми; 0 = выключить'
where not exists (select 1 from public.settings where key = 'feed.cheap_first_som');

create or replace function public.price_tier(p_price_minor bigint, p_threshold_som numeric)
returns int language sql immutable set search_path = public as $$
  select case when coalesce(p_threshold_som, 0) <= 0 then 0
              else least(2, floor(p_price_minor / (p_threshold_som * 100)))::int end;
$$;

create or replace function public.get_feed(p_limit int default 20, p_exclude uuid[] default '{}')
returns setof jsonb
language sql stable security invoker set search_path = public as $$
  with cfg as materialized (
    select public.setting_num('feed.cheap_first_som', 5000) as threshold
  ), candidates as (
    select l.id,
           public.price_tier(l.price_minor, cfg.threshold) as tier,
           coalesce((select sum(up.weight) from public.listing_tags lt
                     join public.user_preferences up on up.taxonomy_id = lt.taxonomy_id and up.user_id = auth.uid()
                     where lt.listing_id = l.id), 0)
           + greatest(0, 1 - extract(epoch from (now() - coalesce(l.published_at, l.created_at))) / 604800.0) * 0.3
           + random() * 0.25 as score
    from public.listings l cross join cfg
    where l.status = 'active'
      and l.id <> all(p_exclude)
      and public.listing_available_qty(l.id) > 0
      and not exists (select 1 from public.sellers s where s.id = l.seller_id and s.user_id = auth.uid())
      and not exists (select 1 from public.swipes w where w.user_id = auth.uid() and w.listing_id = l.id
                      and w.created_at > now() - interval '3 days')
    order by tier, score desc
    limit greatest(1, least(p_limit, 50))
  )
  select to_jsonb(c) || jsonb_build_object('score', cand.score, 'price_tier', cand.tier)
  from candidates cand
  join lateral public.listing_cards(array[cand.id]) c on true
  order by cand.tier, cand.score desc;
$$;

-- Tiers apply to the default order ('new') only; «Дешевле» and «Дороже» stay plain price orders.
create or replace function public.search_listings(
  p_tags uuid[] default null, p_min bigint default null, p_max bigint default null,
  p_sort text default 'new', p_limit int default 40, p_offset int default 0)
returns setof jsonb language sql stable security invoker set search_path = public as $$
  with cfg as materialized (
    select public.setting_num('feed.cheap_first_som', 5000) as threshold
  ), ids as (
    select l.id, l.price_minor, coalesce(l.published_at, l.created_at) as at,
           public.price_tier(l.price_minor, cfg.threshold) as tier
    from public.listings l cross join cfg
    where l.status = 'active'
      and (p_tags is null or cardinality(p_tags) = 0 or exists (
            select 1 from public.listing_tags lt where lt.listing_id = l.id and lt.taxonomy_id = any(p_tags)))
      and (p_min is null or l.price_minor >= p_min)
      and (p_max is null or l.price_minor <= p_max)
    order by case when p_sort = 'cheap' then l.price_minor end asc,
             case when p_sort = 'expensive' then l.price_minor end desc,
             case when p_sort not in ('cheap', 'expensive') then public.price_tier(l.price_minor, cfg.threshold) end asc,
             coalesce(l.published_at, l.created_at) desc, l.id
    limit least(p_limit, 100) offset p_offset
  )
  select to_jsonb(c) || jsonb_build_object('price_tier', ids.tier)
  from ids join lateral public.listing_cards(array[ids.id]) c on true
  order by case when p_sort = 'cheap' then ids.price_minor end asc,
           case when p_sort = 'expensive' then ids.price_minor end desc,
           case when p_sort not in ('cheap', 'expensive') then ids.tier end asc,
           ids.at desc, ids.id;
$$;
