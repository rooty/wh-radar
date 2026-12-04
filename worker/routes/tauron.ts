import { Hono } from "hono";
import { normalizeTauronIngest } from "../../shared/tauron";
import type { Env } from "../env";
import { verifyWebhookSecret } from "../services/session";
import { fetchDailyMeanTemps, getTauronSummary, upsertTauronReadings } from "../services/tauron";
import { parseCoordinates } from "../services/weather";

export function createTauronRoutes(deps: { fetchImpl?: typeof fetch } = {}) {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/energy", async (c) => {
    const site = (c.req.query("site") ?? "default").trim() || "default";
    const coords = parseCoordinates(c.req.query("lat"), c.req.query("lon")) ?? {
      lat: 50.87851,
      lon: 19.24616,
    };
    const temps = await fetchDailyMeanTemps(coords.lat, coords.lon, deps.fetchImpl);
    const summary = await getTauronSummary(c.env.DB, site, temps);
    c.header("Cache-Control", "no-store");
    return c.json(summary);
  });

  router.post("/energy", async (c) => {
    const expected = c.env.CRON_SECRET || c.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expected) {
      return c.json({ error: "secret_not_configured" }, 503);
    }
    const provided =
      c.req.header("X-Cron-Secret") ||
      c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!verifyWebhookSecret(provided, expected)) {
      return c.json({ error: "unauthorized" }, 401);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = normalizeTauronIngest(raw);
    if (!parsed) {
      return c.json({ error: "invalid_energy_payload" }, 400);
    }

    const upserted = await upsertTauronReadings(c.env.DB, parsed);
    return c.json({ ok: true, site: parsed.site, upserted });
  });

  return router;
}
