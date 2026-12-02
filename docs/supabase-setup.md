# Настройка входа (делает владелец)

Вход в Reflora: только Google и Apple. Вход по телефону отключён (Twilio не работает в Кыргызстане).
Проект Supabase: `txaksafqoozvdpjngjit` (организация Reflora).
Адрес возврата для всех провайдеров: `https://txaksafqoozvdpjngjit.supabase.co/auth/v1/callback`

## 1. Адреса в Supabase
Authentication → URL Configuration:
- Site URL: `https://flava.world`
- Redirect URLs: `https://flava.world/**`, `https://www.flava.world/**`, `https://reflora.me/**`, `reflora://auth/callback`, `http://localhost:8081/**`

## 2. Google (console.cloud.google.com, проект Reflora)
1. Google Auth Platform → Branding: название Reflora, User support email — своя почта. Audience: External. Contact: своя почта. Create.
2. Clients → Create client → Web application, имя «Reflora web».
   - Authorized JavaScript origins: `https://flava.world`, `https://reflora.me`
   - Authorized redirect URIs: адрес возврата выше.
3. Client ID и Client secret → Supabase → Authentication → Sign In / Providers → Google → включить, сохранить.
4. Audience → Publish app (иначе войти смогут только тестовые пользователи).

## 3. Apple (developer.apple.com → Certificates, Identifiers & Profiles)
Team ID: `H8V94H9P5W`.
1. Identifiers → «+» → App IDs → App. Description `Reflora`, Bundle ID Explicit `me.reflora.app`, в Capabilities отметить **Sign In with Apple** → Continue → Register.
2. Identifiers → «+» → Services IDs. Description `Reflora Web`, Identifier `me.reflora.web` → Register.
   Открыть его → отметить Sign In with Apple → Configure: Primary App ID `me.reflora.app`,
   Domains `txaksafqoozvdpjngjit.supabase.co`, `flava.world`, `reflora.me`; Return URLs — адрес возврата выше. Save.
3. Keys → «+» → имя `Reflora Sign in`, отметить Sign In with Apple → Configure → `me.reflora.app` → Register.
   Скачать .p8 (скачивается один раз!) и записать Key ID. Файл никому не пересылать.
4. Supabase → Providers → Apple → включить:
   - Client IDs: `me.reflora.web,me.reflora.app` (Services ID первым: Supabase берёт первый ID для входа на сайте)
   - Secret Key: подписанный ключ (JWT) из Team ID, Key ID и .p8. Генератор — на странице документации Supabase «Login with Apple». Ключ действует 6 месяцев, потом сгенерировать заново.

## 4. Сделать себя администратором
После первого входа в приложение выполнить в Supabase → SQL Editor (подставить свою почту):

```sql
insert into public.admin_users (user_id, role)
select id, 'owner' from auth.users where email = 'you@example.com'
on conflict (user_id) do update set role = excluded.role;
```

## Переменные окружения приложения
Значения по умолчанию уже прописаны в `apps/mobile/src/lib/config.ts`. Переопределить можно через
`EXPO_PUBLIC_SUPABASE_URL` и `EXPO_PUBLIC_SUPABASE_KEY`.
