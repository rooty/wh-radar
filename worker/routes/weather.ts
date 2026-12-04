import { Hono } from "hono";
import { normalizeLang } from "../../shared/i18n";
import type { Env } from "../env";
import { reverseGeocode, searchCities } from "../services/geocode";
import { generateDailySummary, type HomeBriefingContext } from "../services/aiSummary";
import { listIndoorDevices } from "../services/indoor";
import { fetchRadarMetadata } from "../services/radar";
import { getTauronSummary } from "../services/tauron";
import { fetchForecast, parseCoordinates, WeatherUpstreamError } from "../services/weather";

export interface WeatherRouteDeps {
  fetchImpl?: typeof fetch;
}

export function createWeatherRoutes(deps: WeatherRouteDeps = {}) {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/forecast", async (c) => {
    const coords = parseCoordinates(c.req.query("lat"), c.req.query("lon"));
    if (!coords) {
      return c.json({ error: "invalid_coordinates" }, 400);
    }

    try {
      const { data, cached } = await fetchForecast(coords.lat, coords.lon, {
        fetchImpl: deps.fetchImpl,
      });
      c.header("X-Cache", cached ? "HIT" : "MISS");
      c.header("Cache-Control", "public, max-age=300");
      return c.json(data);
    } catch (err) {
      if (err instanceof WeatherUpstreamError) {
        return c.json({ error: "weather_upstream_error", message: err.message }, 502);
      }
      throw err;
    }
  });

  router.get("/geocode", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    if (q.length < 2) {
      return c.json({ results: [] });
    }
    if (q.length > 100) {
      return c.json({ error: "query_too_long" }, 400);
    }

    const lang = normalizeLang(c.req.query("lang"));
    try {
      const results = await searchCities(q, lang, { fetchImpl: deps.fetchImpl });
      c.header("Cache-Control", "public, max-age=1800");
      return c.json({ results });
    } catch (err) {
      if (err instanceof WeatherUpstreamError) {
        return c.json({ error: "geocode_upstream_error", message: err.message }, 502);
      }
      throw err;
    }
  });

  router.get("/reverse-geocode", async (c) => {
    const coords = parseCoordinates(c.req.query("lat"), c.req.query("lon"));
    if (!coords) {
      return c.json({ error: "invalid_coordinates" }, 400);
    }

    const lang = normalizeLang(c.req.query("lang"));
    const result = await reverseGeocode(coords.lat, coords.lon, lang, {
      fetchImpl: deps.fetchImpl,
    });
    c.header("Cache-Control", "public, max-age=1800");
    return c.json({ result });
  });

  router.get("/radar", async (c) => {
    try {
      const metadata = await fetchRadarMetadata({ fetchImpl: deps.fetchImpl });
      c.header("Cache-Control", "public, max-age=120");
      return c.json(metadata);
    } catch (err) {
      if (err instanceof WeatherUpstreamError) {
        return c.json({ error: "radar_upstream_error", message: err.message }, 502);
      }
      throw err;
    }
  });

  router.get("/summary", async (c) => {
    const coords = parseCoordinates(c.req.query("lat"), c.req.query("lon"));
    if (!coords) {
      return c.json({ error: "invalid_coordinates" }, 400);
    }
    const lang = normalizeLang(c.req.query("lang"));
    const units = c.req.query("units") === "imperial" ? "imperial" : "metric";
    const name = (c.req.query("name") ?? `${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}`).slice(0, 80);

    try {
      const { data: forecast } = await fetchForecast(coords.lat, coords.lon, {
        fetchImpl: deps.fetchImpl,
      });
      let homeContext: HomeBriefingContext | null = null;
      if (c.env?.DB && typeof c.env.DB.prepare === "function") {
        const [devices, tauronSummary] = await Promise.all([
          listIndoorDevices(c.env.DB).catch(() => []),
          getTauronSummary(c.env.DB).catch(() => null),
        ]);
        const indoor = devices[0] ?? null;
        const hasTauron = Boolean(tauronSummary && tauronSummary.totalRows > 0 && tauronSummary.latestDate);
        if (indoor || hasTauron) {
          homeContext = {
            roomName: indoor?.roomName ?? "Home",
            tempC: indoor?.temperature ?? null,
            humidity: indoor?.humidity ?? null,
            pm25: indoor?.pm25 ?? null,
            tempMin24h: indoor?.stats24h?.tempMin ?? null,
            tempMax24h: indoor?.stats24h?.tempMax ?? null,
            humidityMin24h: indoor?.stats24h?.humidityMin ?? null,
            humidityMax24h: indoor?.stats24h?.humidityMax ?? null,
            stale: indoor?.stale ?? true,
            tauronLatestDate: tauronSummary?.latestDate ?? null,
            tauronLatestKwh: tauronSummary?.latestDayConsumed ?? null,
            tauronAvg7dKwh: tauronSummary?.recentAvgDailyKwh ?? null,
            tauronMonthKwh: tauronSummary?.currentMonthConsumed ?? null,
            tauronMonthForecastKwh: tauronSummary?.monthForecastKwh ?? null,
          };
        }
      }
      const result = await generateDailySummary(forecast, name, lang, units, c.env, {
        fetchImpl: deps.fetchImpl,
        homeContext,
      });
      c.header("Cache-Control", "public, max-age=180");
      return c.json(result);
    } catch (err) {
      if (err instanceof WeatherUpstreamError) {
        return c.json({ error: "weather_upstream_error", message: err.message }, 502);
      }
      throw err;
    }
  });

  return router;
}
