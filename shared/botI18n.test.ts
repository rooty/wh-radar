import { describe, expect, it } from "vitest";
import { BOT_COMMANDS } from "./botCommands";
import {
  BOT_COPY,
  escapeHtml,
  formatBotEnergyReport,
  formatBotHomeReport,
  formatBotNow,
  formatBotTauronLine,
  formatBotToday,
  formatBotWeek,
} from "./botI18n";
import type { ForecastData } from "./weather";

const SAMPLE_FORECAST: ForecastData = {
  location: { lat: 52.23, lon: 21.01, timezone: "Europe/Warsaw", utcOffsetSeconds: 3600 },
  fetchedAt: "2026-12-02T18:00:00Z",
  current: {
    time: "2026-12-02T19:00",
    temperature: -2.4,
    apparentTemperature: -6.1,
    humidity: 72,
    pressure: 1020,
    windSpeed: 3.5,
    windGusts: 6.2,
    windDirection: 270,
    precipitation: 0,
    cloudCover: 60,
    uvIndex: 0,
    isDay: false,
    weatherCode: 2,
  },
  hourly: Array.from({ length: 12 }, (_, i) => ({
    time: `2026-12-02T${String(i).padStart(2, "0")}:00`,
    temperature: -2 + i * 0.5,
    apparentTemperature: -5 + i * 0.5,
    precipitationProbability: i === 3 ? 60 : 0,
    precipitation: 0,
    weatherCode: 2,
    windSpeed: 3,
    windGusts: 5,
    humidity: 70,
    uvIndex: 0,
    isDay: true,
  })),
  daily: [
    {
      date: "2026-12-02",
      weatherCode: 61,
      tempMax: 3,
      tempMin: -3,
      apparentTempMax: 0,
      apparentTempMin: -7,
      sunrise: "2026-12-02T07:24",
      sunset: "2026-12-02T15:26",
      precipitationSum: 2.1,
      precipitationProbabilityMax: 70,
      windSpeedMax: 4,
      windGustsMax: 8,
      uvIndexMax: 1,
    },
  ],
  airQuality: null,
};

describe("botI18n formatters", () => {
  it("escapes HTML characters in city names", () => {
    expect(escapeHtml("<City & Town>")).toBe("&lt;City &amp; Town&gt;");
  });

  it("formats /now, /today, /week in different languages and units", () => {
    const nowRu = formatBotNow("Варшава", SAMPLE_FORECAST, "ru", "metric");
    expect(nowRu).toContain("<b>Варшава</b> — сейчас");
    expect(nowRu).toContain("-2°C");

    const todayEn = formatBotToday("Warsaw", SAMPLE_FORECAST, "en", "imperial");
    expect(todayEn).toContain("<b>Warsaw</b> — hourly");
    expect(todayEn).toContain("°F");
    expect(todayEn).toContain("💧60%");

    const weekPl = formatBotWeek("Warszawa", SAMPLE_FORECAST, "pl", "metric");
    expect(weekPl).toContain("<b>Warszawa</b> — na 7 dni");
    expect(weekPl).toContain("02.12");
  });

  it("includes all bot commands in /help and /start across all 4 languages", () => {
    for (const lang of ["ru", "en", "uk", "pl"] as const) {
      for (const cmd of BOT_COMMANDS) {
        expect(BOT_COPY[lang].welcome).toContain(`/${cmd.command}`);
        expect(BOT_COPY[lang].helpText).toContain(`/${cmd.command}`);
      }
    }
  });

  it("includes indoor sensor summary in /now when provided", () => {
    const out = formatBotNow("Rudniki", SAMPLE_FORECAST, "ru", "metric", {
      deviceId: "amf870",
      roomName: "Спальня",
      model: "AMF870/15",
      firmware: "0.9.1",
      temperature: 19,
      humidity: 64,
      pm25: 2,
      allergenIndex: 1,
      gasLevel: 1,
      powerOn: true,
      fanMode: "auto",
      functionMode: "circulation",
      targetTemp: 23,
      preFilterPct: 47,
      hepaFilterPct: 85,
      preFilterHours: 337,
      hepaFilterHours: 12240,
      rssi: -55,
      recordedAt: 1_760_000_000,
      stale: false,
      stats24h: null,
    });
    expect(out).toContain("Дома (Спальня):");
    expect(out).toContain("19°C");
    expect(out).toContain("64%");
    expect(out).toContain("PM2.5 2 µg/m³");
  });

  it("formats Tauron daily energy summary line with yesterday and month", () => {
    expect(
      formatBotTauronLine(
        {
          yesterday: { date: "2026-12-03", consumed: 30.79, produced: 0 },
          month: { ym: "2026-12", consumed: 88.34, produced: 0 },
        },
        "ru",
      ),
    ).toBe("⚡ <b>Tauron:</b> вчера (03.12) — 30.8 кВт·ч (~30.6 zł) · месяц (12.2026) — 88.3 кВт·ч");

    expect(
      formatBotTauronLine(
        {
          yesterday: null,
          month: { ym: "2026-12", consumed: 88.34, produced: 0 },
        },
        "uk",
      ),
    ).toBe("⚡ <b>Tauron:</b> місяць (12.2026) — 88.3 кВт·год");
  });

  it("formats /home and /energy bot reports", () => {
    const home = formatBotHomeReport(
      {
        deviceId: "amf870",
        roomName: "Спальня",
        model: "AMF870/15",
        firmware: "0.9.1",
        temperature: 22.4,
        humidity: 52,
        pm25: 4,
        allergenIndex: 1,
        gasLevel: 2,
        powerOn: true,
        fanMode: "auto",
        functionMode: "circulation",
        targetTemp: 23,
        preFilterPct: 47,
        hepaFilterPct: 85,
        preFilterHours: 337,
        hepaFilterHours: 12240,
        rssi: -55,
        recordedAt: 1_760_000_000,
        stale: false,
        stats24h: null,
      },
      "ru",
      "metric",
    );
    expect(home).toContain("Спальня");
    expect(home).toContain("22°C");
    expect(home).toContain("PM2.5: <b>4 µg/m³</b>");
    expect(home).toContain("HEPA 85%");

    const energy = formatBotEnergyReport(
      {
        site: "default",
        latestDate: "2026-12-03",
        latestDayConsumed: 30.8,
        latestDayProduced: 0,
        latestDayHours: [],
        last7DaysConsumed: 222.1,
        last7DaysProduced: 0,
        dailySeries: [],
        monthlySeries: [],
        currentMonthConsumed: 88.3,
        currentMonthProduced: 0,
        prevMonthConsumed: 553.9,
        prevMonthProduced: 0,
        recentAvgDailyKwh: 31.7,
        monthForecastKwh: 980,
        monthForecastPln: 970,
        yoy: null,
        billingCycle: null,
        tempCorrelation: null,
        totalRows: 100,
        firstTs: null,
        lastTs: null,
      },
      "en",
    );
    expect(energy).toContain("G11");
    expect(energy).toContain("30.8 kWh");
    expect(energy).toContain("222.1 kWh");
  });
});
