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
  airQuality: null,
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
  it("falls back to template summary when no AI provider is configured", async () => {
    const res = await generateDailySummary(SAMPLE_FORECAST, "Варшава", "ru", "metric", baseEnv());
    expect(res.source).toBe("template");
    expect(res.summary).toContain("Варшава");
    expect(res.summary).toContain("14:00");
  });

  it("uses Workers AI binding when configured", async () => {
    const res = await generateDailySummary(
      SAMPLE_FORECAST,
      "Warsaw",
      "en",
      "metric",
      baseEnv({
        AI: {
          async run() {
            return { response: "Cool today with afternoon rain around 14:00. Bring an umbrella." };
          },
        },
      }),
    );
    expect(res.source).toBe("workers-ai");
    expect(res.summary).toContain("umbrella");
  });

  it("uses OpenAI-compatible HTTP endpoint when AI_API_BASE_URL is set", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Słabe opady po południu, weź parasol." } }],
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
    expect(res.summary).toContain("parasol");
  });
});
