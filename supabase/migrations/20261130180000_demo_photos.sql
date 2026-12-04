-- Photos for the demo bouquets (generated, hosted on the Higgsfield CDN).
-- listing_photos.storage_path accepts absolute https URLs (see photoUrl in apps/mobile/src/lib/listings.ts).
-- Idempotent: only adds a photo to demo listings that have none yet.
insert into public.listing_photos (listing_id, storage_path, position)
select l.id, p.url, 0
from public.listings l
join public.sellers s on s.id = l.seller_id and s.is_demo
join (values
  ('Нежность в розовом',   'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180519_bf2005e6-a9e6-457f-a078-1cf26286025f.jpeg'),
  ('Белое облако',         'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180517_f85a3bcb-2e72-4bf7-9b1a-5e0dc074a5e8.jpeg'),
  ('Тюльпаны 25 шт.',      'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180517_399d58c0-5902-4aa9-b5ff-127f9d36321c.jpeg'),
  ('Красная классика',     'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180517_d328e614-2297-4d75-ac3c-0ab2b8c94f1e.jpeg'),
  ('Полевой сбор',         'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180517_bc1f1668-9f57-4b8c-ae31-7faa053750c1.jpeg'),
  ('Коробка с пионами',    'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180520_16a38b9b-f53f-431e-a656-444420dab160.jpeg'),
  ('Хризантемы в корзине', 'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180518_c845f7ee-f030-4ca4-a729-441f08d1a736.jpeg'),
  ('Монобукет лилий',      'https://d8j0ntlcm91z4.cloudfront.net/user_3LxlCHKgxKa6gBrQ0pZdaV6QIal/hf_20261130_180518_5f608d8d-5a6b-4ae3-8553-71cf93b3fcd3.jpeg')
) as p(title, url) on p.title = l.title
where not exists (select 1 from public.listing_photos x where x.listing_id = l.id);
