import { Hono } from "hono";
import { normalizeIndoorPayload } from "../../shared/indoor";
import type { Env } from "../env";
import { listIndoorDevices, saveIndoorReading } from "../services/indoor";
import { verifyWebhookSecret } from "../services/session";

export function createIndoorRoutes() {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/indoor", async (c) => {
    const devices = await listIndoorDevices(c.env.DB);
    c.header("Cache-Control", "no-store");
    return c.json({
      devices,
      latest: devices[0] ?? null,
    });
  });

  router.post("/indoor", async (c) => {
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
    const reading = normalizeIndoorPayload(raw);
    if (!reading) {
      return c.json({ error: "invalid_indoor_payload" }, 400);
    }

    await saveIndoorReading(c.env.DB, reading);
    return c.json({ ok: true, reading });
  });

  return router;
}
