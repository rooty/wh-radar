# wh-radar

Погода сейчас и прогноз + оповещения в Telegram. React SPA и API на одном Cloudflare Worker (Static Assets), D1, Cron Triggers.

## Быстрый старт

```bash
npm install
cp .dev.vars.example .dev.vars        # заполнить секреты при необходимости
npm run db:migrate:local               # схема D1 локально
npm run dev                            # http://localhost:5173
```

## Скрипты

| Команда | Что делает |
|---|---|
| `npm run dev` | Vite + Worker (Cloudflare Vite plugin), локальная D1 |
| `npm run build` | Проверка типов и сборка в `dist/` |
| `npm test` | Unit-тесты (Vitest) |
| `npm run cf-typegen` | Перегенерировать `worker/worker-configuration.d.ts` после изменения `wrangler.jsonc` |
| `npm run deploy` | Сборка и `wrangler deploy` |

## Первый деплой

```bash
npx wrangler login
npx wrangler d1 create wh-radar        # вставить database_id в wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put SESSION_SECRET
npm run deploy
```

## Структура

```
src/        React-приложение (i18n: ru, en, uk, pl)
worker/     Worker: Hono API (/api/*), cron
shared/     Общий код фронта и воркера
migrations/ SQL-миграции D1
```
