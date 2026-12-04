import { Hono } from "hono";
import type { Env } from "./env";
import { createAlertRoutes } from "./routes/alerts";
import { createIndoorRoutes } from "./routes/indoor";
import { createTauronRoutes } from "./routes/tauron";
import { createTelegramRoutes } from "./routes/telegram";
import { createUserRoutes } from "./routes/user";
import { createWeatherRoutes, type WeatherRouteDeps } from "./routes/weather";
import { runScheduledAlerts } from "./services/alerts";
import { createRateLimiter } from "./services/rateLimit";
import type { TelegramDeps } from "./services/telegram";

export interface AppDeps {
  weather?: WeatherRouteDeps;
  telegram?: TelegramDeps;
  rateLimit?: {
    readLimit?: number;
    writeLimit?: number;
    windowMs?: number;
    disabled?: boolean;
  };
}

export function createApp(deps: AppDeps = {}) {
  const app = new Hono<{ Bindings: Env }>().basePath("/api");

  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  });

  if (!deps.rateLimit?.disabled) {
    const windowMs = deps.rateLimit?.windowMs ?? 60_000;
    const readLimiter = createRateLimiter({
      limit: deps.rateLimit?.readLimit ?? 90,
      windowMs,
      keyPrefix: "read",
    });
    const writeLimiter = createRateLimiter({
      limit: deps.rateLimit?.writeLimit ?? 30,
      windowMs,
      keyPrefix: "write",
    });

    app.use("/forecast", readLimiter);
    app.use("/geocode", readLimiter);
    app.use("/reverse-geocode", readLimiter);
    app.use("/radar", readLimiter);
    app.use("/summary", readLimiter);
    const readGetOnly = async (
      c: Parameters<typeof readLimiter>[0],
      next: Parameters<typeof readLimiter>[1],
    ) => (c.req.method === "GET" ? readLimiter(c, next) : next());
    app.use("/indoor", readGetOnly);
    app.use("/energy", readGetOnly);

    app.use("/locations/*", writeLimiter);
    app.use("/alerts/*", writeLimiter);
    app.use("/indoor/control", writeLimiter);
    app.use("/telegram/link", writeLimiter);
    app.use("/auth/*", writeLimiter);
  }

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
  app.route("/", createIndoorRoutes({ ...deps.telegram, weatherFetchImpl: deps.weather?.fetchImpl }));
  app.route("/", createTauronRoutes(deps.weather));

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
