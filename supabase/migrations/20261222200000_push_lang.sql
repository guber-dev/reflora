-- Push texts in the person's interface language (ru / ky / en).
-- The app writes profiles.lang whenever the language is known or changed (lib/i18n, LangSync).
-- Re-creates the three push senders from 20261214200000_push.sql and 20261216090000_received_wishlists.sql with translated texts.

alter table public.profiles add column if not exists lang text check (lang in ('ru', 'ky', 'en'));

create or replace function public.push_lang(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select lang from public.profiles where id = p_user), 'ru');
$$;
revoke all on function public.push_lang(uuid) from public, anon, authenticated;

create or replace function public.push_tr(p_lang text, p_ru text, p_ky text, p_en text) returns text
language sql immutable as $$
  select case p_lang when 'ky' then p_ky when 'en' then p_en else p_ru end;
$$;

create or replace function public.orders_gift_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  surprise boolean;
  lang text;
begin
  if new.delivery_type = 'delivery_gift' and new.recipient_user_id is not null
     and new.status = 'in_delivery' and old.status is distinct from 'in_delivery' then
    select g.surprise into surprise from public.order_gifts g where g.order_id = new.id;
    lang := public.push_lang(new.recipient_user_id);
    begin
      perform public.push_to_user(
        new.recipient_user_id,
        case when coalesce(surprise, false)
             then public.push_tr(lang, 'Вам едет сюрприз', 'Сизге сюрприз келе жатат', 'A surprise is on its way')
             else public.push_tr(lang, 'Вам едет букет', 'Сизге гүлдесте келе жатат', 'A bouquet is on its way') end,
        public.push_tr(lang, 'Подарок уже в пути. Подробности во вкладке «Заказы» → «Мне»',
                             'Белек жолдо. Толугураак «Буйрутмалар» → «Мага» бөлүмүндө',
                             'Your gift is on the way. Details in Orders → For me'),
        '/orders'
      );
    exception when others then
      null; -- пуш никогда не ломает смену статуса заказа
    end;
  end if;
  return new;
end;
$$;

create or replace function public.send_wishlist_alerts()
returns integer language plpgsql security definer set search_path = public as $$
declare
  u record;
  lang text;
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
    lang := public.push_lang(u.user_id);
    begin
      perform public.push_to_user(
        u.user_id,
        case when lang = 'en' then
               case when u.cnt = 1 then '“' || left(u.title, 40) || '” is no longer available'
                    else u.cnt || ' bouquets from your wishlist are no longer available' end
             when lang = 'ky' then
               case when u.cnt = 1 then '«' || left(u.title, 40) || '» гүлдестеси жок болуп калды'
                    else 'Вишлистиңдеги ' || u.cnt || ' гүлдесте жок болуп калды' end
             when u.cnt = 1 then 'Букета «' || left(u.title, 40) || '» больше нет в наличии'
             else u.cnt || case when u.cnt % 10 between 2 and 4 and u.cnt % 100 not between 12 and 14 then ' букета' else ' букетов' end
                  || ' из твоего вишлиста больше нет в наличии' end,
        case when u.cnt = 1 then public.push_tr(lang,
               'Его купил другой покупатель или магазин снял его с продажи. Посмотри похожие',
               'Аны башка бирөө сатып алды же дүкөн сатуудан алды. Окшошторун карап көр',
               'Someone else bought it or the shop took it off sale. See similar ones')
             else public.push_tr(lang,
               'Их купили другие покупатели или магазины сняли их с продажи. Посмотри похожие',
               'Аларды башкалар сатып алышты же дүкөндөр сатуудан алышты. Окшошторун карап көр',
               'Others bought them or the shops took them off sale. See similar ones') end,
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

create or replace function public.send_date_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Bishkek')::date;
  r record;
  n integer := 0;
  lang text;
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
    lang := public.push_lang(r.owner_id);
    begin
    perform public.push_to_user(
      r.owner_id,
      case r.lead_days when 0 then public.push_tr(lang, 'Сегодня: ', 'Бүгүн: ', 'Today: ')
                       when 1 then public.push_tr(lang, 'Завтра: ', 'Эртең: ', 'Tomorrow: ')
                       when 3 then public.push_tr(lang, 'Через 3 дня: ', '3 күндөн кийин: ', 'In 3 days: ')
                       else public.push_tr(lang, 'Через неделю: ', 'Бир аптадан кийин: ', 'In a week: ') end || r.name,
      case when r.wishlist_code is not null
           then public.push_tr(lang, 'Загляни в вишлист: там то, что хочется получить в подарок',
                                     'Вишлистке кирип көр: ал жерде белекке алгысы келген нерселер бар',
                                     'Check the wishlist: it has what they would love to get')
           else public.push_tr(lang, 'Самое время выбрать букет во Flava',
                                     'Flava''дан гүлдесте тандоого убакыт келди',
                                     'Time to pick a bouquet on Flava') end,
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
