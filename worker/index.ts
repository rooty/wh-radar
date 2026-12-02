import { Hono } from "hono";
import type { Env } from "./env";

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.get("/health", async (c) => {
  let db = "unknown";
  try {
    await c.env.DB.prepare("SELECT 1").first();
    db = "ok";
  } catch {
    db = "error";
  }
  return c.json({ status: "ok", db, time: new Date().toISOString() });
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});

export default {
  fetch: app.fetch,

  // Этап 4: проверка правил оповещений и отправка в Telegram
  async scheduled(controller, _env, _ctx) {
    console.log("cron tick", controller.cron, new Date(controller.scheduledTime).toISOString());
  },
} satisfies ExportedHandler<Env>;
