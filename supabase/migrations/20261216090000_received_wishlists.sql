-- Flava 2.0: wishlists other people sent me («Вишлист → Близких»).
-- 1) Opening a wishlist link saves its owner to my «Близкие» (one contact per person, several lists per contact)
--    and, when the owner shares a birthday, adds it to my dates with a reminder.
-- 2) The list of people whose wishlists I keep, for the wishlist tab and the contact card.
-- 3) «Нет в наличии»: a bouquet from my wishlist was sold to someone else or taken off sale.
--    At most one such push a day; never when the bouquet was bought as a gift for me (no spoiled surprise).
-- 4) A birthday reminder for a contact with a wishlist opens that wishlist.

-- 1. Lists I received, per contact. The owner of a list is never stored here: it is resolved on the server.
create table if not exists public.gift_contact_wishlists (
  contact_id uuid not null references public.gift_contacts(id) on delete cascade,
  code text not null check (length(code) between 1 and 64),
  added_at timestamptz not null default now(),
  primary key (contact_id, code)
);
alter table public.gift_contact_wishlists enable row level security;
drop policy if exists "own contact wishlists" on public.gift_contact_wishlists;
create policy "own contact wishlists" on public.gift_contact_wishlists for all
  using (exists (select 1 from public.gift_contacts g where g.id = contact_id and g.owner_id = auth.uid()))
  with check (exists (select 1 from public.gift_contacts g where g.id = contact_id and g.owner_id = auth.uid()));
grant select, delete on public.gift_contact_wishlists to authenticated;

-- contacts saved with the «Сохранить в близкие» button before this migration
insert into public.gift_contact_wishlists(contact_id, code, added_at)
select g.id, lower(g.wishlist_code), g.created_at from public.gift_contacts g
where g.wishlist_code is not null and g.deleted_at is null
on conflict do nothing;

-- Save the wishlist behind a link. Returns the contact, whether the contact and the list are new
-- (undo removes only what this call added) and whether a birthday was added to my dates. Own wishlist: null.
create or replace function public.save_received_wishlist(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r record;
  o record;
  c record;
  v_contact uuid;
  v_created boolean := false;
  v_date boolean := false;
  v_new_list boolean := false;
  v_code text := lower(trim(p_code));
begin
  if me is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.profiles where id = me and status <> 'active') then raise exception 'not allowed'; end if;
  select * into r from public._resolve_wishlist(v_code);
  if r.owner is null then raise exception 'wishlist not found'; end if;
  if r.owner = me then return null; end if;
  if public.is_blocked_between(r.owner, me) then raise exception 'not allowed'; end if;
  select p.display_name, p.share_phone, p.share_birthday, p.birth_date, pc.phone into o
  from public.profiles p left join public.private_contacts pc on pc.user_id = p.id
  where p.id = r.owner and p.status = 'active';
  if not found then raise exception 'wishlist not found'; end if;

  -- the same person may already be in my contacts through another of their links
  for c in
    select g.id, w.code from public.gift_contacts g
    join public.gift_contact_wishlists w on w.contact_id = g.id
    where g.owner_id = me and g.deleted_at is null
    order by g.created_at
  loop
    if (select x.owner from public._resolve_wishlist(c.code) x) = r.owner then
      v_contact := c.id;
      exit;
    end if;
  end loop;

  if v_contact is null then
    insert into public.gift_contacts(owner_id, name, phone, wishlist_code)
    values (me, left(coalesce(nullif(trim(o.display_name), ''), 'Друг'), 30),
            case when o.share_phone then left(o.phone, 40) end, v_code)
    returning id into v_contact;
    v_created := true;
  else
    -- checkout delivers to the address of the latest list
    update public.gift_contacts set wishlist_code = v_code where id = v_contact;
  end if;
  v_new_list := not exists (select 1 from public.gift_contact_wishlists where contact_id = v_contact and code = v_code);
  insert into public.gift_contact_wishlists(contact_id, code) values (v_contact, v_code)
  on conflict (contact_id, code) do nothing;

  if o.share_birthday and o.birth_date is not null
     and not exists (select 1 from public.special_dates d where d.owner_id = me and d.contact_id = v_contact) then
    insert into public.special_dates(owner_id, contact_id, name, on_date, yearly, remind, lead_days)
    values (me, v_contact,
            left('День рождения: ' || (select name from public.gift_contacts where id = v_contact), 42),
            make_date(2000, extract(month from o.birth_date)::int, extract(day from o.birth_date)::int),
            true, true, 3);
    v_date := true;
  end if;

  return jsonb_build_object('contact_id', v_contact, 'created', v_created, 'new_list', v_new_list, 'date_added', v_date);
end;
$$;
revoke execute on function public.save_received_wishlist(text) from public, anon;
grant execute on function public.save_received_wishlist(text) to authenticated;

-- 2. People whose wishlists I keep: one row per list. My name for the person, their own name and photo,
--    the list, its size, up to 3 photos, how many bouquets are no longer available, the shared birthday.
create or replace function public.my_received_wishlists()
returns table (contact_id uuid, contact_name text, owner_name text, avatar_path text, code text, list_name text,
               items int, unavailable int, photos text[], added_at timestamptz, birth_month int, birth_day int)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); w record; r record;
begin
  if me is null then return; end if;
  if exists (select 1 from public.profiles where id = me and status <> 'active') then return; end if;
  for w in
    select g.id, g.name, x.code, x.added_at from public.gift_contacts g
    join public.gift_contact_wishlists x on x.contact_id = g.id
    where g.owner_id = me and g.deleted_at is null
    order by x.added_at desc
  loop
    select * into r from public._resolve_wishlist(w.code);
    if r.owner is null or r.owner = me or public.is_blocked_between(r.owner, me) then continue; end if;
    return query
    with ids as (
      select wi.listing_id, wi.created_at from public.wishlist_items wi where wi.wishlist_id = r.wl and not r.is_default
      union all
      select f.listing_id, f.created_at from public.favorites f where f.user_id = r.owner and r.is_default
    ), cards as (
      select l.id, i.created_at,
             (l.status = 'active' and public.listing_available_qty(l.id) > 0) as available,
             (select ph.storage_path from public.listing_photos ph where ph.listing_id = l.id order by ph.position limit 1) as photo
      from ids i join public.listings l on l.id = i.listing_id
      where l.status in ('active', 'sold', 'hidden')
    )
    select w.id, w.name, p.display_name, p.avatar_path, w.code, r.list_name,
           (select count(*)::int from cards),
           (select count(*)::int from cards where not available),
           coalesce((select array_agg(s.photo) from (
              select k.photo from cards k where k.photo is not null
              order by k.available desc, k.created_at desc limit 3) s), '{}'),
           w.added_at,
           case when p.share_birthday and p.birth_date is not null then extract(month from p.birth_date)::int end,
           case when p.share_birthday and p.birth_date is not null then extract(day from p.birth_date)::int end
    from public.profiles p where p.id = r.owner and p.status = 'active';
  end loop;
end;
$$;
revoke execute on function public.my_received_wishlists() from public, anon;
grant execute on function public.my_received_wishlists() to authenticated;

-- 3. «Нет в наличии». The trigger only notes who should hear about it; a daily job sends one push per person.
create table if not exists public.wishlist_alerts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (user_id, listing_id)
);
alter table public.wishlist_alerts enable row level security; -- no policies: only server functions use it

create or replace function public.listings_wishlist_alert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'active' and new.status in ('sold', 'hidden') then
    begin
      insert into public.wishlist_alerts(user_id, listing_id)
      select distinct u.user_id, new.id from (
        select f.user_id from public.favorites f where f.listing_id = new.id
        union
        select w.user_id from public.wishlist_items wi join public.wishlists w on w.id = wi.wishlist_id
        where wi.listing_id = new.id
      ) u
      where not exists ( -- bought it themselves, or someone bought it as a gift for them
        select 1 from public.orders o
        where o.listing_id = new.id and o.status not in ('cancelled', 'refunded')
          and (o.buyer_id = u.user_id or o.recipient_user_id = u.user_id)
      )
      on conflict do nothing;
    exception when others then
      null; -- an alert never blocks a sale
    end;
  end if;
  return new;
end;
$$;
drop trigger if exists listings_wishlist_alert on public.listings;
create trigger listings_wishlist_alert after update of status on public.listings
  for each row execute function public.listings_wishlist_alert();

create or replace function public.send_wishlist_alerts()
returns integer language plpgsql security definer set search_path = public as $$
declare
  u record;
  n integer := 0;
begin
  for u in
    select a.user_id, count(*)::int as cnt, min(l.title) as title
    from public.wishlist_alerts a join public.listings l on l.id = a.listing_id
    where a.sent_at is null and l.status <> 'active'
      -- still in their wishlist, and still not a gift on its way to them
      and (exists (select 1 from public.favorites f where f.user_id = a.user_id and f.listing_id = a.listing_id)
           or exists (select 1 from public.wishlist_items wi join public.wishlists w on w.id = wi.wishlist_id
                      where w.user_id = a.user_id and wi.listing_id = a.listing_id))
      and not exists (select 1 from public.orders o where o.listing_id = a.listing_id
                      and o.status not in ('cancelled', 'refunded')
                      and (o.buyer_id = a.user_id or o.recipient_user_id = a.user_id))
    group by a.user_id
  loop
    begin
      perform public.push_to_user(
        u.user_id,
        case when u.cnt = 1 then 'Букета «' || left(u.title, 40) || '» больше нет в наличии'
             else u.cnt || case when u.cnt % 10 between 2 and 4 and u.cnt % 100 not between 12 and 14 then ' букета' else ' букетов' end
                  || ' из твоего вишлиста больше нет в наличии' end,
        case when u.cnt = 1 then 'Его купил другой покупатель или магазин снял его с продажи. Посмотри похожие'
             else 'Их купили другие покупатели или магазины сняли их с продажи. Посмотри похожие' end,
        '/likes'
      );
      n := n + 1;
    exception when others then
      null;
    end;
  end loop;
  -- everything noted so far is done: sent now, or no longer relevant
  update public.wishlist_alerts set sent_at = now() where sent_at is null;
  return n;
end;
$$;
revoke all on function public.send_wishlist_alerts() from public, anon, authenticated;

-- 12:00 in Bishkek, once a day
select cron.unschedule('flava-wishlist-alerts') where exists (select 1 from cron.job where jobname = 'flava-wishlist-alerts');
select cron.schedule('flava-wishlist-alerts', '0 6 * * *', 'select public.send_wishlist_alerts()');

-- 4. Date reminders: a contact with a wishlist opens that wishlist instead of the catalog.
create or replace function public.send_date_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Bishkek')::date;
  r record;
  n integer := 0;
begin
  for r in
    select d.id, d.owner_id, d.name, d.lead_days, today + d.lead_days as target, g.wishlist_code
    from public.special_dates d
    left join public.gift_contacts g on g.id = d.contact_id and g.deleted_at is null
    where d.remind
      and (
        (not d.yearly and d.on_date = today + d.lead_days)
        or (d.yearly and extract(month from d.on_date) = extract(month from today + d.lead_days)
            and (extract(day from d.on_date) = extract(day from today + d.lead_days)
                 -- 29 февраля в невисокосный год вспоминаем 28-го
                 or (extract(month from d.on_date) = 2 and extract(day from d.on_date) = 29
                     and extract(day from today + d.lead_days) = 28
                     and extract(day from (today + d.lead_days + 1)) = 1)))
      )
  loop
    insert into public.date_reminders_sent(date_id, for_day) values (r.id, today) on conflict do nothing;
    if not found then continue; end if;
    begin
    perform public.push_to_user(
      r.owner_id,
      case r.lead_days when 0 then 'Сегодня: ' || r.name
                       when 1 then 'Завтра: ' || r.name
                       when 3 then 'Через 3 дня: ' || r.name
                       else 'Через неделю: ' || r.name end,
      case when r.wishlist_code is not null then 'Загляни в вишлист: там то, что хочется получить в подарок'
           else 'Самое время выбрать букет во Flava' end,
      case when r.wishlist_code is not null then '/wishlist/' || r.wishlist_code else '/catalog' end
    );
    n := n + 1;
    exception when others then
      null; -- одна неудачная отправка не отменяет остальные напоминания
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.send_date_reminders() from public, anon, authenticated;
