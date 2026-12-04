# wh-radar — Roadmap

## Planned
- [ ] **1. Philips Air Performer (`AMF870/15`) Smart Automations**
  - Scheduled night mode (`23:00` → `Sleep`, `07:30` → `Auto`)
  - Auto-`Turbo` when indoor `PM2.5 >= 25` (back to `Auto` when `< 10`)
  - Anti-frost heating trigger (`< 19°C` → heat to `21–22°C`), toggles in `IndoorAirCard`
- [ ] **4. PWA Support**
  - Add `manifest.webmanifest`, app icons, offline shell & quick launch into `Home & Energy`

## Completed
- [x] **2. Deep Tauron G11 Analytics & Peak Detection**
  - End-of-cycle (`20.11–19.01`) projected consumption & PLN bill estimate
  - Telegram anomaly alert for daily spikes (`> 1.4x` 14d avg) and hourly peaks (`>= 4.5 kWh/h`)
  - Outdoor °C vs kWh correlation summary & CSV export (`GET /api/energy/export`, `GET /api/indoor/export`)
- [x] **3. AI Briefing Integration & Raspberry Pi Host Health**
  - Feed indoor climate & Tauron trends into `DailySummaryCard` (`/api/summary`) & morning briefing
  - Report RPi CPU temperature, uptime, load & free disk via `/api/indoor` from `scripts/philips-collector.py`
- [x] **5. Dual-line Temperature Overlay ("Дом °C" & "Улица °C")**
  - Simultaneous 24h indoor & outdoor curves in `IndoorAirCard` / `BarChartWithAxes` with unified scale, `0°C` reference line, synchronized hover dots, and `2 линии / Столбцы` toggle
