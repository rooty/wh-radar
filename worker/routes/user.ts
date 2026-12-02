import { Hono } from "hono";
import { normalizeLang, SUPPORTED_LANGS } from "../../shared/i18n";
import type { Env } from "../env";
import {
  consumeWebRestoreToken,
  deleteLocation,
  ensureTelegramUser,
  ensureUser,
  getTelegramLinkByUser,
  listLocations,
  updateUserSettings,
  upsertLocation,
} from "../services/db";
import {
  getOrCreateSessionUserId,
  setSessionUserId,
  verifyTelegramWebAppInitData,
} from "../services/session";
import { parseCoordinates } from "../services/weather";

export function createUserRoutes() {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/me", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const user = await ensureUser(c.env.DB, userId);
    const [locations, tgLink] = await Promise.all([
      listLocations(c.env.DB, userId),
      getTelegramLinkByUser(c.env.DB, userId),
    ]);

    return c.json({
      user: {
        id: user.id,
        timezone: user.timezone,
        units: user.units,
        lang: user.lang,
      },
      locations,
      telegram: {
        linked: Boolean(tgLink),
        username: tgLink?.username ?? null,
        blocked: Boolean(tgLink?.blocked),
        botUsername: c.env.TELEGRAM_BOT_USERNAME,
      },
    });
  });

  router.patch("/me", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const body = (await c.req.json().catch(() => null)) as {
      lang?: string;
      units?: string;
      timezone?: string;
    } | null;

    if (!body) return c.json({ error: "invalid_json" }, 400);

    const patch: Partial<{ lang: ReturnType<typeof normalizeLang>; units: "metric" | "imperial"; timezone: string }> = {};
    if (body.lang && (SUPPORTED_LANGS as readonly string[]).includes(body.lang)) {
      patch.lang = normalizeLang(body.lang);
    }
    if (body.units === "metric" || body.units === "imperial") {
      patch.units = body.units;
    }
    if (typeof body.timezone === "string" && body.timezone.length > 0 && body.timezone.length <= 64) {
      patch.timezone = body.timezone;
    }

    const updated = await updateUserSettings(c.env.DB, userId, patch);
    return c.json({
      user: {
        id: updated.id,
        timezone: updated.timezone,
        units: updated.units,
        lang: updated.lang,
      },
    });
  });

  router.get("/locations", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    await ensureUser(c.env.DB, userId);
    const locations = await listLocations(c.env.DB, userId);
    return c.json({ locations });
  });

  router.post("/locations", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const body = (await c.req.json().catch(() => null)) as {
      name?: string;
      lat?: number;
      lon?: number;
      isDefault?: boolean;
    } | null;

    if (!body || typeof body.name !== "string" || body.name.trim().length === 0) {
      return c.json({ error: "invalid_location" }, 400);
    }
    const coords = parseCoordinates(body.lat, body.lon);
    if (!coords) {
      return c.json({ error: "invalid_coordinates" }, 400);
    }

    const location = await upsertLocation(c.env.DB, userId, {
      name: body.name.trim().slice(0, 80),
      lat: coords.lat,
      lon: coords.lon,
      isDefault: Boolean(body.isDefault),
    });

    return c.json({ location }, 201);
  });

  router.delete("/locations/:id", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const locationId = Number(c.req.param("id"));
    if (!Number.isInteger(locationId) || locationId <= 0) {
      return c.json({ error: "invalid_id" }, 400);
    }
    await deleteLocation(c.env.DB, userId, locationId);
    return c.json({ ok: true });
  });

  router.post("/auth/restore", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { token?: string } | null;
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) return c.json({ error: "invalid_token" }, 400);

    const found = await consumeWebRestoreToken(c.env.DB, token);
    if (!found) return c.json({ error: "token_expired" }, 404);

    await setSessionUserId(c, found.userId);
    return c.json({ ok: true, userId: found.userId });
  });

  router.post("/auth/telegram-webapp", async (c) => {
    const botToken = c.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return c.json({ error: "bot_token_missing" }, 503);
    }

    const body = (await c.req.json().catch(() => null)) as { initData?: string } | null;
    const initData = typeof body?.initData === "string" ? body.initData : "";
    if (!initData) {
      return c.json({ error: "invalid_init_data" }, 400);
    }

    const tgUser = await verifyTelegramWebAppInitData(initData, botToken);
    if (!tgUser) {
      return c.json({ error: "unauthorized" }, 401);
    }

    const lang = normalizeLang(tgUser.language_code);
    const user = await ensureTelegramUser(
      c.env.DB,
      tgUser.id,
      tgUser.username ?? null,
      lang,
    );
    await setSessionUserId(c, user.id);

    return c.json({
      ok: true,
      user: { id: user.id, timezone: user.timezone, units: user.units, lang: user.lang },
    });
  });

  return router;
}
