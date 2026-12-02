# wh-radar

Веб-приложение погоды и осадков с оповещениями в Telegram.  
React SPA и API работают на одном Cloudflare Worker (Static Assets), D1 и Cron Triggers.

## Возможности
- **Текущая погода и прогноз** (48 часов + 14 дней + качество воздуха AQI) через Open-Meteo с кэшированием в Workers Cache.
- **Поиск городов и геолокация** с обратным геокодированием.
- **Радар осадков** (Leaflet + RainViewer) с воспроизведением кадров и адаптивной темой.
- **Уведомления в Telegram**: дождь/снег, заморозки, жара, сильный ветер, гроза, ежедневная сводка, тихие часы, дедупликация срабатываний.
- **Бот как интерфейс**: `/now`, `/today`, `/week`, `/alerts`, `/settings`, `/stop`, отправка геолокации или названия города.
- **4 языка**: RU, EN, UK, PL; метрическая/имперская система, 24h/12h, светлая/тёмная/авто тема.

## Быстрый старт

```bash
npm install
cp .dev.vars.example .dev.vars        # заполнить секреты при необходимости
npm run db:migrate:local               # применить схему D1 локально
npm run dev                            # http://localhost:5173
```

## Скрипты

| Команда | Что делает |
|---|---|
| `npm run dev` | Vite + Worker (`@cloudflare/vite-plugin`), локальная D1 |
| `npm run build` | Проверка типов и сборка в `dist/` |
| `npm test` | Unit-тесты (Vitest) |
| `npm run typecheck` | Проверка TypeScript (`tsc -b`) |
| `npm run cf-typegen` | Перегенерация типов `worker/worker-configuration.d.ts` после правок `wrangler.jsonc` |
| `npm run deploy` | Сборка и деплой (`wrangler deploy`) |

## Деплой на Cloudflare

1. Создайте базу D1 и вставьте `database_id` в `wrangler.jsonc`:
   ```bash
   npx wrangler login
   npx wrangler d1 create wh-radar
   npm run db:migrate:remote
   ```
2. Установите `TELEGRAM_BOT_USERNAME` в `wrangler.jsonc` (в `vars`) и загрузите секреты:
   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   npx wrangler secret put SESSION_SECRET
   ```
3. Задеплойте Worker:
   ```bash
   npm run deploy
   ```
4. Привяжите Telegram webhook к вашему `*.workers.dev` URL:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://<your-worker>.workers.dev/api/telegram/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
   ```

## Структура

```
src/        React SPA (компоненты, хуки, i18n: ru, en, uk, pl)
worker/     Cloudflare Worker: Hono API (/api/*), Telegram-бот, Cron оповещений
shared/     Общие типы, коды погоды WMO, единицы измерения, шаблоны бота
migrations/ SQL-миграции D1
```
