# Запуск Reflora: что сделать владельцу

Всё ниже требует ваших аккаунтов или подтверждений, поэтому сделать это за вас нельзя.
Порядок важен: сначала сайт, потом iOS.

## 1. Вход (если ещё не сделано)
Google и Apple в Supabase — см. `docs/supabase-setup.md`. Проверьте, что вы в проекте **reflora**
(адрес страницы содержит `txaksafqoozvdpjngjit`).

## 2. Сделать себя администратором
1. Откройте сайт (или локальную версию) и войдите через Google или Apple.
2. Supabase → SQL Editor, выполните (подставьте свою почту):
```sql
insert into public.admin_users (user_id, role)
select id, 'owner' from auth.users where email = 'you@example.com'
on conflict (user_id) do update set role = excluded.role;
```
3. В профиле появится кнопка «Админка» (или откройте `/admin`).

## 3. Добавить QR-реквизиты
Админка → «QR-реквизиты» → загрузите картинки QR каждой карты. Пока нет ни одного QR,
покупатель видит «реквизиты ещё не добавлены».

## 4. Сайт flava.world (Vercel, бесплатно)
1. vercel.com → войти через GitHub → Add New Project → репозиторий `guber-dev/reflora`.
2. Root Directory оставьте `./` — настройки сборки лежат в `vercel.json` в корне репозитория. Framework Preset: Other. Deploy.
   Код должен быть в ветке `main` (PR #1 смёржен), иначе Vercel соберёт пустой репозиторий.
3. Project → Settings → Domains → добавить `flava.world` и `www.flava.world` (старые `reflora.me` можно оставить как редирект).
   Vercel покажет DNS-записи (A `76.76.21.21` и CNAME для www) — добавьте их у регистратора домена.
4. Supabase → Authentication → URL Configuration: Site URL `https://flava.world`,
   Redirect URLs `https://flava.world/**`, `https://www.flava.world/**`, `https://reflora.me/**`, `reflora://auth/callback`.

## 5. iOS (TestFlight)
Приложение создано в App Store Connect (ID 6841113547); на 2026-12-03 в TestFlight сборка 1.0.0 (9), актуальный статус в `status.md`. Исторически: 1 декабря, сборка 1.0.0 (5)
в TestFlight, группа «Team (Expo)», вы добавлены тестировщиком.
Новые сборки Claude делает на вашем Mac (папка `~/reflora`): `eas build --local`, загрузка ключом
App Store Connect API «Reflora EAS» (файл в `~/.appstoreconnect/private_keys`). Бесплатные облачные сборки
Expo ограничены числом в месяц, поэтому локальная сборка — основной путь.
Осталось: в App Store Connect заполнить карточку для публикации (описание, скриншоты, политика
`https://flava.world/legal/privacy`, категория «Покупки»).

## 6. Перед открытием для всех
- Юрист проверяет политику конфиденциальности (`apps/mobile/src/app/legal/privacy.tsx`).
- Тестовые букеты скрыть (SQL Editor):
```sql
update public.listings set status = 'hidden'
where seller_id in (select id from public.sellers where is_demo);
```

## 7. Тарифы продавцов (PR «Тарифы продавцов»)
1. Supabase → SQL Editor → вставьте целиком файл `supabase/migrations/20261201120000_seller_plans.sql` → Run.
   Он создаёт тарифы «Старт» (бесплатно), «Плюс» и «Про», лимиты в базе и бакет `listing-videos`.
2. Цены и лимиты меняются в админке → «Тарифы». Там же подтверждаются оплаты тарифов (как оплаты заказов).
3. Для iOS нужна новая сборка: добавлен модуль `expo-video` (проигрывание видео букета).
