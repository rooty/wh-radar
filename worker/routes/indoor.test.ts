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

    // Также проверяем подмешивание уличной температуры в history24h по координатам
    const bucketEpoch = Math.floor(Date.now() / 1000 / 3600) * 3600;
    const prevIso = new Date((bucketEpoch - 3600) * 1000).toISOString().slice(0, 16);
    const curIso = new Date(bucketEpoch * 1000).toISOString().slice(0, 16);
    const nextIso = new Date((bucketEpoch + 3600) * 1000).toISOString().slice(0, 16);
    const weatherApp = createApp({
      rateLimit: { disabled: true },
      weather: {
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              hourly: {
                time: [prevIso, curIso, nextIso],
                temperature_2m: [-1.0, 0.5, 1.5],
              },
            }),
            { status: 200 },
          ),
      },
    });

    const getRes = await weatherApp.request("/api/indoor?lat=50.88&lon=19.25", undefined, env);
    expect(getRes.status).toBe(200);
    const body = (await getRes.json()) as {
      devices: Array<{
        roomName: string;
        temperature: number;
        stats24h: { samples: number } | null;
        history24h?: Array<{ temperature: number | null; pm25: number | null; outdoorTemp?: number | null }>;
      }>;
      latest: { roomName: string; pm25: number } | null;
    };
    expect(body.devices).toHaveLength(1);
    expect(body.latest?.roomName).toBe("Спальня");
    expect(body.latest?.pm25).toBe(3);
    expect(body.devices[0]?.stats24h?.samples).toBe(1);
    expect(body.devices[0]?.history24h?.length).toBe(1);
    expect(typeof body.devices[0]?.history24h?.[0]?.outdoorTemp).toBe("number");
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

  it("enqueues, lists, and acks remote Philips commands and sends recovery notice", async () => {
    const db = createTestD1();
    const sentMessages: Array<{ chat_id: number; text: string }> = [];
    const mockFetch: typeof fetch = async (_input, init) => {
      if (init?.body) {
        sentMessages.push(JSON.parse(String(init.body)) as { chat_id: number; text: string });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const app = createApp({ rateLimit: { disabled: true }, telegram: { fetchImpl: mockFetch } });
    const env = makeEnv(db, { TELEGRAM_BOT_TOKEN: "test-bot-token" });

    // Анонимное управление запрещено
    const anon = await app.request(
      "/api/indoor/control",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "mode", mode: "sleep" }),
      },
      env,
    );
    expect(anon.status).toBe(401);

    // С X-Cron-Secret постановка команды работает
    const queued = await app.request(
      "/api/indoor/control",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Cron-Secret": "test-cron-secret" },
        body: JSON.stringify({ deviceId: "amf870-bedroom", kind: "mode", mode: "sleep" }),
      },
      env,
    );
    expect(queued.status).toBe(200);
    const queuedJson = (await queued.json()) as { command: { id: number; action: string } };
    expect(queuedJson.command.action).toBe("mode:sleep");

    const pendingRes = await app.request(
      "/api/indoor/commands",
      { headers: { "X-Cron-Secret": "test-cron-secret" } },
      env,
    );
    expect(pendingRes.status).toBe(200);
    const pendingJson = (await pendingRes.json()) as { commands: Array<{ id: number; payload: Record<string, number> }> };
    expect(pendingJson.commands).toHaveLength(1);
    expect(pendingJson.commands[0]?.payload).toEqual({ D03102: 1, D0310C: 17 });

    const ackRes = await app.request(
      `/api/indoor/commands/${queuedJson.command.id}/ack`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Cron-Secret": "test-cron-secret" },
        body: JSON.stringify({ status: "done" }),
      },
      env,
    );
    expect(ackRes.status).toBe(200);

    // Проверяем уведомление о восстановлении связи после offline alert
    await db.prepare("INSERT INTO users (id, lang, units) VALUES ('u1', 'ru', 'metric')").run();
    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username) VALUES ('u1', 555, 'bob')")
      .run();
    await db
      .prepare("INSERT INTO system_alert_log (alert_key, sent_at) VALUES ('home:offline:amf870-bedroom', unixepoch() - 3600)")
      .run();

    const recoveryRes = await app.request(
      "/api/indoor",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Cron-Secret": "test-cron-secret" },
        body: JSON.stringify({
          deviceId: "amf870-bedroom",
          roomName: "Спальня",
          model: "AMF870/15",
          temperature: 22,
          humidity: 50,
          pm25: 3,
          powerOn: true,
          hostHealth: { cpuTempC: 44.5, uptimeSec: 864000, diskFreePct: 71, load1m: 0.25 },
        }),
      },
      env,
    );
    expect(recoveryRes.status).toBe(200);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]?.text).toContain("восстановлены");

    const latestAfter = (await (await app.request("/api/indoor", undefined, env)).json()) as {
      latest: { hostHealth?: { cpuTempC: number; diskFreePct: number } | null } | null;
    };
    expect(latestAfter.latest?.hostHealth?.cpuTempC).toBe(44.5);
    expect(latestAfter.latest?.hostHealth?.diskFreePct).toBe(71);

    const csvRes = await app.request("/api/indoor/export", undefined, env);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("Content-Type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("recorded_at_iso,device_id,temperature_c");
    expect(csvText).toContain("amf870-bedroom,22,50,3");
  });
});
