import { describe, expect, it } from "vitest";
import type { ForecastData } from "./weather";
import { buildWeatherAdvice } from "./advice";

const BASE: ForecastData = {
  location: { lat: 52.23, lon: 21.01, timezone: "Europe/Warsaw", utcOffsetSeconds: 3600 },
  fetchedAt: "2026-12-02T18:00:00Z",
  current: {
    time: "2026-12-02T19:00",
    temperature: 12,
    apparentTemperature: 10,
    humidity: 60,
    pressure: 1015,
    windSpeed: 3,
    windGusts: 5,
    windDirection: 180,
    precipitation: 0,
    cloudCover: 20,
    uvIndex: 1,
    isDay: true,
    weatherCode: 1,
  },
  hourly: [
    {
      time: "2026-12-02T19:00",
      temperature: 12,
      apparentTemperature: 10,
      precipitationProbability: 10,
      precipitation: 0,
      weatherCode: 1,
      windSpeed: 3,
      windGusts: 5,
      humidity: 60,
      uvIndex: 1,
      isDay: true,
    },
  ],
  daily: [],
  airQuality: { europeanAqi: 20, usAqi: 25, pm25: 5, pm10: 8 },
};

describe("buildWeatherAdvice", () => {
  it("returns empty list for mild pleasant weather", () => {
    expect(buildWeatherAdvice(BASE, "en")).toEqual([]);
  });

  it("produces umbrella, warm, wind, and caps at 3 items", () => {
    const harsh: ForecastData = {
      ...BASE,
      current: {
        ...BASE.current,
        apparentTemperature: -5,
        windGusts: 14,
      },
      hourly: [
        {
          ...BASE.hourly[0]!,
          precipitationProbability: 80,
          uvIndex: 5,
        },
      ],
      airQuality: { europeanAqi: 90, usAqi: 120, pm25: 50, pm10: 70 },
    };

    const advice = buildWeatherAdvice(harsh, "ru");
    expect(advice).toHaveLength(3);
    expect(advice.map((a) => a.kind)).toEqual(["umbrella", "warm", "wind"]);
  });
});
