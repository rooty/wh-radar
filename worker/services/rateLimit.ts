import type { MiddlewareHandler } from "hono";
import type { Env } from "../env";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  keyPrefix?: string;
}

export function createRateLimiter(opts: RateLimitOptions): MiddlewareHandler<{ Bindings: Env }> {
  const buckets = new Map<string, Bucket>();
  const prefix = opts.keyPrefix ?? "rl";

  return async (c, next) => {
    const now = Date.now();
    const ip =
      c.req.header("CF-Connecting-IP") ||
      c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ||
      "local";
    const key = `${prefix}:${ip}`;

    // Периодически чистим старые записи, чтобы карта не росла
    if (buckets.size > 1000) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) buckets.delete(k);
      }
    }

    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
      return next();
    }

    if (current.count >= opts.limit) {
      const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      c.header("Retry-After", String(retryAfter));
      return c.json({ error: "rate_limited", retryAfter }, 429);
    }

    current.count += 1;
    return next();
  };
}
