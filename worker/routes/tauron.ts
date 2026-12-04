import { Hono } from "hono";
import { normalizeTauronIngest } from "../../shared/tauron";
import type { Env } from "../env";
import { verifyWebhookSecret } from "../services/session";
import { getTauronSummary, upsertTauronReadings } from "../services/tauron";

export function createTauronRoutes() {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/energy", async (c) => {
    const site = (c.req.query("site") ?? "default").trim() || "default";
    const summary = await getTauronSummary(c.env.DB, site);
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
