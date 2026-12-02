import type { RadarFrame, RadarMetadata } from "../../shared/radar";
import { getDefaultCache, readJsonCache, writeJsonCache, type CacheAdapter } from "./cache";
import { WeatherUpstreamError } from "./weather";

const RAINVIEWER_API_URL = "https://api.rainviewer.com/public/weather-maps.json";
const RADAR_CACHE_TTL_SECONDS = 120;

export interface RainViewerRaw {
  generated?: number;
  host?: string;
  radar?: {
    past?: Array<{ time: number; path: string }>;
    nowcast?: Array<{ time: number; path: string }>;
  };
}

export function mapRainViewerResponse(raw: RainViewerRaw): RadarMetadata {
  const host = raw.host || "https://tilecache.rainviewer.com";
  const generated = raw.generated ?? Math.floor(Date.now() / 1000);
  const past: RadarFrame[] = (raw.radar?.past ?? []).map((f) => ({
    time: f.time,
    path: f.path,
    kind: "past",
  }));
  const nowcast: RadarFrame[] = (raw.radar?.nowcast ?? []).map((f) => ({
    time: f.time,
    path: f.path,
    kind: "nowcast",
  }));

  return {
    host,
    generated,
    frames: [...past, ...nowcast],
  };
}

export async function fetchRadarMetadata(
  opts: { fetchImpl?: typeof fetch; cache?: CacheAdapter } = {},
): Promise<RadarMetadata> {
  const { fetchImpl = fetch, cache = getDefaultCache() } = opts;
  const cacheKey = "https://cache.wh-radar.internal/v1/radar";

  const cached = await readJsonCache<RadarMetadata>(cache, cacheKey);
  if (cached) return cached;

  const res = await fetchImpl(RAINVIEWER_API_URL);
  if (!res.ok) {
    throw new WeatherUpstreamError(`RainViewer responded with ${res.status}`, 502);
  }
  const raw = (await res.json()) as RainViewerRaw;
  const mapped = mapRainViewerResponse(raw);
  await writeJsonCache(cache, cacheKey, mapped, RADAR_CACHE_TTL_SECONDS);
  return mapped;
}
