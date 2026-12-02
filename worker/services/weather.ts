import type {
  AirQuality,
  ForecastData,
  GardenMetrics,
  Minutely15Point,
  PollenData,
} from "../../shared/weather";
import { getDefaultCache, readJsonCache, writeJsonCache, type CacheAdapter } from "./cache";

const OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const OPEN_METEO_AIR_QUALITY_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const FORECAST_CACHE_TTL_SECONDS = 600; // 10 минут

export interface OpenMeteoForecastRaw {
  latitude: number;
  longitude: number;
  utc_offset_seconds: number;
  timezone: string;
  elevation?: number;
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    is_day: number;
    precipitation: number;
    weather_code: number;
    cloud_cover: number;
    pressure_msl: number;
    wind_speed_10m: number;
    wind_gusts_10m: number;
    wind_direction_10m: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    relative_humidity_2m: number[];
    apparent_temperature: number[];
    precipitation_probability: (number | null)[];
    precipitation: number[];
    weather_code: number[];
    wind_speed_10m: number[];
    wind_gusts_10m: number[];
    uv_index: (number | null)[];
    is_day: number[];
    soil_temperature_0cm?: (number | null)[];
    soil_temperature_6cm?: (number | null)[];
    soil_moisture_0_to_1cm?: (number | null)[];
    et0_fao_evapotranspiration?: (number | null)[];
  };
  minutely_15?: {
    time: string[];
    precipitation: (number | null)[];
    weather_code: (number | null)[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    apparent_temperature_max: number[];
    apparent_temperature_min: number[];
    sunrise: string[];
    sunset: string[];
    uv_index_max: (number | null)[];
    precipitation_sum: number[];
    precipitation_probability_max: (number | null)[];
    wind_speed_10m_max: number[];
    wind_gusts_10m_max: number[];
  };
}

export interface OpenMeteoAirQualityRaw {
  current?: {
    european_aqi?: number | null;
    us_aqi?: number | null;
    pm2_5?: number | null;
    pm10?: number | null;
    alder_pollen?: number | null;
    birch_pollen?: number | null;
    grass_pollen?: number | null;
    mugwort_pollen?: number | null;
    ragweed_pollen?: number | null;
  };
}

export class WeatherUpstreamError extends Error {
  constructor(
    message: string,
    public readonly status: number = 502,
  ) {
    super(message);
    this.name = "WeatherUpstreamError";
  }
}

export function roundCoord(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function parseCoordinates(
  latInput: string | number | undefined,
  lonInput: string | number | undefined,
): { lat: number; lon: number } | null {
  if (latInput === undefined || lonInput === undefined || latInput === "" || lonInput === "") {
    return null;
  }
  const lat = typeof latInput === "number" ? latInput : Number(latInput);
  const lon = typeof lonInput === "number" ? lonInput : Number(lonInput);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

export function mapOpenMeteoForecast(
  raw: OpenMeteoForecastRaw,
  airQualityRaw?: OpenMeteoAirQualityRaw | null,
  fetchedAt = new Date().toISOString(),
): ForecastData {
  const hourly = raw.hourly.time.map((time, i) => ({
    time,
    temperature: raw.hourly.temperature_2m[i] ?? 0,
    apparentTemperature: raw.hourly.apparent_temperature[i] ?? raw.hourly.temperature_2m[i] ?? 0,
    precipitationProbability: raw.hourly.precipitation_probability[i] ?? 0,
    precipitation: raw.hourly.precipitation[i] ?? 0,
    weatherCode: raw.hourly.weather_code[i] ?? 0,
    windSpeed: raw.hourly.wind_speed_10m[i] ?? 0,
    windGusts: raw.hourly.wind_gusts_10m[i] ?? 0,
    humidity: raw.hourly.relative_humidity_2m[i] ?? 0,
    uvIndex: raw.hourly.uv_index[i] ?? 0,
    isDay: (raw.hourly.is_day[i] ?? 1) === 1,
  }));

  // Берём текущий UV-индекс из ближайшего почасового слота (Open-Meteo current не отдаёт uv_index)
  const currentHourPrefix = raw.current.time.slice(0, 13);
  const matchingHour = hourly.find((h) => h.time.startsWith(currentHourPrefix)) ?? hourly[0];

  const daily = raw.daily.time.map((date, i) => ({
    date,
    weatherCode: raw.daily.weather_code[i] ?? 0,
    tempMax: raw.daily.temperature_2m_max[i] ?? 0,
    tempMin: raw.daily.temperature_2m_min[i] ?? 0,
    apparentTempMax: raw.daily.apparent_temperature_max[i] ?? raw.daily.temperature_2m_max[i] ?? 0,
    apparentTempMin: raw.daily.apparent_temperature_min[i] ?? raw.daily.temperature_2m_min[i] ?? 0,
    sunrise: raw.daily.sunrise[i] ?? "",
    sunset: raw.daily.sunset[i] ?? "",
    precipitationSum: raw.daily.precipitation_sum[i] ?? 0,
    precipitationProbabilityMax: raw.daily.precipitation_probability_max[i] ?? 0,
    windSpeedMax: raw.daily.wind_speed_10m_max[i] ?? 0,
    windGustsMax: raw.daily.wind_gusts_10m_max[i] ?? 0,
    uvIndexMax: raw.daily.uv_index_max[i] ?? 0,
  }));

  let airQuality: AirQuality | null = null;
  if (airQualityRaw?.current) {
    const aq = airQualityRaw.current;
    const pollenValues = [
      aq.alder_pollen,
      aq.birch_pollen,
      aq.grass_pollen,
      aq.mugwort_pollen,
      aq.ragweed_pollen,
    ].filter((v): v is number => typeof v === "number" && Number.isFinite(v));

    const pollen: PollenData | null =
      pollenValues.length > 0
        ? {
            alder: aq.alder_pollen ?? null,
            birch: aq.birch_pollen ?? null,
            grass: aq.grass_pollen ?? null,
            mugwort: aq.mugwort_pollen ?? null,
            ragweed: aq.ragweed_pollen ?? null,
            maxPollen: Math.max(...pollenValues),
          }
        : null;

    airQuality = {
      europeanAqi: aq.european_aqi ?? null,
      usAqi: aq.us_aqi ?? null,
      pm25: aq.pm2_5 ?? null,
      pm10: aq.pm10 ?? null,
      pollen,
    };
  }

  const minutely15: Minutely15Point[] = (raw.minutely_15?.time ?? []).map((time, i) => ({
    time,
    precipitation: raw.minutely_15?.precipitation?.[i] ?? 0,
    weatherCode: raw.minutely_15?.weather_code?.[i] ?? 0,
  }));

  let garden: GardenMetrics | null = null;
  const soil0List = raw.hourly.soil_temperature_0cm;
  const soil6List = raw.hourly.soil_temperature_6cm;
  const moistList = raw.hourly.soil_moisture_0_to_1cm;
  const et0List = raw.hourly.et0_fao_evapotranspiration;

  if (soil0List || soil6List || moistList || et0List) {
    const next24Soil0 = (soil0List ?? [])
      .slice(0, 24)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const next24Et0 = (et0List ?? [])
      .slice(0, 24)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const next24AirMin =
      hourly.length > 0 ? Math.min(...hourly.slice(0, 24).map((h) => h.temperature)) : 99;
    const soilTemp0cm = soil0List?.[0] ?? null;
    const soilTemp6cm = soil6List?.[0] ?? null;
    const soilTempMin24h = next24Soil0.length > 0 ? Math.min(...next24Soil0) : null;
    const rawMoist = moistList?.[0] ?? null;
    const soilMoisturePct =
      rawMoist !== null && Number.isFinite(rawMoist) ? Math.round(rawMoist * 100) : null;
    const evapotranspiration24h =
      next24Et0.length > 0 ? Math.round(next24Et0.reduce((a, b) => a + b, 0) * 10) / 10 : null;
    const precipNext48h =
      Math.round(hourly.slice(0, 48).reduce((sum, h) => sum + h.precipitation, 0) * 10) / 10;

    garden = {
      soilTemp0cm,
      soilTemp6cm,
      soilTempMin24h,
      soilMoisturePct,
      evapotranspiration24h,
      precipNext48h,
      frostRisk: (soilTempMin24h !== null && soilTempMin24h <= 1) || next24AirMin <= 2,
    };
  }

  return {
    location: {
      lat: raw.latitude,
      lon: raw.longitude,
      timezone: raw.timezone,
      utcOffsetSeconds: raw.utc_offset_seconds,
      elevation: raw.elevation,
    },
    fetchedAt,
    current: {
      time: raw.current.time,
      temperature: raw.current.temperature_2m,
      apparentTemperature: raw.current.apparent_temperature,
      humidity: raw.current.relative_humidity_2m,
      pressure: raw.current.pressure_msl,
      windSpeed: raw.current.wind_speed_10m,
      windGusts: raw.current.wind_gusts_10m,
      windDirection: raw.current.wind_direction_10m,
      precipitation: raw.current.precipitation,
      cloudCover: raw.current.cloud_cover,
      uvIndex: matchingHour ? matchingHour.uvIndex : null,
      isDay: raw.current.is_day === 1,
      weatherCode: raw.current.weather_code,
    },
    minutely15,
    hourly,
    daily,
    airQuality,
    garden,
  };
}

export interface FetchForecastOptions {
  includeAirQuality?: boolean;
  cacheCoordDecimals?: number;
  fetchImpl?: typeof fetch;
  cache?: CacheAdapter;
}

export async function fetchForecast(
  lat: number,
  lon: number,
  opts: FetchForecastOptions = {},
): Promise<{ data: ForecastData; cached: boolean }> {
  const {
    includeAirQuality = true,
    cacheCoordDecimals = 2,
    fetchImpl = fetch,
    cache = getDefaultCache(),
  } = opts;

  const rLat = roundCoord(lat, cacheCoordDecimals);
  const rLon = roundCoord(lon, cacheCoordDecimals);
  const cacheKey = `https://cache.wh-radar.internal/v2/forecast?lat=${rLat}&lon=${rLon}&aq=${includeAirQuality ? 1 : 0}`;

  const cachedData = await readJsonCache<ForecastData>(cache, cacheKey);
  if (cachedData) {
    return { data: cachedData, cached: true };
  }

  const forecastUrl = new URL(OPEN_METEO_FORECAST_URL);
  forecastUrl.searchParams.set("latitude", String(rLat));
  forecastUrl.searchParams.set("longitude", String(rLon));
  forecastUrl.searchParams.set("timezone", "auto");
  forecastUrl.searchParams.set("forecast_days", "14");
  forecastUrl.searchParams.set("forecast_hours", "48");
  forecastUrl.searchParams.set("forecast_minutely_15", "8");
  forecastUrl.searchParams.set("wind_speed_unit", "ms");
  forecastUrl.searchParams.set("precipitation_unit", "mm");
  forecastUrl.searchParams.set("temperature_unit", "celsius");
  forecastUrl.searchParams.set(
    "current",
    [
      "temperature_2m",
      "relative_humidity_2m",
      "apparent_temperature",
      "is_day",
      "precipitation",
      "weather_code",
      "cloud_cover",
      "pressure_msl",
      "wind_speed_10m",
      "wind_gusts_10m",
      "wind_direction_10m",
    ].join(","),
  );
  forecastUrl.searchParams.set("minutely_15", "precipitation,weather_code");
  forecastUrl.searchParams.set(
    "hourly",
    [
      "temperature_2m",
      "relative_humidity_2m",
      "apparent_temperature",
      "precipitation_probability",
      "precipitation",
      "weather_code",
      "wind_speed_10m",
      "wind_gusts_10m",
      "uv_index",
      "is_day",
      "soil_temperature_0cm",
      "soil_temperature_6cm",
      "soil_moisture_0_to_1cm",
      "et0_fao_evapotranspiration",
    ].join(","),
  );
  forecastUrl.searchParams.set(
    "daily",
    [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "apparent_temperature_max",
      "apparent_temperature_min",
      "sunrise",
      "sunset",
      "uv_index_max",
      "precipitation_sum",
      "precipitation_probability_max",
      "wind_speed_10m_max",
      "wind_gusts_10m_max",
    ].join(","),
  );

  const airQualityPromise: Promise<OpenMeteoAirQualityRaw | null> = includeAirQuality
    ? (async () => {
        try {
          const aqUrl = new URL(OPEN_METEO_AIR_QUALITY_URL);
          aqUrl.searchParams.set("latitude", String(rLat));
          aqUrl.searchParams.set("longitude", String(rLon));
          aqUrl.searchParams.set(
            "current",
            "european_aqi,us_aqi,pm2_5,pm10,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,ragweed_pollen",
          );
          const res = await fetchImpl(aqUrl.toString());
          if (!res.ok) return null;
          return (await res.json()) as OpenMeteoAirQualityRaw;
        } catch {
          return null;
        }
      })()
    : Promise.resolve(null);

  const [forecastRes, aqRaw] = await Promise.all([
    fetchImpl(forecastUrl.toString()),
    airQualityPromise,
  ]);

  if (!forecastRes.ok) {
    throw new WeatherUpstreamError(
      `Open-Meteo responded with ${forecastRes.status}`,
      forecastRes.status >= 500 ? 502 : forecastRes.status,
    );
  }

  const raw = (await forecastRes.json()) as OpenMeteoForecastRaw;
  if (!raw?.current || !raw?.hourly?.time || !raw?.daily?.time) {
    throw new WeatherUpstreamError("Invalid Open-Meteo response payload", 502);
  }

  const mapped = mapOpenMeteoForecast(raw, aqRaw);
  await writeJsonCache(cache, cacheKey, mapped, FORECAST_CACHE_TTL_SECONDS);
  return { data: mapped, cached: false };
}
