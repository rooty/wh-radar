import { Hono } from "hono";
import type { Env } from "../env";
import { createLinkToken, unlinkTelegram } from "../services/db";
import { getOrCreateSessionUserId, verifyWebhookSecret } from "../services/session";
import {
  handleTelegramUpdate,
  type TelegramDeps,
  type TelegramUpdate,
} from "../services/telegram";

export function createTelegramRoutes(deps: TelegramDeps = {}) {
  const router = new Hono<{ Bindings: Env }>();

  router.post("/telegram/link", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    const { token, expiresAt } = await createLinkToken(c.env.DB, userId);
    const bot = c.env.TELEGRAM_BOT_USERNAME || "wh_radar_bot";
    return c.json({
      token,
      expiresAt,
      url: `https://t.me/${bot}?start=${token}`,
    });
  });

  router.delete("/telegram/link", async (c) => {
    const userId = await getOrCreateSessionUserId(c);
    await unlinkTelegram(c.env.DB, userId);
    return c.json({ ok: true });
  });

  router.post("/telegram/webhook", async (c) => {
    const provided = c.req.header("X-Telegram-Bot-Api-Secret-Token");
    if (!verifyWebhookSecret(provided, c.env.TELEGRAM_WEBHOOK_SECRET)) {
      return c.json({ error: "unauthorized" }, 401);
    }

    const update = (await c.req.json().catch(() => null)) as TelegramUpdate | null;
    if (!update || typeof update.update_id !== "number") {
      return c.json({ error: "invalid_update" }, 400);
    }

    const work = handleTelegramUpdate(update, c.env, deps).catch((err) => {
      console.error("telegram webhook error", err);
    });

    try {
      c.executionCtx.waitUntil(work);
    } catch {
      // В unit-тестах без ExecutionContext ждём завершения напрямую
      await work;
    }

    return c.json({ ok: true });
  });

  return router;
}
