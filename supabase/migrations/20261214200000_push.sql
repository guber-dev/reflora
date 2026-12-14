-- Flava 2.0, этап 7: пуш-уведомления через сервис Expo.
-- Токены устройств, напоминания о важных датах (pg_cron, 10:00 по Бишкеку) и «Вам едет букет» получателю подарка.
-- Отправка идёт из базы через pg_net на https://exp.host; ключ APNs хранится в Expo (Credentials), не здесь.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens(user_id);
-- RLS без политик: клиент работает только через функции ниже
alter table public.push_tokens enable row level security;

create or replace function public.save_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if length(p_token) > 200 or p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]+\]$' then raise exception 'bad token'; end if;
  -- перепривязка токена нужна, когда на одном телефоне сменили аккаунт
  insert into public.push_tokens(token, user_id, platform, updated_at)
  values (p_token, auth.uid(), p_platform, now())
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- не больше 10 устройств на человека (Expo принимает до 100 сообщений за запрос)
  delete from public.push_tokens t where t.user_id = auth.uid() and t.token in (
    select x.token from public.push_tokens x where x.user_id = auth.uid() order by x.updated_at desc offset 10);
end;
$$;

create or replace function public.drop_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

revoke all on function public.save_push_token(text, text) from public, anon;
revoke all on function public.drop_push_token(text) from public, anon;
grant execute on function public.save_push_token(text, text) to authenticated;
grant execute on function public.drop_push_token(text) to authenticated;

-- Одно сообщение на все устройства человека
create or replace function public.push_to_user(p_user uuid, p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  msgs jsonb;
begin
  select jsonb_agg(jsonb_build_object('to', t.token, 'title', p_title, 'body', p_body, 'sound', 'default',
                                      'data', jsonb_build_object('url', p_url)))
    into msgs
  from public.push_tokens t where t.user_id = p_user;
  if msgs is null then return; end if;
  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := msgs,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
  );
end;
$$;
revoke all on function public.push_to_user(uuid, text, text, text) from public, anon, authenticated;

-- Напоминания о датах: один раз на дату и день
create table if not exists public.date_reminders_sent (
  date_id uuid not null references public.special_dates(id) on delete cascade,
  for_day date not null,
  primary key (date_id, for_day)
);
alter table public.date_reminders_sent enable row level security;

create or replace function public.send_date_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Bishkek')::date;
  r record;
  n integer := 0;
begin
  for r in
    select d.id, d.owner_id, d.name, d.lead_days, today + d.lead_days as target
    from public.special_dates d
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
      'Самое время выбрать букет во Flava',
      '/catalog'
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

select cron.unschedule('flava-date-reminders') where exists (select 1 from cron.job where jobname = 'flava-date-reminders');
select cron.schedule('flava-date-reminders', '0 4 * * *', 'select public.send_date_reminders()');

-- «Вам едет букет»: получателю подарка, когда магазин передал заказ в доставку
create or replace function public.orders_gift_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  surprise boolean;
begin
  if new.delivery_type = 'delivery_gift' and new.recipient_user_id is not null
     and new.status = 'in_delivery' and old.status is distinct from 'in_delivery' then
    select g.surprise into surprise from public.order_gifts g where g.order_id = new.id;
    begin
      perform public.push_to_user(
        new.recipient_user_id,
        case when coalesce(surprise, false) then 'Вам едет сюрприз' else 'Вам едет букет' end,
        'Подарок уже в пути. Подробности во вкладке «Заказы» → «Мне»',
        '/orders'
      );
    exception when others then
      null; -- пуш никогда не ломает смену статуса заказа
    end;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_gift_push on public.orders;
create trigger orders_gift_push after update of status on public.orders
  for each row execute function public.orders_gift_push();
