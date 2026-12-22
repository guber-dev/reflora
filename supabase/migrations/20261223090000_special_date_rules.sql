-- Flava 2.0.1: праздники с плавающей датой в «Важных датах».
-- special_dates.rule: День матери в Кыргызстане (третье воскресенье мая), Орозо айт и Курман айт
-- (лунный календарь: таблица примерных дат, точную дату объявляет муфтият, обновлять таблицу раз в несколько лет).
-- Для строки с rule on_date хранит ближайшую дату (для сортировки), напоминание считается по правилу на год цели.

alter table public.special_dates add column if not exists rule text;
alter table public.special_dates drop constraint if exists special_dates_rule_check;
alter table public.special_dates add constraint special_dates_rule_check
  check (rule is null or rule in ('mothers_day_kg', 'orozo_ait', 'kurman_ait'));

create or replace function public.special_date_on(p_rule text, p_year int)
returns date language sql immutable set search_path = public as $$
  select case p_rule
    -- третье воскресенье мая: первое воскресенье + 14 дней
    when 'mothers_day_kg' then make_date(p_year, 5, 1) + ((7 - extract(dow from make_date(p_year, 5, 1))::int) % 7) + 14
    when 'orozo_ait' then (array['2027-03-10','2028-02-27','2029-02-15','2030-02-05','2031-01-25']::date[])[p_year - 2026]
    when 'kurman_ait' then (array['2027-05-16','2028-05-05','2029-04-24','2030-04-13','2031-04-02']::date[])[p_year - 2026]
  end
$$;
grant execute on function public.special_date_on(text, int) to authenticated;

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
        (d.rule is not null and public.special_date_on(d.rule, extract(year from today + d.lead_days)::int) = today + d.lead_days)
        or (d.rule is null and not d.yearly and d.on_date = today + d.lead_days)
        or (d.rule is null and d.yearly and extract(month from d.on_date) = extract(month from today + d.lead_days)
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
