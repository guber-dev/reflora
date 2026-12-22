-- Machine translations of shop texts (button «Перевести» in the bouquet card).
-- Written and read only by the edge function translate-listing (service role). Clients have no access:
-- RLS on, no policies. src_hash = hash of the source texts, so an edited description is translated again.
create table if not exists public.listing_translations (
  listing_id uuid not null references public.listings(id) on delete cascade,
  lang text not null check (lang in ('ru', 'ky', 'en')),
  src_hash text not null,
  description text,
  composition text,
  created_at timestamptz not null default now(),
  primary key (listing_id, lang)
);

alter table public.listing_translations enable row level security;
revoke all on public.listing_translations from public, anon, authenticated;
