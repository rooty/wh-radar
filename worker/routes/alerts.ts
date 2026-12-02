import { Hono } from "hono";
import {
  DEFAULT_ALERT_THRESHOLDS,
  isValidAlertType,
  isValidClockHHMM,
  type AlertRuleDTO,
} from "../../shared/alerts";
import type { Lang } from "../../shared/i18n";
import type { Env } from "../env";
import { ensureUser, getTelegramLinkByUser, upsertLocation } from "../services/db";
import { runScheduledAlerts } from "../services/alerts";
import { getOrCreateSessionUserId, verifyWebhookSecret } from "../services/session";
import { sendTelegramMessage, type TelegramDeps } from "../services/telegram";
import { parseCoordinates } from "../services/weather";

interface AlertRowJoined {
  id: number;
  location_id: number;
  location_name: string;
  lat: number;
  lon: number;
  type: AlertRuleDTO["type"];
  threshold: number | null;
  lead_hours: number;
  send_at: string | null;
  quiet_from: string | null;
  quiet_to: string | null;
  enabled: number;
}

function mapRuleRow(r: AlertRowJoined): AlertRuleDTO {
  return {
    id: r.id,
    locationId: r.location_id,
    locationName: r.location_name,
    lat: r.lat,
    lon: r.lon,
    type: r.type,
    threshold: r.threshold,
    leadHours: r.lead_hours,
    sendAt: r.send_at,
    quietFrom: r.quiet_from,
    quietTo: r.quiet_to,
    enabled: r.enabled === 1,
  };
}

const TEST_MESSAGES: Record<Lang, string> = {
  ru: "✅ Тестовое уведомление от <b>wh-radar</b>. Оповещения работают!",
  en: "✅ Test notification from <b>wh-radar</b>. Your alerts are working!",
  uk: "✅ Тестове сповіщення від <b>wh-radar</b>. Сповіщення працюють!",
  pl: "✅ Testowe powiadomienie z <b>wh-radar</b>. Alerty działają!",
};

export function createAlertRoutes(deps: TelegramDeps = {}) {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/alerts", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    await ensureUser(c.env.DB, userId);

    const rows = await c.env.DB.prepare(
      `SELECT a.id, a.location_id, l.name as location_name, l.lat, l.lon,
              a.type, a.threshold, a.lead_hours, a.send_at, a.quiet_from, a.quiet_to, a.enabled
       FROM alert_rules a
       JOIN locations l ON l.id = a.location_id
       WHERE a.user_id = ?
       ORDER BY a.id DESC`,
    )
      .bind(userId)
      .all<AlertRowJoined>();

    return c.json({ rules: rows.results.map(mapRuleRow) });
  });

  router.post("/alerts", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    await ensureUser(c.env.DB, userId);

    const body = (await c.req.json().catch(() => null)) as {
      locationId?: number;
      location?: { name?: string; lat?: number; lon?: number };
      type?: unknown;
      threshold?: number | null;
      leadHours?: number;
      sendAt?: string | null;
      quietFrom?: string | null;
      quietTo?: string | null;
    } | null;

    if (!body || !isValidAlertType(body.type)) {
      return c.json({ error: "invalid_alert_type" }, 400);
    }

    let locationId: number | null = null;
    if (typeof body.locationId === "number" && Number.isInteger(body.locationId)) {
      const ownLoc = await c.env.DB.prepare(
        "SELECT id FROM locations WHERE id = ? AND user_id = ?",
      )
        .bind(body.locationId, userId)
        .first<{ id: number }>();
      if (!ownLoc) return c.json({ error: "location_not_found" }, 404);
      locationId = ownLoc.id;
    } else if (body.location) {
      const coords = parseCoordinates(body.location.lat, body.location.lon);
      const name = typeof body.location.name === "string" ? body.location.name.trim() : "";
      if (!coords || !name) {
        return c.json({ error: "invalid_location" }, 400);
      }
      const loc = await upsertLocation(c.env.DB, userId, {
        name: name.slice(0, 80),
        lat: coords.lat,
        lon: coords.lon,
      });
      locationId = loc.id;
    } else {
      return c.json({ error: "location_required" }, 400);
    }

    const threshold =
      typeof body.threshold === "number" && Number.isFinite(body.threshold)
        ? body.threshold
        : DEFAULT_ALERT_THRESHOLDS[body.type];

    const leadHours =
      typeof body.leadHours === "number" && Number.isInteger(body.leadHours)
        ? Math.min(24, Math.max(1, body.leadHours))
        : 3;

    const sendAt =
      body.type === "daily_summary"
        ? isValidClockHHMM(body.sendAt)
          ? body.sendAt
          : "08:00"
        : null;

    const quietFrom = isValidClockHHMM(body.quietFrom) ? body.quietFrom : null;
    const quietTo = isValidClockHHMM(body.quietTo) ? body.quietTo : null;

    const inserted = await c.env.DB.prepare(
      `INSERT INTO alert_rules (user_id, location_id, type, threshold, lead_hours, send_at, quiet_from, quiet_to, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
       RETURNING id`,
    )
      .bind(userId, locationId, body.type, threshold, leadHours, sendAt, quietFrom, quietTo)
      .first<{ id: number }>();

    const created = await c.env.DB.prepare(
      `SELECT a.id, a.location_id, l.name as location_name, l.lat, l.lon,
              a.type, a.threshold, a.lead_hours, a.send_at, a.quiet_from, a.quiet_to, a.enabled
       FROM alert_rules a
       JOIN locations l ON l.id = a.location_id
       WHERE a.id = ?`,
    )
      .bind(inserted!.id)
      .first<AlertRowJoined>();

    return c.json({ rule: mapRuleRow(created!) }, 201);
  });

  router.patch("/alerts/:id", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: "invalid_id" }, 400);
    }

    const body = (await c.req.json().catch(() => null)) as {
      enabled?: boolean;
      threshold?: number | null;
      leadHours?: number;
      sendAt?: string | null;
      quietFrom?: string | null;
      quietTo?: string | null;
    } | null;

    if (!body) return c.json({ error: "invalid_json" }, 400);

    const existing = await c.env.DB.prepare(
      "SELECT * FROM alert_rules WHERE id = ? AND user_id = ?",
    )
      .bind(id, userId)
      .first<{ id: number }>();
    if (!existing) return c.json({ error: "not_found" }, 404);

    const fields: string[] = [];
    const values: unknown[] = [];

    if (typeof body.enabled === "boolean") {
      fields.push("enabled = ?");
      values.push(body.enabled ? 1 : 0);
    }
    if (body.threshold === null || (typeof body.threshold === "number" && Number.isFinite(body.threshold))) {
      fields.push("threshold = ?");
      values.push(body.threshold);
    }
    if (typeof body.leadHours === "number" && Number.isInteger(body.leadHours)) {
      fields.push("lead_hours = ?");
      values.push(Math.min(24, Math.max(1, body.leadHours)));
    }
    if (body.sendAt === null || isValidClockHHMM(body.sendAt)) {
      fields.push("send_at = ?");
      values.push(body.sendAt);
    }
    if (body.quietFrom === null || isValidClockHHMM(body.quietFrom)) {
      fields.push("quiet_from = ?");
      values.push(body.quietFrom);
    }
    if (body.quietTo === null || isValidClockHHMM(body.quietTo)) {
      fields.push("quiet_to = ?");
      values.push(body.quietTo);
    }

    if (fields.length > 0) {
      values.push(id, userId);
      await c.env.DB.prepare(`UPDATE alert_rules SET ${fields.join(", ")} WHERE id = ? AND user_id = ?`)
        .bind(...values)
        .run();
    }

    const updated = await c.env.DB.prepare(
      `SELECT a.id, a.location_id, l.name as location_name, l.lat, l.lon,
              a.type, a.threshold, a.lead_hours, a.send_at, a.quiet_from, a.quiet_to, a.enabled
       FROM alert_rules a
       JOIN locations l ON l.id = a.location_id
       WHERE a.id = ?`,
    )
      .bind(id)
      .first<AlertRowJoined>();

    return c.json({ rule: mapRuleRow(updated!) });
  });

  router.delete("/alerts/:id", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: "invalid_id" }, 400);
    }
    await c.env.DB.prepare("DELETE FROM alert_rules WHERE id = ? AND user_id = ?")
      .bind(id, userId)
      .run();
    return c.json({ ok: true });
  });

  router.post("/alerts/test", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const user = await ensureUser(c.env.DB, userId);
    const tg = await getTelegramLinkByUser(c.env.DB, userId);

    if (!tg) {
      return c.json({ error: "telegram_not_linked" }, 400);
    }
    if (!c.env.TELEGRAM_BOT_TOKEN) {
      return c.json({ error: "bot_token_missing" }, 503);
    }

    const res = await sendTelegramMessage(
      c.env.TELEGRAM_BOT_TOKEN,
      tg.chat_id,
      TEST_MESSAGES[user.lang],
      { fetchImpl: deps.fetchImpl },
    );

    if (!res.ok) {
      return c.json({ error: res.blocked ? "bot_blocked" : "telegram_send_failed" }, 502);
    }

    return c.json({ ok: true });
  });

  // Альтернативный HTTP-триггер для проверки оповещений (если лимит Cron Triggers на аккаунте исчерпан)
  router.post("/cron/alerts", async (c) => {
    const expected = c.env.CRON_SECRET || c.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expected) {
      return c.json({ error: "cron_secret_not_configured" }, 503);
    }
    const provided =
      c.req.header("X-Cron-Secret") ||
      c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!verifyWebhookSecret(provided, expected)) {
      return c.json({ error: "unauthorized" }, 401);
    }

    const stats = await runScheduledAlerts(c.env, Date.now(), { fetchImpl: deps.fetchImpl });
    return c.json({ ok: true, ...stats });
  });

  return router;
}
