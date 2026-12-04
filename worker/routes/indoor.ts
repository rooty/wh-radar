import { Hono } from "hono";
import type { Lang } from "../../shared/i18n";
import {
  buildPhilipsCommandPayload,
  normalizeIndoorPayload,
  type IndoorControlInput,
} from "../../shared/indoor";
import type { Env } from "../env";
import { getTelegramLinkByUser } from "../services/db";
import {
  ackDeviceCommand,
  buildIndoorCsv,
  enqueueDeviceCommand,
  fetchHourlyOutdoorTemps,
  getLatestIndoorAnyAge,
  listIndoorDevices,
  listPendingDeviceCommands,
  saveIndoorReading,
} from "../services/indoor";
import { getSessionUserId, verifyWebhookSecret } from "../services/session";
import { sendTelegramMessage, type TelegramDeps } from "../services/telegram";
import { parseCoordinates } from "../services/weather";

export interface IndoorRouteDeps extends TelegramDeps {
  weatherFetchImpl?: typeof fetch;
}

function isAuthorizedCron(
  provided: string | undefined,
  env: Env,
): "ok" | "unconfigured" | "unauthorized" {
  const expected = env.CRON_SECRET || env.TELEGRAM_WEBHOOK_SECRET;
  if (!expected) return "unconfigured";
  if (!verifyWebhookSecret(provided, expected)) return "unauthorized";
  return "ok";
}

function formatRecoveryMessage(roomName: string, lang: Lang): string {
  const safeRoom = roomName.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  switch (lang) {
    case "en":
      return `✅ <b>${safeRoom}:</b> home connection & power restored.`;
    case "uk":
      return `✅ <b>${safeRoom}:</b> зв'язок із домом та живлення відновлено.`;
    case "pl":
      return `✅ <b>${safeRoom}:</b> połączenie z domem i zasilanie przywrócone.`;
    default:
      return `✅ <b>${safeRoom}:</b> связь с домом и питание восстановлены.`;
  }
}

export function createIndoorRoutes(deps: IndoorRouteDeps = {}) {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/indoor", async (c) => {
    const coords = parseCoordinates(c.req.query("lat"), c.req.query("lon")) ?? {
      lat: 50.87851,
      lon: 19.24616,
    };
    const weatherFetch = deps.weatherFetchImpl ?? deps.fetchImpl;
    const [outdoorHourly, pending] = await Promise.all([
      fetchHourlyOutdoorTemps(coords.lat, coords.lon, weatherFetch),
      listPendingDeviceCommands(c.env.DB).catch(() => []),
    ]);
    const devices = await listIndoorDevices(c.env.DB, undefined, outdoorHourly);
    c.header("Cache-Control", "no-store");
    return c.json({
      devices,
      latest: devices[0] ?? null,
      pendingCount: pending.length,
    });
  });

  router.get("/indoor/export", async (c) => {
    const hoursParam = Number(c.req.query("hours") ?? 168);
    const csv = await buildIndoorCsv(c.env.DB, Number.isFinite(hoursParam) ? hoursParam : 168);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="philips-indoor-history.csv"',
        "Cache-Control": "no-store",
      },
    });
  });

  router.post("/indoor", async (c) => {
    const provided =
      c.req.header("X-Cron-Secret") ||
      c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
    const auth = isAuthorizedCron(provided, c.env);
    if (auth === "unconfigured") return c.json({ error: "secret_not_configured" }, 503);
    if (auth === "unauthorized") return c.json({ error: "unauthorized" }, 401);

    const raw = await c.req.json().catch(() => null);
    const reading = normalizeIndoorPayload(raw);
    if (!reading) {
      return c.json({ error: "invalid_indoor_payload" }, 400);
    }

    const { recoveredAfterMin } = await saveIndoorReading(c.env.DB, reading);

    if (recoveredAfterMin !== null && c.env.TELEGRAM_BOT_TOKEN) {
      const token = c.env.TELEGRAM_BOT_TOKEN;
      const notify = (async () => {
        const recipients = await c.env.DB.prepare(
          `SELECT t.chat_id, u.lang
           FROM telegram_links t
           JOIN users u ON u.id = t.user_id
           WHERE t.blocked = 0`,
        ).all<{ chat_id: number; lang: Lang }>();
        await Promise.all(
          recipients.results.map((r) =>
            sendTelegramMessage(token, r.chat_id, formatRecoveryMessage(reading.roomName, r.lang), {
              fetchImpl: deps.fetchImpl,
            }),
          ),
        );
      })().catch((err) => console.error("recovery notify error", err));

      try {
        c.executionCtx.waitUntil(notify);
      } catch {
        await notify;
      }
    }

    return c.json({ ok: true, reading });
  });

  // Удалённое управление очистителем (доступно привязанному Telegram-пользователю или по X-Cron-Secret)
  router.post("/indoor/control", async (c) => {
    const cronHeader =
      c.req.header("X-Cron-Secret") ||
      c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
    const cronAuth = cronHeader ? isAuthorizedCron(cronHeader, c.env) : "unauthorized";

    let authorized = cronAuth === "ok";
    if (!authorized) {
      const userId = await getSessionUserId(c);
      if (userId) {
        const link = await getTelegramLinkByUser(c.env.DB, userId);
        if (link && link.blocked === 0) {
          authorized = true;
        }
      }
    }
    if (!authorized) {
      return c.json({ error: "telegram_required" }, 401);
    }

    const body = (await c.req.json().catch(() => null)) as
      | (IndoorControlInput & { deviceId?: string })
      | null;
    if (!body) return c.json({ error: "invalid_json" }, 400);

    const built = buildPhilipsCommandPayload(body);
    if (!built) return c.json({ error: "invalid_command" }, 400);

    let deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
    if (!deviceId) {
      const latest = await getLatestIndoorAnyAge(c.env.DB);
      deviceId = latest?.deviceId ?? "philips-air-1";
    }

    const command = await enqueueDeviceCommand(c.env.DB, deviceId, built.action, built.coap);
    return c.json({ ok: true, command });
  });

  router.get("/indoor/commands", async (c) => {
    const provided =
      c.req.header("X-Cron-Secret") ||
      c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
    const auth = isAuthorizedCron(provided, c.env);
    if (auth === "unconfigured") return c.json({ error: "secret_not_configured" }, 503);
    if (auth === "unauthorized") return c.json({ error: "unauthorized" }, 401);

    const deviceId = c.req.query("deviceId")?.trim() || undefined;
    const commands = await listPendingDeviceCommands(c.env.DB, deviceId);
    return c.json({ commands });
  });

  router.post("/indoor/commands/:id/ack", async (c) => {
    const provided =
      c.req.header("X-Cron-Secret") ||
      c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
    const auth = isAuthorizedCron(provided, c.env);
    if (auth === "unconfigured") return c.json({ error: "secret_not_configured" }, 503);
    if (auth === "unauthorized") return c.json({ error: "unauthorized" }, 401);

    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: "invalid_id" }, 400);
    }

    const body = (await c.req.json().catch(() => null)) as {
      status?: unknown;
      error?: unknown;
    } | null;
    const status = body?.status === "failed" ? "failed" : "done";
    const errText = typeof body?.error === "string" ? body.error.slice(0, 200) : null;

    const updated = await ackDeviceCommand(c.env.DB, id, status, errText);
    return c.json({ ok: updated });
  });

  return router;
}
