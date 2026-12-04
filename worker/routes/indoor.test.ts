import { describe, expect, it } from "vitest";
import { createApp } from "../index";
import { createTestD1 } from "../test/mockD1";
import type { Env } from "../env";

function makeEnv(db: D1Database, overrides: Partial<Env> = {}): Env {
  return {
    DB: db,
    TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    CRON_SECRET: "test-cron-secret",
    SESSION_SECRET: "test-session-secret",
    ...overrides,
  } as Env;
}

describe("indoor routes", () => {
  it("requires valid X-Cron-Secret on POST /api/indoor and saves raw Philips JSON", async () => {
    const db = createTestD1();
    const app = createApp({ rateLimit: { disabled: true } });
    const env = makeEnv(db);

    const payload = {
      D01S03: "Спальня",
      D01S05: "AMF870/15",
      DeviceId: "amf870-bedroom",
      D03102: 1,
      D03120: 1,
      D03221: 3,
      D03122: 1,
      D03224: 195,
      D03125: 58,
      D05207: 720,
      D0520D: 360,
      D05408: 14400,
      D0540E: 12960,
    };

    const unauth = await app.request(
      "/api/indoor",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      env,
    );
    expect(unauth.status).toBe(401);

    const okRes = await app.request(
      "/api/indoor",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Cron-Secret": "test-cron-secret",
        },
        body: JSON.stringify(payload),
      },
      env,
    );
    expect(okRes.status).toBe(200);
    const saved = (await okRes.json()) as { ok: boolean; reading: { temperature: number; hepaFilterPct: number } };
    expect(saved.ok).toBe(true);
    expect(saved.reading.temperature).toBe(19.5);
    expect(saved.reading.hepaFilterPct).toBe(90);

    const getRes = await app.request("/api/indoor", undefined, env);
    expect(getRes.status).toBe(200);
    const body = (await getRes.json()) as {
      devices: Array<{
        roomName: string;
        temperature: number;
        stats24h: { samples: number } | null;
        history24h?: Array<{ temperature: number | null; pm25: number | null }>;
      }>;
      latest: { roomName: string; pm25: number } | null;
    };
    expect(body.devices).toHaveLength(1);
    expect(body.latest?.roomName).toBe("Спальня");
    expect(body.latest?.pm25).toBe(3);
    expect(body.devices[0]?.stats24h?.samples).toBe(1);
    expect(body.devices[0]?.history24h?.length).toBe(1);
  });

  it("rejects invalid payloads with 400", async () => {
    const db = createTestD1();
    const app = createApp({ rateLimit: { disabled: true } });
    const env = makeEnv(db);

    const bad = await app.request(
      "/api/indoor",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Cron-Secret": "test-cron-secret",
        },
        body: JSON.stringify({ hello: "world" }),
      },
      env,
    );
    expect(bad.status).toBe(400);
  });
});
