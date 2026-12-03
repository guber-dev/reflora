# Процедуры

## Миграции SQL (Supabase)
1. Файл в `supabase/migrations/<timestamp>_<name>.sql`; копия для владельца при необходимости.
2. Supabase MCP `apply_migration` зависает на подтверждении, которое не доходит до владельца. Рабочий путь: Chrome владельца (залогинен в Supabase) → SQL Editor проекта `txaksafqoozvdpjngjit` → вставить SQL, Run, подтвердить «destructive»-диалог. Спросить явное ОК владельца перед Run.
3. Применять миграцию **до** мержа кода, который от неё зависит. Проверить результат запросом.
4. Для рискованных миграций (RLS, платежи) сначала ревью агентом `reviewer`.

## Сборка iOS и релиз
- Бесплатные облачные сборки Expo исчерпаны; сборки идут на Mac владельца (`~/reflora`).
- Загрузка в App Store Connect: `xcrun altool --upload-app --type ios -f <ipa> --apiKey <KEY_ID> --apiIssuer <ISSUER>` (ключ «Reflora EAS», .p8 лежит у владельца в `~/.appstoreconnect/private_keys`). `eas submit` не использовать (не настраивает ключ без диалога).
- Карточка App Store, ревью-заметки, App Privacy: `listing.md` в общей папке проекта (`appstore/`).
- iOS не продаёт тарифы (3.1.1). Отправка на ревью разрешена владельцем 2026-12-03.

## Домены и вход
flava.world (основной), www → apex; reflora.me и www.reflora.me → 308 на flava.world. Supabase Site URL и Redirect URLs, Google OAuth origins и Apple Services ID настроены (детали `supabase-setup.md`). Старые TestFlight-сборки с applinks:reflora.me теряют universal links, новая сборка исправляет.

## Проверки кода
`cd apps/mobile && npx tsc --noEmit && npx expo lint`. Веб с замоканной сетью проверять через Playwright (облако не достаёт до supabase.co).
