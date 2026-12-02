# Flava (ранее Reflora)

Маркетплейс цветов с социальными связями, персональными рекомендациями и реферальной системой. Первый рынок — Бишкек.

- `apps/mobile` — приложение Expo: сайт flava.world, iOS и Android из одного кода
- `apps/admin` — админка (Next.js), появится на этапе админки
- `supabase/migrations` — схема базы, права доступа (RLS) и серверные функции

Документ с объёмом MVP и архитектурой: https://claude.ai/artifact/WSij56bM38nP2a46qqGS1X

## Название
Публичное имя — **Flava**, домен flava.world (с 2026-12-02; раньше Reflora, reflora.me).
Технические идентификаторы остаются старыми, их менять нельзя без новой регистрации:
Bundle ID / package `me.reflora.app`, Apple Services ID `me.reflora.web`, Expo slug `reflora`,
URL-схема `reflora://`, проект Supabase `reflora`, ключи локального хранилища `reflora.*`.
