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

## 4. Сайт reflora.me (Vercel, бесплатно)
1. vercel.com → войти через GitHub → Add New Project → репозиторий `guber-dev/reflora`.
2. Root Directory оставьте `./` — настройки сборки лежат в `vercel.json` в корне репозитория. Framework Preset: Other. Deploy.
   Код должен быть в ветке `main` (PR #1 смёржен), иначе Vercel соберёт пустой репозиторий.
3. Project → Settings → Domains → добавить `reflora.me` и `www.reflora.me`.
   Vercel покажет DNS-записи (A `76.76.21.21` и CNAME для www) — добавьте их у регистратора домена.
4. Supabase → Authentication → URL Configuration: Site URL `https://reflora.me`,
   Redirect URLs `https://reflora.me/**`, `reflora://auth/callback`.

## 5. iOS (TestFlight) — Mac не нужен
Сборка идёт в облаке Expo (EAS Build). Команды можно запустить на любом компьютере с Node.js
(Windows, Mac или Linux) — или попросите Claude запустить их на вашем компьютере.
1. Создайте бесплатный аккаунт на expo.dev.
2. В папке `apps/mobile`: `npx eas-cli login`, затем `npx eas-cli build -p ios --profile production`.
   EAS сам создаст сертификаты — войдите своим Apple ID, когда спросит.
3. `npx eas-cli submit -p ios` — сборка уйдёт в App Store Connect → TestFlight.
4. В App Store Connect заполните карточку: описание, скриншоты, ссылка на политику
   `https://reflora.me/legal/privacy`, категория «Покупки».

## 6. Перед открытием для всех
- Юрист проверяет политику конфиденциальности (`apps/mobile/src/app/legal/privacy.tsx`).
- Тестовые букеты скрыть (SQL Editor):
```sql
update public.listings set status = 'hidden'
where seller_id in (select id from public.sellers where is_demo);
```
