# Процедуры

## Миграции SQL (Supabase)
1. Файл в `supabase/migrations/<timestamp>_<name>.sql`; копия для владельца при необходимости.
2. Supabase MCP `apply_migration` раньше зависал на подтверждении; 2026-12-22 после явного «да» владельца сработал сразу, пробовать его первым. Запасной путь: Chrome владельца (залогинен в Supabase) → SQL Editor проекта `txaksafqoozvdpjngjit` → вставить SQL, Run, подтвердить «destructive»-диалог. Спросить явное ОК владельца перед Run.
3. Применять миграцию **до** мержа кода, который от неё зависит. Проверить результат запросом.
4. Для рискованных миграций (RLS, платежи) сначала ревью агентом `reviewer`.

## Оплата напрямую магазину (2026-12-04)
1. Миграция `20261203150000_direct_payment.sql` (копия `/mnt/project-files/sql/direct-payment.sql`): таблица реквизитов, бакеты, новые `get_order_payment`/`claim_payment`, продавец может отклонить оплату. Режим не переключает.
2. Магазины загружают QR: приложение «Профиль → Оплата от покупателей» или flava.world/shop/payment.
3. Переключение: `/mnt/project-files/sql/direct-payment-switch.sql` (новая строка `payment.mode = "direct"` в settings). Только когда у активных магазинов есть реквизиты: иначе заказ у магазина без QR не оформится. Проверка: `select s.name from sellers s left join seller_payment_details d on d.seller_id=s.id where s.status='active' and d.seller_id is null;`
4. Откат режима: вставить строку `payment.mode = "platform"`. Старые сборки iOS (до этой) показывают QR магазина битой картинкой, но реквизиты текстом и «Я оплатил» работают.

## Сборка iOS и релиз
- Бесплатные облачные сборки Expo исчерпаны; сборки идут на Mac владельца (`~/reflora`).
- Загрузка в App Store Connect: `xcrun altool --upload-app --type ios -f <ipa> --apiKey <KEY_ID> --apiIssuer <ISSUER>` (ключ «Reflora EAS», .p8 лежит у владельца в `~/.appstoreconnect/private_keys`). `eas submit` не использовать (не настраивает ключ без диалога).
- Карточка App Store, ревью-заметки, App Privacy: `listing.md` в общей папке проекта (`appstore/`).
- iOS не продаёт тарифы (3.1.1). Отправка на ревью разрешена владельцем 2026-12-03.
- Версию, «Что нового», привязку билда и отправку на ревью можно сделать без браузера: публичный App Store Connect API с JWT (ES256), подписанным тем же .p8 ключом.
- Сборка: `cd apps/mobile && eas build --platform ios --profile production --local --non-interactive --output ~/reflora/<имя>.ipa` (buildNumber растёт сам, хранится в EAS).

## OTA-обновления (EAS Update, с 1.0.1)
- Приложение (с 1.0.1, билд 13+) при запуске скачивает новый JS-бандл, а применяет его на следующем запуске. Канал сборки production, runtimeVersion = версия приложения (policy appVersion).
- Выпустить: `cd apps/mobile && eas update --channel production --platform ios --message "<что изменилось>"`. Обновление получат только сборки с той же версией (сейчас 1.0.1).
- OTA подходит только для JS, текстов и картинок. Новый нативный пакет, плагин, разрешение или изменение app.json (иконки, домены) требует новой сборки и ревью; тогда поднимать версию (1.0.2), иначе старые сборки получат несовместимый бандл.
- Откат: `eas update:rollback` или повторный `eas update` с предыдущего коммита.
- Бесплатный тариф Expo: 1 000 пользователей, скачавших обновление за месяц, и 100 ГБ трафика. Сверх лимита ничего не списывается, обновления просто перестают доходить до новых пользователей.

## Домены и вход
flava.world (основной), www → apex; reflora.me и www.reflora.me → 308 на flava.world. Supabase Site URL и Redirect URLs, Google OAuth origins и Apple Services ID настроены (детали `supabase-setup.md`). Старые TestFlight-сборки с applinks:reflora.me теряют universal links, новая сборка исправляет.

## Кабинет магазина partner.flava.world (2026-12-04)
Код: маршруты `/partner` (Главная, Заказы, Букеты, Магазин), вход и регистрация магазина внутри. Уже работает по адресам flava.world/partner и app.flava.world/partner. Чтобы открыть на своём домене:
1. Vercel → проект → Settings → Domains → добавить `partner.flava.world` (DNS: CNAME на Vercel, как app.flava.world). Корень `/` редиректится на `/partner` (vercel.json).
2. Supabase → Authentication → URL Configuration → Redirect URLs: добавить `https://partner.flava.world/**` (иначе Google/Apple вернут на flava.world).
3. Позже: отдельный бот для магазинов с мини-аппом на partner.flava.world (функции `telegram-auth` нужен его токен).

## Telegram Mini App
Код: `apps/mobile/src/lib/telegram.ts`, `src/components/telegram-bridge.tsx`, вход `supabase/functions/telegram-auth` (проверка подписи initData токеном бота, пользователь `tg<id>.<метка из токена>@telegram.flava.world`; для поддомена telegram.flava.world почту (MX) не настраивать никогда; смена токена бота меняет адреса, то есть создаст новые аккаунты, Telegram id в `app_metadata.telegram_id`). Адрес мини-аппа `https://app.flava.world` (на этом хосте все пути отдают `app.html`, правило в обоих vercel.json). Запуск:
Бот `@app_flava_bot`. Запуск:
1. BotFather → Bot Settings → Configure Mini App (главный мини-апп) → URL `https://app.flava.world`; Menu Button → тот же URL.
2. Supabase → Edge Functions → Secrets: `TELEGRAM_BOT_TOKEN` (токен только туда, не в репо, доки и чат).
3. Функция `telegram-auth` выложена из репо с **Verify JWT выключенным**.
4. Supabase → Auth → Providers: Email включён (сессия выдаётся через одноразовую magic-link без письма). Auth → Rate limits: «token verifications» поднять (все входы идут с IP функции).
5. Vercel → Domains: `app.flava.world`.
Ссылки в мини-апп: `t.me/app_flava_bot?startapp=s_<код>` (шаринг), `i_<код>` (инвайт), `l_<uuid>` (букет). Привязка Google/Apple: функция `telegram-link` (Verify JWT выключен, тот же секрет), Supabase → Auth → Sign In / Providers → «Allow manual linking» включить, Auth → URL Configuration → Redirect URLs добавить `https://app.flava.world/**`. Бот отвечает на /start функцией `telegram-bot` (Verify JWT выключен, тот же секрет): приветствие с кнопкой мини-аппа и ссылкой на partner.flava.world. Вебхук подключён 2026-12-07. После смены токена бота его надо подключить заново: временно вернуть разовую настройку (см. историю PR #49) или вызвать `setWebhook` с `secret_token` = HMAC-SHA256(токен, "flava-bot-webhook"), первые 64 hex-символа. Публичной настройки в функции нет намеренно. Поддержка через бота (2026-12-08): любое сообщение пользователя боту (кроме /start) функция `telegram-bot` копирует владельцу в Telegram с `ID: <чат>` в тексте; владелец отвечает кнопкой «Ответить» (reply) на это сообщение, ответ уходит пользователю. Без таблиц. Нужен секрет `SUPPORT_CHAT_ID` в Supabase (числовой id чата владельца или группы; узнать: написать боту `/id`) и передеплой функции. Приветствие до Start: BotFather → `/setdescription` (длинное, видно на пустом чате) и `/setabouttext` (короткое, в профиле бота); в приложении кнопки «Поддержка» ведут на `t.me/app_flava_bot?start=support`. Профиль в мини-аппе → «Привязать Google или Apple». Если Google/Apple уже был отдельным аккаунтом: админка → «Аккаунты» → @ник Telegram + почта → «Объединить» (миграция `20261205120000_merge_accounts.sql`; функции `telegram-auth` и `telegram-link` деплоить только после неё).

## Проверки кода
`cd apps/mobile && npx tsc --noEmit && npx expo lint`. Веб с замоканной сетью проверять через Playwright (облако не достаёт до supabase.co).

## Вход через Telegram на partner.flava.world (2026-12-07)
Виджет Telegram Login: кнопка на странице входа кабинета (`telegram-login-widget.tsx`), функция `telegram-auth` принимает `{ widget: {...} }` и проверяет подпись (ключ SHA-256 от токена бота). Нужно: 1) в BotFather `/setdomain` для @app_flava_bot → `partner.flava.world`; 2) передеплоить функцию `telegram-auth` (Verify JWT выключен). Без этого кнопка не заработает.

## Тарифы скрыты до 8 марта 2027 включительно
`plansEnabled = false` в `src/lib/plans.ts`; миграция `20261207120000_free_uploads_until_jan10.sql` снимает лимиты бесплатного плана. К 9 марта вернуть старые лимиты (значения в комментарии миграции) и включить `plansEnabled`.
