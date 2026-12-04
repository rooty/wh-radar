# wh-radar

**Прогноз погоды, живой радар осадков, AI-сводка дня и Telegram-уведомления на одном Cloudflare Worker.**

[![CI](https://github.com/rooty/wh-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/rooty/wh-radar/actions/workflows/ci.yml)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1%20%2B%20AI-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[English](README.md) · **Русский**

---

## Скриншоты

| AI-сводка дня и прогноз | Интерактивный радар осадков |
| :---: | :---: |
| ![AI-сводка дня и прогноз](docs/screenshots/forecast-ai-briefing.png) | ![Интерактивный радар осадков](docs/screenshots/precipitation-radar.png) |

| Тема «Янтарь» и команды бота | Общие и личные оповещения |
| :---: | :---: |
| ![Тема Янтарь и команды бота](docs/screenshots/telegram-amber.png) | ![Общие и личные оповещения](docs/screenshots/shared-alerts-warszawa.png) |

| Телеметрия дома (Philips) и электроэнергия (Tauron) |
| :---: |
| ![Телеметрия дома и электроэнергия](docs/screenshots/indoor-energy-charts-g11.png) |

---

## Возможности

- **Прогноз и краткосрочный радар осадков (Open-Meteo)**:
  - Текущая погода, ощущаемая температура, ветер и порывы, влажность, давление, УФ-индекс, облачность, восход/закат.
  - **2-часовой прогноз с шагом 15 минут**, **почасовой на 48 часов** и **прогноз на 14 дней**.
  - **Качество воздуха и огород**: индекс AQI, PM2.5, PM10, пыльца (берёза, ольха, злаки), температура и влажность почвы.
  - Поиск городов, геолокация с обратным геокодированием, сохранённые места и модалка сравнения городов (**Сравнить**).
- **AI-сводка дня (Cloudflare Workers AI)**:
  - Три карточки: **Одежда на день**, **Огород на неделю**, **Пыль и аллергены** — генерация на модели `@cf/meta/llama-3.1-8b-instruct-fast` с опциональным фолбэком на OpenAI-compatible API (`AI_API_BASE_URL` / `AI_API_KEY`) и шаблонный fallback.
- **Интерактивный радар осадков**:
  - Карта **Leaflet + OpenStreetMap + RainViewer** с анимацией кадров и легендой интенсивности (`Небольшой`, `Умеренный`, `Сильный`, `Ливень / гроза`).
- **Telegram-бот и синхронизация между устройствами**:
  - Команды: `/now`, `/today`, `/week`, `/home`, `/energy`, `/alerts`, `/settings`, `/site`, `/stop`, `/help`.
  - Можно отправить боту название города или геолокацию, использовать inline-режим (`@wh_radar_bot Варшава`) или открывать сайт как Telegram Mini App (`initData`).
  - Синхронизация профиля между браузерами и телефоном через `/site` (одноразовая ссылка для восстановления сессии).
- **Общие и личные оповещения**:
  - Типы правил: `precip` (дождь/снег), `temp_low`, `temp_high`, `wind`, `storm`, `pollen` и ежедневная сводка `daily_summary` (например, в `06:00` с прогнозом одежды, огорода и аллергенов).
  - **Общие правила** (видны всем пользователям с персональным тумблером вкл/выкл) + **личные правила**, тихие часы, упреждение и дедупликация срабатываний.
- **Темы и языки**:
  - **4 темы**: `Авто`, `Светлая`, `Тёмная`, `Янтарь`.
  - **4 языка**: `RU`, `EN`, `UK`, `PL`, переключение `°C`/`°F`, `м/с`/`mph` и `24h`/`12h`.

---

## Быстрый старт (локальная разработка)

```bash
npm install
cp .dev.vars.example .dev.vars        # заполните секреты при необходимости
npm run db:migrate:local               # примените схему D1 локально
npm run dev                            # http://localhost:5173
```

### Основные команды

| Команда | Описание |
|---|---|
| `npm run dev` | Vite + Cloudflare Worker (`@cloudflare/vite-plugin`) и локальная D1 |
| `npm run build` | Проверка типов (`tsc -b`) и сборка в `dist/` |
| `npm test` | Unit-тесты (Vitest) |
| `npm run typecheck` | Проверка TypeScript во всех конфигах |
| `npm run cf-typegen` | Перегенерация типов `worker/worker-configuration.d.ts` после правок `wrangler.jsonc` |
| `npm run db:migrate:local` | Применение миграций D1 локально |
| `npm run db:migrate:remote` | Применение миграций D1 в production |
| `npm run deploy` | Сборка и деплой (`wrangler deploy`) |

---

## Деплой на Cloudflare

### 1. Создайте базу D1 и примените миграции

```bash
npx wrangler login
npx wrangler d1 create wh-radar
```

Укажите свои значения в `wrangler.jsonc`:
- `d1_databases[0].database_id` — ID созданной базы D1;
- `vars.TELEGRAM_BOT_USERNAME` — username вашего Telegram-бота (без `@`);
- `vars.APP_ORIGIN` — URL вашего Worker (`https://<your-worker>.workers.dev` или свой домен).

Примените миграции в удалённой базе:

```bash
npm run db:migrate:remote
```

### 2. Загрузите секреты

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put SESSION_SECRET
npx wrangler secret put CRON_SECRET
```

> Опционально: вместо Cloudflare Workers AI можно подключить любой OpenAI-compatible endpoint через `AI_API_BASE_URL` и `AI_API_KEY`.

### 3. Задеплойте Worker

```bash
npm run deploy
```

### 4. Настройте Telegram webhook и меню команд

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<your-worker>.workers.dev/api/telegram/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'

# Синхронизировать команды бота (/now, /today, /week, /alerts, /settings, /site, /stop, /help)
curl -X POST "https://<your-worker>.workers.dev/api/telegram/sync-commands" \
  -H "X-Cron-Secret: <CRON_SECRET>"
```

### 5. Расписание оповещений (Cron)

Выберите один из вариантов:
- Раскомментируйте `"triggers": { "crons": ["*/15 * * * *"] }` в `wrangler.jsonc` (если на аккаунте Cloudflare есть свободный слот Cron Triggers); **или**
- Вызывайте `POST /api/cron/alerts` каждые 15 минут с внешнего сервера/cron:

```bash
curl -fsS -X POST "https://<your-worker>.workers.dev/api/cron/alerts" \
  -H "X-Cron-Secret: <CRON_SECRET>"
```

---

## Опционально: Philips Air Performer и Tauron eLicznik

- **Philips Air Performer (`AMF765` / `AMF870`)**: сбор по локальному CoAP (`UDP 5683`) температуры, влажности, PM2.5, индекса аллергенов (IAI), газов/VOC и ресурса фильтров, а также удалённое управление (включение, `Auto`/`Sleep`/`Turbo`, циркуляция/обогрев, цель °C) со вкладки `Дом и энергия` и кнопками в `/home`, подсказки проветривания («дом ↔ улица») и алерт при пропадании связи > 35 мин:

```bash
uv run --with aioairctrl python3 scripts/philips-collector.py \
  --host 192.168.0.101 \
  --url https://<your-worker>.workers.dev/api/indoor \
  --secret "<CRON_SECRET>" \
  --poll-commands \
  --command-interval 15 \
  --interval 300
```

- **Tauron eLicznik (`elicznik`)**: синхронизация почасового расхода электроэнергии в локальную SQLite и Cloudflare D1 (графики `14 дней` с уличной `°C` / `12 месяцев` / `24 часа`, прогноз до конца месяца, сравнение год-к-году YoY, прогресс 2-месячного цикла расчётов по тарифу G11, команда `/energy`, утренний отчёт и алерт при остановке синхронизации):

```bash
python3 scripts/tauron-collector.py \
  --days 5 \
  --url https://<your-worker>.workers.dev/api/energy \
  --secret "<CRON_SECRET>"
```

---

## Структура проекта

```text
src/
  components/    React-компоненты (прогноз, AI-сводка, HomeEnergySummaryStrip, IndoorAirCard, TauronEnergyCard, радар, панель алертов, ...)
  hooks/         Хуки настроек (localStorage + D1) и запросов TanStack Query
  i18n/          Локализация интерфейса (ru, en, uk, pl)
worker/
  routes/        Hono API (/api/forecast, /api/alerts, /api/indoor, /api/indoor/control, /api/energy, /api/telegram, /api/me, ...)
  services/      Погода, геокодер, радар, AI-сводка, домашние датчики, Tauron, оповещения, бот, сессии, D1
shared/          Общие типы, коды WMO, единицы измерения, команды и переводы бота
migrations/      SQL-миграции Cloudflare D1 (0001..0007)
scripts/         Опциональные локальные коллекторы (philips-collector.py, tauron-collector.py)
docs/            Скриншоты и материалы для документации
```

---

## Лицензия

[MIT](LICENSE)
