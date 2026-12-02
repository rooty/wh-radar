import { Hono } from "hono";
import type { Env } from "./env";
import { createAlertRoutes } from "./routes/alerts";
import { createTelegramRoutes } from "./routes/telegram";
import { createUserRoutes } from "./routes/user";
import { createWeatherRoutes, type WeatherRouteDeps } from "./routes/weather";
import { runScheduledAlerts } from "./services/alerts";
import type { TelegramDeps } from "./services/telegram";

export interface AppDeps {
  weather?: WeatherRouteDeps;
  telegram?: TelegramDeps;
}

export function createApp(deps: AppDeps = {}) {
  const app = new Hono<{ Bindings: Env }>().basePath("/api");

  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  });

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

  app.route("/", createWeatherRoutes(deps.weather));
  app.route("/", createUserRoutes());
  app.route("/", createTelegramRoutes(deps.telegram));
  app.route("/", createAlertRoutes(deps.telegram));

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      runScheduledAlerts(env, controller.scheduledTime).then((stats) => {
        console.log("cron alerts", stats);
      }),
    );
  },
} satisfies ExportedHandler<Env>;
