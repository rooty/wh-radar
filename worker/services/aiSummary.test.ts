import { describe, expect, it } from "vitest";
import type { ForecastData } from "../../shared/weather";
import type { Env } from "../env";
import { generateDailySummary } from "./aiSummary";

const SAMPLE_FORECAST: ForecastData = {
  location: { lat: 52.23, lon: 21.01, timezone: "Europe/Warsaw", utcOffsetSeconds: 3600 },
  fetchedAt: "2026-12-02T10:00:00Z",
  current: {
    time: "2026-12-02T11:00",
    temperature: 4,
    apparentTemperature: 1,
    humidity: 70,
    pressure: 1015,
    windSpeed: 3,
    windGusts: 5,
    windDirection: 180,
    precipitation: 0,
    cloudCover: 60,
    uvIndex: 1,
    isDay: true,
    weatherCode: 2,
  },
  hourly: [
    {
      time: "2026-12-02T11:00",
      temperature: 4,
      apparentTemperature: 1,
      precipitationProbability: 10,
      precipitation: 0,
      weatherCode: 2,
      windSpeed: 3,
      windGusts: 5,
      humidity: 70,
      uvIndex: 1,
      isDay: true,
    },
    {
      time: "2026-12-02T14:00",
      temperature: 5,
      apparentTemperature: 2,
      precipitationProbability: 75,
      precipitation: 1.2,
      weatherCode: 61,
      windSpeed: 4,
      windGusts: 7,
      humidity: 85,
      uvIndex: 1,
      isDay: true,
    },
  ],
  daily: [
    {
      date: "2026-12-02",
      weatherCode: 61,
      tempMax: 6,
      tempMin: 0,
      apparentTempMax: 3,
      apparentTempMin: -3,
      sunrise: "2026-12-02T07:24",
      sunset: "2026-12-02T15:26",
      precipitationSum: 1.5,
      precipitationProbabilityMax: 75,
      windSpeedMax: 4,
      windGustsMax: 7,
      uvIndexMax: 1,
    },
  ],
  airQuality: {
    europeanAqi: 72,
    usAqi: 90,
    pm25: 38,
    pm10: 54,
    pollen: { alder: 0, birch: 10, grass: 5, mugwort: 0, ragweed: 0, maxPollen: 10 },
  },
  garden: {
    soilTemp0cm: 1,
    soilTemp6cm: 2,
    soilTempMin24h: 0,
    soilMoisturePct: 35,
    evapotranspiration24h: 0.5,
    precipNext48h: 2,
    frostRisk: true,
  },
};

function baseEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: {} as D1Database,
    TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    ...overrides,
  };
}

describe("aiSummary service", () => {
  it("falls back to structured template sections when no AI provider is configured", async () => {
    const res = await generateDailySummary(SAMPLE_FORECAST, "Варшава", "ru", "metric", baseEnv());
    expect(res.source).toBe("template");
    expect(res.sections.dayClothing).toContain("14:00");
    expect(res.sections.weekGarden).toContain("заморозки");
    expect(res.sections.airAllergens).toContain("AQI 72");
  });

  it("parses structured JSON from Workers AI binding", async () => {
    const res = await generateDailySummary(
      SAMPLE_FORECAST,
      "Warsaw",
      "en",
      "metric",
      baseEnv({
        AI: {
          async run() {
            return {
              response: JSON.stringify({
                dayClothing: "Wear a warm coat and carry an umbrella for 14:00 rain.",
                weekGarden: "Frost expected tonight; cover tender seedlings.",
                airAllergens: "Air quality is poor (AQI 72), pollen remains low.",
              }),
            };
          },
        },
      }),
    );
    expect(res.source).toBe("workers-ai");
    expect(res.sections.dayClothing).toContain("umbrella");
    expect(res.sections.weekGarden).toContain("Frost");
    expect(res.sections.airAllergens).toContain("AQI 72");
  });

  it("uses OpenAI-compatible HTTP endpoint and handles fenced JSON", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"dayClothing":"Załóż ciepłą kurtkę i weź parasol.","weekGarden":"Uwaga na przymrozki.","airAllergens":"Zła jakość powietrza, niskie pyłki."}\n```',
              },
            },
          ],
        }),
        { status: 200 },
      );

    const res = await generateDailySummary(
      SAMPLE_FORECAST,
      "Warszawa",
      "pl",
      "metric",
      baseEnv({ AI_API_BASE_URL: "https://api.example.com/v1", AI_API_KEY: "k" }),
      { fetchImpl: mockFetch },
    );
    expect(res.source).toBe("openai-compat");
    expect(res.sections.dayClothing).toContain("parasol");
    expect(res.sections.weekGarden).toContain("przymrozki");
    expect(res.sections.airAllergens).toContain("pyłki");
  });

  it("includes home & energy section when homeContext is provided", async () => {
    const res = await generateDailySummary(
      SAMPLE_FORECAST,
      "Rudniki",
      "ru",
      "metric",
      baseEnv(),
      {
        homeContext: {
          roomName: "Спальня",
          tempC: 22.5,
          humidity: 48,
          pm25: 3,
          tempMin24h: 17.5,
          tempMax24h: 24.0,
          stale: false,
          tauronLatestDate: "2026-12-03",
          tauronLatestKwh: 30.8,
          tauronAvg7dKwh: 26.4,
          tauronMonthKwh: 88.3,
        },
      },
    );
    expect(res.sections.homeEnergy).toContain("Спальня");
    expect(res.sections.homeEnergy).toContain("18°..24°C");
    expect(res.sections.homeEnergy).toContain("PM2.5");
    expect(res.sections.homeEnergy).toContain("30.8 кВт·ч");
    expect(res.sections.homeEnergy).toContain("26.4");

    const aiPartial = await generateDailySummary(
      SAMPLE_FORECAST,
      "Rudniki",
      "ru",
      "metric",
      baseEnv({
        AI: {
          async run() {
            return {
              response: JSON.stringify({
                dayClothing: "Теплая одежда.",
                weekGarden: "Заморозки.",
                airAllergens: "Улица PM2.5 высокий.",
                homeEnergy: "В спальне комфортно, окна лучше закрыть.",
              }),
            };
          },
        },
      }),
      {
        homeContext: {
          roomName: "Спальня",
          tempC: 22.5,
          humidity: 48,
          pm25: 3,
          stale: false,
          tauronLatestDate: "2026-12-03",
          tauronLatestKwh: 30.8,
          tauronAvg7dKwh: 26.4,
          tauronMonthKwh: 88.3,
        },
      },
    );
    expect(aiPartial.sections.homeEnergy).toContain("окна лучше закрыть");
    expect(aiPartial.sections.homeEnergy).toContain("Tauron за 03.12: 30.8 кВт·ч");

    // Галлюцинация "открыть окна" при высоком уличном PM2.5 заменяется на безопасный совет
    const aiBadWindow = await generateDailySummary(
      SAMPLE_FORECAST,
      "Rudniki",
      "ru",
      "metric",
      baseEnv({
        AI: {
          async run() {
            return {
              response: JSON.stringify({
                dayClothing: "Теплая одежда.",
                weekGarden: "Заморозки.",
                airAllergens: "Пыль.",
                homeEnergy: "Рекомендуется открыть окна для проветривания.",
              }),
            };
          },
        },
      }),
      {
        homeContext: {
          roomName: "Спальня",
          tempC: 24,
          humidity: 50,
          pm25: 2,
          stale: false,
          tauronLatestDate: "2026-12-03",
          tauronLatestKwh: 30.8,
          tauronMonthKwh: 88.3,
        },
      },
    );
    expect(aiBadWindow.sections.homeEnergy).toContain("закрытыми");
    expect(aiBadWindow.sections.homeEnergy).toContain("Tauron за 03.12: 30.8 кВт·ч");
  });
});
