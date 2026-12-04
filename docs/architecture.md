# Архитектура

## Стек
Expo SDK 58 + React Native 0.88 + Expo Router (`apps/mobile`), web/iOS/Android из одного кода. Backend: Supabase (Postgres, Auth, Storage, RLS), проект `reflora` (txaksafqoozvdpjngjit, eu-central-1). Хостинг web: Vercel (деплой из main, два `vercel.json`). Админка внутри приложения (`src/app/admin`), не отдельный сайт.

## Web
`npm run build:web`: Expo-экспорт, `index.html` → `app.html`, плюс статический лендинг для магазинов (`apps/mobile/landing`, кладётся как `landing.html`: файл `index.html` Vercel отдал бы на `/` раньше любых rewrites, в том числе на app.flava.world). На flava.world корень = лендинг; приложением остаются `/admin`, `/auth`, `/legal`, `/s`, `/listing`, `/seller`. Вернуть веб-приложение покупателям: откатить rewrites в обоих vercel.json. Хост `app.flava.world` (Telegram Mini App) отдаёт приложение на всех путях. Кабинет магазина: маршруты `/partner/*` (вкладки Главная, Заказы, Букеты, Магазин; на широком экране меню слева), хост `partner.flava.world` отдаёт приложение и редиректит `/` на `/partner`; служебные экраны магазина (`/shop/*`, `/plans`, `/sale/[id]`, `/seller-help`) общие. В приложении покупателя режима продавца нет (`lib/seller-mode.tsx` только хранит магазин пользователя).

## БД (`supabase/migrations`, 35 таблиц, ~83 функции)
- Профили и доступ: profiles, admin_users, user_preferences, consents, user_blocks, addresses, private_contacts, cities, districts (в UI не используются), taxonomy, settings.
- Социальное: connections, connection_permissions, share_links, referrals, events, swipes, favorites.
- Каталог: sellers (map_url, verified_at), listings, listing_photos, listing_tags, shop_verification_requests.
- Заказы и деньги: orders (payment_mode `platform|direct`), order_status_history, payments, payment_accounts (QR платформы), seller_payouts, points_ledger, tasks, task_submissions.
- Тарифы: seller_plans, seller_subscriptions (лимиты проверяются триггерами).
- Модерация/аудит: reports, admin_audit_log.
Правила: схема меняется только новыми файлами миграций; не править применённые. Ключевые RPC: create_order, claim_payment, confirm_payment, advance_order, cancel_order, search_listings, my_seller_stats, my_sales, admin_grant_plan, delete_my_account, report_listing.

## Интеграции
Supabase Auth (Google, Apple; Telegram в мини-аппе через edge function `telegram-auth`), Google Cloud OAuth (проект reflora-516312, опубликован), Apple Sign In (Services ID me.reflora.web, bundle me.reflora.app), Vercel, App Store Connect / TestFlight, 2ГИС (ссылки), WhatsApp/Telegram продавца (контакт). Не используются: Twilio/SMS.

## Безопасность
RLS включён на всех 35 таблицах; функции с `security definer` для привилегированных операций; админ определяется по `admin_users`; удаление аккаунта (RPC), блокировки, жалобы на объявления; галочка снимается при смене названия магазина (защита в БД); приватные контакты (`private_contacts`) читает и пишет только владелец записи; выдача получателю идёт через RPC доставки (`get_order_delivery_info`, `recipient_delivery_options`). Секреты (Apple .p8, ключи ASC, токены Supabase) в репо не хранятся. Apple Sign In secret (JWT) истекает 2027-05-29 — перевыпустить заранее.

## Дизайн-система
Тёмный `#0B0B0D`, белый, акцент красно-розовый (`#FF2E63` тёмная тема, `#E8194F` светлая). Светлая/тёмная/системная тема, ключ хранения `reflora.theme`. Токены: `src/theme/tokens.ts`, провайдер `src/theme/theme.tsx`; компоненты `src/components/ui`. «Бумажные» листы (детали букета, блок оплаты) всегда светлые. Логотип «Искра» (сердце + искра), исходники `apps/mobile/assets/brand`.
