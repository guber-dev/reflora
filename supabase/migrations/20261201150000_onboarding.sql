-- Onboarding questionnaire (gender, birth date, favourite flowers/colours, pickup addresses)
-- and anonymous resale of bouquets.

-- Birth date: for birthday bonuses and age-aware recommendations later.
alter table public.profiles add column if not exists birth_date date
  check (birth_date is null or birth_date >= date '1900-01-01');

-- Anonymous resale: the buyer does not see the seller's name on the card.
alter table public.listings add column if not exists is_anonymous boolean not null default false;

-- Card shape: same columns as before, the seller name is hidden for anonymous listings.
create or replace function public.listing_cards(p_ids uuid[])
returns table (
  id uuid, title text, description text, composition text,
  price_minor bigint, old_price_minor bigint, currency text,
  condition text, received_at date,
  pickup_available boolean, delivery_available boolean, delivery_price_minor bigint,
  status text, available_qty int,
  seller_id uuid, seller_name text, seller_type text, seller_is_demo boolean,
  district_name text, photos text[], video text, tags jsonb, published_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select l.id, l.title, l.description, l.composition,
         l.price_minor, l.old_price_minor, l.currency,
         l.condition, l.received_at,
         l.pickup_available, l.delivery_available, l.delivery_price_minor,
         l.status, public.listing_available_qty(l.id),
         s.id,
         case when l.is_anonymous and s.user_id is distinct from auth.uid() then 'Анонимный продавец' else s.name end,
         s.type, s.is_demo,
         d.name_ru,
         coalesce((select array_agg(p.storage_path order by p.position) from public.listing_photos p
                   where p.listing_id = l.id and p.kind = 'photo'), '{}'),
         (select p.storage_path from public.listing_photos p where p.listing_id = l.id and p.kind = 'video' limit 1),
         coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'slug', t.slug, 'name', t.name_ru) order by t.kind, t.sort)
                   from public.listing_tags lt join public.taxonomy t on t.id = lt.taxonomy_id
                   where lt.listing_id = l.id), '[]'::jsonb),
         l.published_at
  from public.listings l
  join public.sellers s on s.id = l.seller_id
  left join public.districts d on d.id = coalesce(l.district_id, s.district_id)
  where l.id = any(p_ids);
$$;

-- Saves the questionnaire in one go. Chosen flowers/colours become positive preference weights,
-- which get_feed already uses to rank bouquets, so the feed is personal from the first swipe.
create or replace function public.save_onboarding(
  p_gender text,
  p_birth_date date,
  p_tags uuid[],
  p_status text default 'completed')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'auth required'; end if;
  if p_gender is not null and p_gender not in ('female', 'male', 'other') then raise exception 'bad gender'; end if;
  if p_status not in ('completed', 'skipped') then raise exception 'bad status'; end if;
  if p_birth_date is not null and (p_birth_date < date '1900-01-01' or p_birth_date > current_date) then
    raise exception 'bad birth date';
  end if;

  update public.profiles
     set gender = p_gender, birth_date = p_birth_date, onboarding_status = p_status
   where id = v_me;

  -- Replace earlier questionnaire answers; preferences learned from swipes and purchases stay.
  delete from public.user_preferences
   where user_id = v_me and source = 'onboarding'
     and taxonomy_id <> all(coalesce(p_tags, '{}'));

  insert into public.user_preferences (user_id, taxonomy_id, weight, source)
  select v_me, t.id, 0.6, 'onboarding'
  from public.taxonomy t
  where t.id = any(coalesce(p_tags, '{}')) and t.kind in ('flower', 'color')
  on conflict (user_id, taxonomy_id) do update
    set weight = greatest(public.user_preferences.weight, 0.6), source = 'onboarding', updated_at = now();
end;
$$;

revoke all on function public.save_onboarding(text, date, uuid[], text) from public, anon;
grant execute on function public.save_onboarding(text, date, uuid[], text) to authenticated;

-- Questionnaire answers for editing them later from the profile.
create or replace function public.my_onboarding_tags()
returns uuid[] language sql stable security invoker set search_path = public as $$
  select coalesce(array_agg(taxonomy_id), '{}') from public.user_preferences
  where user_id = auth.uid() and source = 'onboarding' and weight > 0;
$$;
