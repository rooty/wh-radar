import { describe, expect, it } from "vitest";
import type { CacheAdapter } from "./cache";
import {
  fetchForecast,
  mapOpenMeteoForecast,
  parseCoordinates,
  roundCoord,
  type OpenMeteoAirQualityRaw,
  type OpenMeteoForecastRaw,
} from "./weather";

const FORECAST_FIXTURE: OpenMeteoForecastRaw = {
  latitude: 52.23,
  longitude: 21.01,
  utc_offset_seconds: 3600,
  timezone: "Europe/Warsaw",
  elevation: 113,
  current: {
    time: "2026-12-02T19:15",
    temperature_2m: 3.4,
    relative_humidity_2m: 84,
    apparent_temperature: -0.2,
    is_day: 0,
    precipitation: 0.2,
    weather_code: 61,
    cloud_cover: 90,
    pressure_msl: 1011.5,
    wind_speed_10m: 4.5,
    wind_gusts_10m: 8.1,
    wind_direction_10m: 240,
  },
  hourly: {
    time: ["2026-12-02T19:00", "2026-12-02T20:00"],
    temperature_2m: [3.4, 2.9],
    relative_humidity_2m: [84, 88],
    apparent_temperature: [-0.2, -0.8],
    precipitation_probability: [null, 65],
    precipitation: [0.2, 0.8],
    weather_code: [61, 63],
    wind_speed_10m: [4.5, 5.1],
    wind_gusts_10m: [8.1, 9.4],
    uv_index: [null, 0],
    is_day: [0, 0],
    soil_temperature_0cm: [0.5, 0.2],
    soil_temperature_6cm: [2.1, 2.0],
    soil_moisture_0_to_1cm: [0.34, 0.35],
    et0_fao_evapotranspiration: [0.1, 0.2],
  },
  minutely_15: {
    time: ["2026-12-02T19:15", "2026-12-02T19:30"],
    precipitation: [0.2, 0.4],
    weather_code: [61, 61],
  },
  daily: {
    time: ["2026-12-02"],
    weather_code: [63],
    temperature_2m_max: [5.2],
    temperature_2m_min: [1.1],
    apparent_temperature_max: [2.0],
    apparent_temperature_min: [-2.5],
    sunrise: ["2026-12-02T07:24"],
    sunset: ["2026-12-02T15:26"],
    uv_index_max: [0.8],
    precipitation_sum: [3.4],
    precipitation_probability_max: [75],
    wind_speed_10m_max: [6.0],
    wind_gusts_10m_max: [11.2],
  },
};

const AQ_FIXTURE: OpenMeteoAirQualityRaw = {
  current: {
    european_aqi: 28,
    us_aqi: 42,
    pm2_5: 10.4,
    pm10: 16.2,
    birch_pollen: 18,
    grass_pollen: 42,
  },
};

function createMemoryCache(): CacheAdapter {
  const store = new Map<string, Response>();
  return {
    async match(req) {
      const key = typeof req === "string" ? req : req.url;
      return store.get(key)?.clone();
    },
    async put(req, res) {
      const key = typeof req === "string" ? req : req.url;
      store.set(key, res.clone());
    },
  };
}

describe("weather service", () => {
  it("validates and rounds coordinates", () => {
    expect(parseCoordinates("52.2297", "21.0122")).toEqual({ lat: 52.2297, lon: 21.0122 });
    expect(parseCoordinates("91", "0")).toBeNull();
    expect(parseCoordinates("0", "-181")).toBeNull();
    expect(parseCoordinates("abc", "10")).toBeNull();
    expect(parseCoordinates("", "10")).toBeNull();
    expect(roundCoord(52.2297, 2)).toBe(52.23);
  });

  it("maps Open-Meteo forecast and air quality payloads", () => {
    const mapped = mapOpenMeteoForecast(FORECAST_FIXTURE, AQ_FIXTURE, "2026-12-02T18:15:00.000Z");

    expect(mapped.location).toEqual({
      lat: 52.23,
      lon: 21.01,
      timezone: "Europe/Warsaw",
      utcOffsetSeconds: 3600,
      elevation: 113,
    });
    expect(mapped.current.isDay).toBe(false);
    expect(mapped.current.uvIndex).toBe(0);
    expect(mapped.hourly[0]?.precipitationProbability).toBe(0);
    expect(mapped.hourly[1]?.precipitationProbability).toBe(65);
    expect(mapped.daily[0]?.tempMax).toBe(5.2);
    expect(mapped.airQuality).toEqual({
      europeanAqi: 28,
      usAqi: 42,
      pm25: 10.4,
      pm10: 16.2,
      pollen: {
        alder: null,
        birch: 18,
        grass: 42,
        mugwort: null,
        ragweed: null,
        maxPollen: 42,
      },
    });
    expect(mapped.minutely15).toHaveLength(2);
    expect(mapped.garden?.soilMoisturePct).toBe(34);
    expect(mapped.garden?.frostRisk).toBe(true);
  });

  it("caches responses by rounded coordinates and degrades gracefully when AQ fails", async () => {
    const cache = createMemoryCache();
    let forecastCalls = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("air-quality-api.open-meteo.com")) {
        return new Response("down", { status: 503 });
      }
      forecastCalls += 1;
      return new Response(JSON.stringify(FORECAST_FIXTURE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const first = await fetchForecast(52.2297, 21.0122, { fetchImpl: mockFetch, cache });
    expect(first.cached).toBe(false);
    expect(first.data.airQuality).toBeNull();
    expect(forecastCalls).toBe(1);

    // Близкие координаты округляются до 52.23, 21.01 и попадают в кэш
    const second = await fetchForecast(52.231, 21.009, { fetchImpl: mockFetch, cache });
    expect(second.cached).toBe(true);
    expect(forecastCalls).toBe(1);
  });
});
