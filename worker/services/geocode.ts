import type { Lang } from "../../shared/i18n";
import type { GeoLocationResult } from "../../shared/weather";
import { getDefaultCache, readJsonCache, writeJsonCache, type CacheAdapter } from "./cache";
import { roundCoord, WeatherUpstreamError } from "./weather";

const OPEN_METEO_GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const BIGDATACLOUD_REVERSE_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client";
const GEOCODE_CACHE_TTL_SECONDS = 3600; // 1 час

export interface OpenMeteoGeocodeRaw {
  results?: Array<{
    id: number;
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    country_code?: string;
    admin1?: string;
    timezone?: string;
  }>;
}

export interface BigDataCloudReverseRaw {
  latitude: number;
  longitude: number;
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryName?: string;
  countryCode?: string;
}

export function mapOpenMeteoGeocode(raw: OpenMeteoGeocodeRaw): GeoLocationResult[] {
  if (!Array.isArray(raw.results)) return [];
  return raw.results.map((item) => ({
    id: `om:${item.id}`,
    name: item.name,
    country: item.country ?? "",
    countryCode: item.country_code ?? "",
    admin1: item.admin1,
    lat: item.latitude,
    lon: item.longitude,
    timezone: item.timezone,
  }));
}

export function mapBigDataCloudReverse(raw: BigDataCloudReverseRaw): GeoLocationResult | null {
  const name = raw.city || raw.locality || raw.principalSubdivision;
  if (!name) return null;
  return {
    id: `geo:${roundCoord(raw.latitude, 3)},${roundCoord(raw.longitude, 3)}`,
    name,
    country: raw.countryName ?? "",
    countryCode: raw.countryCode ?? "",
    admin1: raw.principalSubdivision && raw.principalSubdivision !== name ? raw.principalSubdivision : undefined,
    lat: raw.latitude,
    lon: raw.longitude,
  };
}

export interface GeocodeOptions {
  count?: number;
  fetchImpl?: typeof fetch;
  cache?: CacheAdapter;
}

export async function searchCities(
  query: string,
  lang: Lang,
  opts: GeocodeOptions = {},
): Promise<GeoLocationResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const { count = 8, fetchImpl = fetch, cache = getDefaultCache() } = opts;
  const normalizedKey = trimmed.toLowerCase();
  const cacheKey = `https://cache.wh-radar.internal/v1/geocode?q=${encodeURIComponent(normalizedKey)}&lang=${lang}&count=${count}`;

  const cached = await readJsonCache<GeoLocationResult[]>(cache, cacheKey);
  if (cached) return cached;

  const url = new URL(OPEN_METEO_GEOCODE_URL);
  url.searchParams.set("name", trimmed);
  url.searchParams.set("count", String(count));
  url.searchParams.set("language", lang);
  url.searchParams.set("format", "json");

  const res = await fetchImpl(url.toString());
  if (!res.ok) {
    throw new WeatherUpstreamError(`Geocoding responded with ${res.status}`, 502);
  }

  const raw = (await res.json()) as OpenMeteoGeocodeRaw;
  const results = mapOpenMeteoGeocode(raw);
  await writeJsonCache(cache, cacheKey, results, GEOCODE_CACHE_TTL_SECONDS);
  return results;
}

export async function reverseGeocode(
  lat: number,
  lon: number,
  lang: Lang,
  opts: Omit<GeocodeOptions, "count"> = {},
): Promise<GeoLocationResult | null> {
  const { fetchImpl = fetch, cache = getDefaultCache() } = opts;
  const rLat = roundCoord(lat, 2);
  const rLon = roundCoord(lon, 2);
  const cacheKey = `https://cache.wh-radar.internal/v1/reverse?lat=${rLat}&lon=${rLon}&lang=${lang}`;

  const cached = await readJsonCache<GeoLocationResult | null>(cache, cacheKey);
  if (cached) return cached;

  const url = new URL(BIGDATACLOUD_REVERSE_URL);
  url.searchParams.set("latitude", String(rLat));
  url.searchParams.set("longitude", String(rLon));
  url.searchParams.set("localityLanguage", lang);

  const res = await fetchImpl(url.toString());
  if (!res.ok) {
    return null;
  }

  const raw = (await res.json()) as BigDataCloudReverseRaw;
  const result = mapBigDataCloudReverse(raw);
  if (result) {
    await writeJsonCache(cache, cacheKey, result, GEOCODE_CACHE_TTL_SECONDS);
  }
  return result;
}
