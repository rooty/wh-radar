# wh-radar — Roadmap

## Planned
- [ ] **1. Philips Air Performer (`AMF870/15`) Smart Automations**
  - Scheduled night mode (`23:00` → `Sleep`, `07:30` → `Auto`)
  - Auto-`Turbo` when indoor `PM2.5 >= 25` (back to `Auto` when `< 10`)
  - Anti-frost heating trigger (`< 19°C` → heat to `21–22°C`), toggles in `IndoorAirCard`
- [ ] **7. Hour × Weekday Heatmap & Always-On Standby Load**
  - Visual weekly consumption matrix (`Hour × Day of week`) plus overnight baseline (`02:00–05:00`) kWh and estimated monthly PLN cost
- [ ] **8. Philips Heating vs Tauron Peak Correlation**
  - Overlay `AMF870/15` `heating` runtime intervals onto hourly Tauron bars to isolate bedroom heating cost
- [ ] **9. Monthly / Cycle Budget Cap & Pace Alert**
  - Configurable kWh / PLN target in `TauronEnergyCard` with progress bar and Telegram alert when cycle projection exceeds budget
- [ ] **10. Pre-Nov-2025 Tauron Archive Backfill**
  - Historical eLicznik CSV/XLSX import script so all 12 months have full year-over-year comparison bars
- [ ] **11. Smart Ventilation Advisor (Indoor vs Outdoor Air)**
  - Compare indoor `PM2.5` & °C against outdoor levels to recommend opening windows vs keeping purifier sealed
- [ ] **12. Collector, Raspberry Pi & Filter Watchdogs**
  - Telegram alerts when `philips-collector.py` (>2h) or `tauron-collector.py` (>36h) goes stale, RPi CPU exceeds threshold / low disk, or Philips filter life drops `< 10%`
- [ ] **13. Best Time Window of the Day**
  - Hourly outdoor timeline highlighting optimal dry, low-wind, low-`PM2.5` / low-pollen slots for walks or airing out rooms
- [ ] **14. Telegram Peak & Cost Digest (`/peaks`)**
  - Bot command & inline `/energy` button showing top weekly peak hours/days, week-over-week delta, and current cycle bill forecast

## Completed
- [x] **2. Deep Tauron G11 Analytics & Peak Detection**
  - End-of-cycle (`20.11–19.01`) projected consumption & PLN bill estimate
  - Telegram anomaly alert for daily spikes (`> 1.4x` 14d avg) and hourly peaks (`>= 4.5 kWh/h`)
  - Outdoor °C vs kWh correlation summary & CSV export (`GET /api/energy/export`, `GET /api/indoor/export`)
- [x] **3. AI Briefing Integration & Raspberry Pi Host Health**
  - Feed indoor climate & Tauron trends into `DailySummaryCard` (`/api/summary`) & morning briefing
  - Report RPi CPU temperature, uptime, load & free disk via `/api/indoor` from `scripts/philips-collector.py`
- [x] **4. PWA Support**
  - Web App Manifest with PNG/maskable/Apple icons, offline shell & read-API Service Worker (`/sw.js`), install button, update banner & `?tab=home` / `?tab=radar` / `?tab=alerts` app shortcuts
- [x] **5. Dual-line Temperature Overlay ("Дом °C" & "Улица °C")**
  - Simultaneous 24h indoor & outdoor curves in `IndoorAirCard` / `BarChartWithAxes` with unified scale, `0°C` reference line, synchronized hover dots, and `2 линии / Столбцы` toggle
- [x] **6. Tauron Tariff Advisor (`G11` vs `G12` / `G12w`) & Monthly Best-Tariff Chart**
  - Replay real hourly D1 consumption across all months, detect boundary-condition crossings for tariff switching (UI + `/energy` + Telegram alert), and render a dedicated monthly PLN comparison chart with per-month winner badges
