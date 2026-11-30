# Настройка Supabase (делает владелец в дашборде)

Проект: `txaksafqoozvdpjngjit` (организация Reflora).

## 1. URL и редиректы
Authentication → URL Configuration:
- Site URL: `https://reflora.me`
- Redirect URLs: `https://reflora.me/**`, `reflora://auth/callback`, `http://localhost:8081/**`

## 2. Вход по телефону (SMS / WhatsApp)
Authentication → Sign In / Providers → Phone → Enable.
- SMS provider: **Twilio** (Account SID, Auth Token, Message Service SID).
- Для WhatsApp в Twilio нужен одобренный WhatsApp-отправитель (WhatsApp Sender) и шаблон OTP.
- До подключения Twilio можно добавить тестовые номера (Test OTP) прямо в настройках провайдера.

## 3. Google
1. Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application).
2. Authorized redirect URI: `https://txaksafqoozvdpjngjit.supabase.co/auth/v1/callback`
3. Client ID и Secret вставить в Supabase → Providers → Google.

## 4. Apple
1. developer.apple.com → Identifiers: App ID `me.reflora.app` с включённым Sign in with Apple.
2. Services ID (например `me.reflora.web`), домен `txaksafqoozvdpjngjit.supabase.co`, return URL `https://txaksafqoozvdpjngjit.supabase.co/auth/v1/callback`.
3. Keys → новый ключ с Sign in with Apple → скачать .p8.
4. Supabase → Providers → Apple: Client IDs = `me.reflora.app,me.reflora.web`, Secret сгенерировать из .p8 (Team ID, Key ID).

## 5. Сделать себя администратором
После первого входа в приложение выполнить в SQL Editor:

```sql
insert into public.admin_users (user_id, role)
select id, 'owner' from auth.users
where phone = '996XXXXXXXXX' or email = 'you@example.com'
on conflict (user_id) do update set role = excluded.role;
```

## Переменные окружения приложения
Значения по умолчанию уже прописаны в `apps/mobile/src/lib/config.ts`. Переопределить можно через
`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`.
