-- New filter group «Не только цветы»: sweets, berries/fruit, toys.
alter table public.taxonomy drop constraint if exists taxonomy_kind_check;
alter table public.taxonomy add constraint taxonomy_kind_check check (kind in ('flower', 'color', 'style', 'format', 'extra'));

insert into public.taxonomy (kind, slug, name_ru, sort) values
  ('extra', 'sweets', 'Сладости', 1),
  ('extra', 'fruit', 'Ягоды и фрукты', 2),
  ('extra', 'toys', 'Игрушки', 3)
on conflict (kind, slug) do nothing;

-- tag already imported shop listings by title
insert into public.listing_tags (listing_id, taxonomy_id)
select l.id, t.id
from public.listings l
join public.sellers s on s.id = l.seller_id and s.user_id is null
join public.taxonomy t on t.kind = 'extra' and (
     (t.slug = 'sweets' and l.title ~* 'сладост|шоколад|десерт|конфет|kinder|мадлен|макарон')
  or (t.slug = 'fruit'  and l.title ~* 'клубник|ягод|фрукт|банан')
  or (t.slug = 'toys'   and l.title ~* 'игруш|зайчик|библ|мишк'))
on conflict do nothing;
