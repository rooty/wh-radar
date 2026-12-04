# wh-radar

**Weather forecast, live precipitation radar, AI daily briefings, and Telegram alerts — running on a single Cloudflare Worker.**

[![CI](https://github.com/rooty/wh-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/rooty/wh-radar/actions/workflows/ci.yml)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1%20%2B%20AI-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**English** · [Русский](README.ru.md)

---

## Screenshots

| AI Daily Briefing & Forecast | Interactive Precipitation Radar |
| :---: | :---: |
| ![AI Daily Briefing & Forecast](docs/screenshots/forecast-ai-briefing.png) | ![Interactive Precipitation Radar](docs/screenshots/precipitation-radar.png) |

| Amber Theme & Telegram Bot Commands | Shared & Personal Alert Rules |
| :---: | :---: |
| ![Amber Theme & Telegram Bot Commands](docs/screenshots/telegram-amber.png) | ![Shared & Personal Alert Rules](docs/screenshots/shared-alerts-warszawa.png) |

| Indoor Air & Tauron Energy Telemetry |
| :---: |
| ![Indoor Air & Tauron Energy Telemetry](docs/screenshots/indoor-energy-charts-g11.png) |

---

## Features

- **Forecast & Nowcast (Open-Meteo)**:
  - Current weather conditions, feels-like temperature, wind/gusts, humidity, pressure, UV index, cloud cover, sunrise/sunset.
  - **2-hour 15-minute precipitation nowcast**, **48-hour** hourly breakdown, and **14-day** forecast.
  - **Air quality & garden metrics**: AQI, PM2.5, PM10, grass/birch/alder pollen, soil temperature & moisture.
  - City search, browser geolocation with reverse geocoding, saved locations bar, and multi-city **Compare** modal.
- **AI Daily Briefing (Cloudflare Workers AI)**:
  - Three focused cards — **Clothing for the day**, **Week & garden outlook**, and **Dust & allergens** — generated via `@cf/meta/llama-3.1-8b-instruct-fast`, with optional OpenAI-compatible API support (`AI_API_BASE_URL` / `AI_API_KEY`) and deterministic template fallback.
- **Interactive Precipitation Radar**:
  - **Leaflet + OpenStreetMap + RainViewer** animated radar layers with playback controls and intensity legend (`Light`, `Moderate`, `Heavy`, `Storm / hail`).
- **Telegram Bot & Multi-Device Sync**:
  - Commands: `/now`, `/today`, `/week`, `/home`, `/energy`, `/alerts`, `/settings`, `/site`, `/stop`, `/help`.
  - Send any city name or GPS location directly to the bot, use inline mode (`@wh_radar_bot Warsaw`), or open inside Telegram Mini App (`initData` auto-auth).
  - Cross-device sync via `/site`: generates a one-time link to restore your Telegram-linked profile, saved cities, and alert rules in any browser.
- **Shared & Personal Weather Alerts**:
  - Alert types: `precip` (rain/snow), `temp_low`, `temp_high`, `wind`, `storm`, `pollen`, and scheduled `daily_summary` (e.g. `06:00` local time with clothing, garden & allergen briefing).
  - Supports **shared global alert rules** (with per-user mute toggles) alongside **personal alert rules**, quiet hours, lead time, and deduplication.
- **Themes & Localization**:
  - **4 themes**: `Auto`, `Light`, `Dark`, and `Amber`.
  - **4 languages**: `RU`, `EN`, `UK`, `PL`, plus `°C`/`°F`, `m/s`/`mph`, and `24h`/`12h` toggles.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 7, Tailwind CSS v4, TanStack Query, i18next, Leaflet, Lucide Icons
- **Backend**: Cloudflare Workers (Static Assets + Hono REST API)
- **Database & AI**: Cloudflare D1 (SQLite migrations), Cloudflare Workers AI, Workers Cache API
- **Data Providers**: Open-Meteo (Forecast, Air Quality, Geocoding), RainViewer (Radar frames)
- **Testing**: Vitest (49 unit tests across shared logic, weather, AI summary, alerts, rate limiting, and Telegram bot)

---

## Quick Start (Local Development)

```bash
npm install
cp .dev.vars.example .dev.vars        # fill in secrets as needed
npm run db:migrate:local               # apply D1 migrations locally
npm run dev                            # start Vite + Worker dev server at http://localhost:5173
```

### Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run Vite + Cloudflare Worker (`@cloudflare/vite-plugin`) with local D1 |
| `npm run build` | Type-check (`tsc -b`) and build production client & worker bundles into `dist/` |
| `npm test` | Run unit tests with Vitest |
| `npm run typecheck` | Run TypeScript checks across app, worker, and node configs |
| `npm run cf-typegen` | Regenerate `worker/worker-configuration.d.ts` after editing `wrangler.jsonc` |
| `npm run db:migrate:local` | Apply SQL migrations in `migrations/` to local D1 |
| `npm run db:migrate:remote` | Apply SQL migrations in `migrations/` to production D1 |
| `npm run deploy` | Build and deploy to Cloudflare Workers (`wrangler deploy`) |

---

## Self-Hosting on Cloudflare

### 1. Create D1 database & apply migrations

```bash
npx wrangler login
npx wrangler d1 create wh-radar
```

Update `wrangler.jsonc` with your own values:
- `d1_databases[0].database_id`: ID returned by `wrangler d1 create`
- `vars.TELEGRAM_BOT_USERNAME`: your Telegram bot username (without `@`)
- `vars.APP_ORIGIN`: your deployed `https://<your-worker>.workers.dev` or custom domain URL

Then apply migrations remotely:

```bash
npm run db:migrate:remote
```

### 2. Configure Worker secrets

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put SESSION_SECRET
npx wrangler secret put CRON_SECRET
```

> Optional: if you prefer an external OpenAI-compatible model instead of Workers AI, also set `AI_API_BASE_URL` and `AI_API_KEY`.

### 3. Deploy

```bash
npm run deploy
```

### 4. Register Telegram webhook & bot menu commands

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<your-worker>.workers.dev/api/telegram/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'

# Sync localized bot commands (/now, /today, /week, /alerts, /settings, /site, /stop, /help)
curl -X POST "https://<your-worker>.workers.dev/api/telegram/sync-commands" \
  -H "X-Cron-Secret: <CRON_SECRET>"
```

### 5. Scheduled alerts (Cron)

You can either:
- Uncomment `"triggers": { "crons": ["*/15 * * * *"] }` in `wrangler.jsonc` if your Cloudflare account has a free Cron Trigger slot, **or**
- Trigger `POST /api/cron/alerts` every 15 minutes from an external scheduler/server:

```bash
curl -fsS -X POST "https://<your-worker>.workers.dev/api/cron/alerts" \
  -H "X-Cron-Secret: <CRON_SECRET>"
```

---

## API Overview

| Method & Path | Purpose |
|---|---|
| `GET /api/health` | Healthcheck & D1 connectivity check |
| `GET /api/forecast?lat=&lon=` | Cached Open-Meteo weather, 15-min nowcast, 48h/14d, AQI & garden data |
| `GET /api/geocode?q=&lang=` | City search via Open-Meteo Geocoding |
| `GET /api/reverse-geocode?lat=&lon=` | Reverse geocoding for coordinates |
| `GET /api/radar` | RainViewer radar timestamps and tile configuration |
| `GET /api/summary?lat=&lon=&name=&lang=&units=` | 3-section AI / template daily briefing |
| `GET / PATCH /api/me` | Current user session settings, saved locations, and Telegram link status |
| `GET / POST / DELETE /api/locations` | Manage saved locations in D1 |
| `POST /api/auth/restore` | Restore session from one-time `/site` token |
| `POST /api/auth/telegram-webapp` | Authenticate inside Telegram Mini App (`initData`) |
| `GET / POST / PATCH / DELETE /api/alerts` | Manage personal and shared alert rules (plus per-user mutes) |
| `POST /api/alerts/test` | Send a test notification to linked Telegram chat |
| `POST /api/cron/alerts` | Run alert evaluation & daily summary delivery (`X-Cron-Secret`) |
| `POST / DELETE /api/telegram/link` | Generate or revoke Telegram deep-link token |
| `POST /api/telegram/webhook` | Telegram Bot webhook receiver (`X-Telegram-Bot-Api-Secret-Token`) |
| `POST /api/telegram/sync-commands` | Sync localized slash commands to Telegram Bot API |
| `GET /api/indoor` | Read latest indoor air-quality sensor readings, 24h stats & trend |
| `POST /api/indoor` | Push indoor sensor telemetry (e.g., Philips Air Performer) with `X-Cron-Secret` |
| `POST /api/indoor/control` | Queue Philips CoAP control commands (`power`, `mode`, `function`, `targetTemp`) for Telegram-linked sessions |
| `GET /api/indoor/commands` | Poll pending CoAP commands (`X-Cron-Secret`) & acknowledge via `/ack` |
| `GET /api/energy` | Read Tauron electricity summaries (day, 7d, 14d + °C, 12m, forecast, YoY, billing cycle, hourly) |
| `POST /api/energy` | Upsert hourly Tauron eLicznik readings in batches with `X-Cron-Secret` |

---

## Optional: Philips Air Performer & Tauron eLicznik

- **Philips Air Performer (`AMF765` / `AMF870`)**: stream local CoAP (`UDP 5683`) room temperature, humidity, PM2.5, allergen index (IAI), gas/VOC, and filter health, plus remote CoAP control (`Auto`/`Sleep`/`Turbo`, fan/circulation/heating + target °C) from the `Home & Energy` tab and `/home` Telegram inline buttons, indoor↔outdoor ventilation advice, and offline >35 min heartbeat + recovery alerts:

```bash
uv run --with aioairctrl python3 scripts/philips-collector.py \
  --host 192.168.0.101 \
  --url https://<your-worker>.workers.dev/api/indoor \
  --secret "<CRON_SECRET>" \
  --poll-commands \
  --command-interval 15 \
  --interval 300
```

- **Tauron eLicznik (`elicznik`)**: sync hourly electricity readings to local SQLite and Cloudflare D1 (`14d` with outdoor mean °C / `12m` / `24h` charts, G11 end-of-month PLN forecast, YoY comparison, 2-month billing-cycle tracker, `/energy` bot command, morning summary, and stale-sync alerts):

```bash
python3 scripts/tauron-collector.py \
  --days 5 \
  --url https://<your-worker>.workers.dev/api/energy \
  --secret "<CRON_SECRET>"
```

---

## Project Structure

```text
src/
  components/    React UI cards (Forecast, AI Briefing, HomeEnergySummaryStrip, IndoorAirCard, TauronEnergyCard, RadarMap, AlertsPanel, ...)
  hooks/         Preferences (localStorage + D1 sync) and TanStack Query hooks
  i18n/          Frontend translations (ru, en, uk, pl)
worker/
  routes/        Hono API routes (/api/forecast, /api/alerts, /api/indoor, /api/indoor/control, /api/energy, /api/telegram, /api/me, ...)
  services/      Weather, Geocoding, Radar, AI Summary, Indoor, Tauron, Alerts, Telegram bot, Session, D1
shared/          Shared types, WMO codes, unit conversions, rule labels, bot commands & i18n
migrations/      Cloudflare D1 SQL migrations (0001..0007)
scripts/         Optional local collectors (philips-collector.py, tauron-collector.py)
docs/            Screenshots and documentation assets
```

---

## License

[MIT](LICENSE)
