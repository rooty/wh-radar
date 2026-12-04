import { describe, expect, it } from "vitest";
import type { Env } from "../env";
import { createApp } from "../index";
import { createTestD1 } from "../test/mockD1";

function createTestEnv(db: D1Database, overrides: Partial<Env> = {}): Env {
  return {
    DB: db,
    ASSETS: {} as Fetcher,
    TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    TELEGRAM_BOT_TOKEN: "test-bot-token",
    TELEGRAM_WEBHOOK_SECRET: "secret-123",
    SESSION_SECRET: "super-secret-session-key-123",
    ...overrides,
  };
}

describe("user & telegram integration", () => {
  it("issues signed session cookie, creates link token, and links telegram via webhook", async () => {
    const db = createTestD1();
    const env = createTestEnv(db);
    const sentMessages: Array<{ method: string; body: Record<string, unknown> }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.telegram.org")) {
        const method = url.split("/").pop() ?? "";
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        sentMessages.push({ method, body });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const app = createApp({ telegram: { fetchImpl: mockFetch } });

    // 1. Получаем профиль и сессионную cookie
    const meRes = await app.request("/api/me", {}, env);
    expect(meRes.status).toBe(200);
    const setCookieHeader = meRes.headers.get("Set-Cookie");
    expect(setCookieHeader).toContain("wh_uid=");
    const cookie = setCookieHeader!.split(";")[0]!;

    // 2. Генерируем deep-link токен
    const linkRes = await app.request(
      "/api/telegram/link",
      { method: "POST", headers: { Cookie: cookie } },
      env,
    );
    expect(linkRes.status).toBe(200);
    const linkBody = (await linkRes.json()) as { token: string; url: string };
    expect(linkBody.url).toBe(`https://t.me/wh_radar_bot?start=${linkBody.token}`);

    // 3. Проверка секрета webhook
    const unauthRes = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ update_id: 1 }),
      },
      env,
    );
    expect(unauthRes.status).toBe(401);

    // 4. Привязка через /start <token>
    const webhookRes = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "secret-123",
        },
        body: JSON.stringify({
          update_id: 2,
          message: {
            message_id: 10,
            chat: { id: 777888, type: "private" },
            from: { id: 777888, username: "alice", language_code: "ru" },
            text: `/start ${linkBody.token}`,
          },
        }),
      },
      env,
    );
    expect(webhookRes.status).toBe(200);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]?.method).toBe("sendMessage");
    expect(String(sentMessages[0]?.body.text)).toContain("подключён");

    // 5. Проверяем, что статус в /api/me теперь linked: true
    const meAfter = await app.request("/api/me", { headers: { Cookie: cookie } }, env);
    const meData = (await meAfter.json()) as {
      telegram: { linked: boolean; username: string | null };
    };
    expect(meData.telegram.linked).toBe(true);
    expect(meData.telegram.username).toBe("alice");
  });

  it("handles city lookup and marks blocked chats on 403", async () => {
    const db = createTestD1();
    const env = createTestEnv(db);
    let failTelegramWith403 = false;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("geocoding-api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 1,
                name: "Александровск-Сахалинский-ДлинноеНазваниеГорода",
                latitude: 50.89,
                longitude: 142.15,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.open-meteo.com/v1/forecast")) {
        return new Response(
          JSON.stringify({
            latitude: 50.89,
            longitude: 142.15,
            utc_offset_seconds: 39600,
            timezone: "Asia/Sakhalin",
            current: {
              time: "2026-12-02T19:00",
              temperature_2m: -5,
              relative_humidity_2m: 70,
              apparent_temperature: -10,
              is_day: 0,
              precipitation: 0,
              weather_code: 0,
              cloud_cover: 10,
              pressure_msl: 1015,
              wind_speed_10m: 3,
              wind_gusts_10m: 5,
              wind_direction_10m: 180,
            },
            hourly: {
              time: ["2026-12-02T19:00"],
              temperature_2m: [-5],
              relative_humidity_2m: [70],
              apparent_temperature: [-10],
              precipitation_probability: [0],
              precipitation: [0],
              weather_code: [0],
              wind_speed_10m: [3],
              wind_gusts_10m: [5],
              uv_index: [0],
              is_day: [0],
            },
            daily: {
              time: ["2026-12-02"],
              weather_code: [0],
              temperature_2m_max: [-2],
              temperature_2m_min: [-8],
              apparent_temperature_max: [-6],
              apparent_temperature_min: [-13],
              sunrise: ["2026-12-02T08:00"],
              sunset: ["2026-12-02T16:30"],
              uv_index_max: [1],
              precipitation_sum: [0],
              precipitation_probability_max: [0],
              wind_speed_10m_max: [4],
              wind_gusts_10m_max: [7],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.telegram.org")) {
        if (failTelegramWith403) {
          return new Response(JSON.stringify({ ok: false }), { status: 403 });
        }
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          reply_markup?: { inline_keyboard?: Array<Array<{ callback_data: string }>> };
        };
        const cbData = body.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data ?? "";
        expect(new TextEncoder().encode(cbData).length).toBeLessThanOrEqual(64);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const app = createApp({ telegram: { fetchImpl: mockFetch } });

    const res1 = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "secret-123",
        },
        body: JSON.stringify({
          update_id: 10,
          message: {
            message_id: 11,
            chat: { id: 999, type: "private" },
            from: { id: 999, language_code: "ru" },
            text: "Александровск",
          },
        }),
      },
      env,
    );
    expect(res1.status).toBe(200);

    // Имитируем блокировку бота пользователем
    failTelegramWith403 = true;
    const res2 = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "secret-123",
        },
        body: JSON.stringify({
          update_id: 11,
          message: {
            message_id: 12,
            chat: { id: 999, type: "private" },
            from: { id: 999, language_code: "ru" },
            text: "/help",
          },
        }),
      },
      env,
    );
    expect(res2.status).toBe(200);

    const row = await db
      .prepare("SELECT blocked FROM telegram_links WHERE chat_id = 999")
      .first<{ blocked: number }>();
    expect(row?.blocked).toBe(1);
  });

  it("handles inline_query and verifies Telegram Mini App initData", async () => {
    const db = createTestD1();
    const env = createTestEnv(db);
    let inlineAnswerBody: Record<string, unknown> | null = null;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("geocoding-api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            results: [{ id: 1, name: "Warsaw", latitude: 52.23, longitude: 21.01, country: "Poland" }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.open-meteo.com/v1/forecast")) {
        return new Response(
          JSON.stringify({
            latitude: 52.23,
            longitude: 21.01,
            utc_offset_seconds: 3600,
            timezone: "Europe/Warsaw",
            current: {
              time: "2026-12-02T19:00",
              temperature_2m: 1,
              relative_humidity_2m: 70,
              apparent_temperature: -2,
              is_day: 0,
              precipitation: 0,
              weather_code: 2,
              cloud_cover: 40,
              pressure_msl: 1015,
              wind_speed_10m: 3,
              wind_gusts_10m: 5,
              wind_direction_10m: 180,
            },
            hourly: {
              time: ["2026-12-02T19:00"],
              temperature_2m: [1],
              relative_humidity_2m: [70],
              apparent_temperature: [-2],
              precipitation_probability: [0],
              precipitation: [0],
              weather_code: [2],
              wind_speed_10m: [3],
              wind_gusts_10m: [5],
              uv_index: [0],
              is_day: [0],
            },
            daily: {
              time: ["2026-12-02"],
              weather_code: [2],
              temperature_2m_max: [3],
              temperature_2m_min: [-2],
              apparent_temperature_max: [1],
              apparent_temperature_min: [-5],
              sunrise: ["2026-12-02T07:24"],
              sunset: ["2026-12-02T15:26"],
              uv_index_max: [1],
              precipitation_sum: [0],
              precipitation_probability_max: [10],
              wind_speed_10m_max: [4],
              wind_gusts_10m_max: [7],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("answerInlineQuery")) {
        inlineAnswerBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const app = createApp({ telegram: { fetchImpl: mockFetch }, rateLimit: { disabled: true } });

    const iqRes = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "secret-123",
        },
        body: JSON.stringify({
          update_id: 90,
          inline_query: {
            id: "iq-1",
            from: { id: 333, username: "inline_user", language_code: "en" },
            query: "Warsaw",
          },
        }),
      },
      env,
    );
    expect(iqRes.status).toBe(200);
    expect(inlineAnswerBody?.inline_query_id).toBe("iq-1");
    expect(Array.isArray(inlineAnswerBody?.results)).toBe(true);
    expect((inlineAnswerBody?.results as Array<{ title: string }>)[0]?.title).toContain("Warsaw");

    // Подписываем initData как это делает Telegram Mini App
    const authDate = Math.floor(Date.now() / 1000);
    const userJson = JSON.stringify({ id: 444555, username: "miniapp_user", language_code: "uk" });
    const params = new URLSearchParams({ auth_date: String(authDate), user: userJson });
    const dataCheck = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join("\n");
    const enc = new TextEncoder();
    const k1 = await crypto.subtle.importKey(
      "raw",
      enc.encode("WebAppData"),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const secretBytes = await crypto.subtle.sign("HMAC", k1, enc.encode(env.TELEGRAM_BOT_TOKEN!));
    const k2 = await crypto.subtle.importKey(
      "raw",
      secretBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sig = await crypto.subtle.sign("HMAC", k2, enc.encode(dataCheck));
    const hash = Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
    params.set("hash", hash);

    const authRes = await app.request(
      "/api/auth/telegram-webapp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: params.toString() }),
      },
      env,
    );
    expect(authRes.status).toBe(200);
    const authData = (await authRes.json()) as { ok: boolean; user: { id: string; lang: string } };
    expect(authData.ok).toBe(true);
    expect(authData.user.id).toBe("tg:444555");
    expect(authData.user.lang).toBe("uk");
  });

  it("transfers locations and alert rules when re-linking same Telegram to a new browser", async () => {
    const db = createTestD1();
    const env = createTestEnv(db);
    const mockFetch: typeof fetch = async () => new Response(JSON.stringify({ ok: true }), { status: 200 });
    const app = createApp({ telegram: { fetchImpl: mockFetch }, rateLimit: { disabled: true } });

    // Браузер A: создаём профиль, привязываем Telegram и добавляем правило
    const meA = await app.request("/api/me", {}, env);
    const cookieA = meA.headers.get("Set-Cookie")!.split(";")[0]!;
    const linkA = (await (
      await app.request("/api/telegram/link", { method: "POST", headers: { Cookie: cookieA } }, env)
    ).json()) as { token: string };

    await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "secret-123" },
        body: JSON.stringify({
          update_id: 101,
          message: {
            message_id: 1,
            chat: { id: 888999, type: "private" },
            from: { id: 888999, username: "multi_dev", language_code: "uk" },
            text: `/start ${linkA.token}`,
          },
        }),
      },
      env,
    );

    const ruleRes = await app.request(
      "/api/alerts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({
          location: { name: "Rudniki", lat: 50.88, lon: 19.25 },
          type: "daily_summary",
          sendAt: "06:00",
        }),
      },
      env,
    );
    expect(ruleRes.status).toBe(201);

    // Браузер B: новый пользователь перепривязывает тот же Telegram
    const meB = await app.request("/api/me", {}, env);
    const cookieB = meB.headers.get("Set-Cookie")!.split(";")[0]!;
    const linkB = (await (
      await app.request("/api/telegram/link", { method: "POST", headers: { Cookie: cookieB } }, env)
    ).json()) as { token: string };

    await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "secret-123" },
        body: JSON.stringify({
          update_id: 102,
          message: {
            message_id: 2,
            chat: { id: 888999, type: "private" },
            from: { id: 888999, username: "multi_dev", language_code: "uk" },
            text: `/start ${linkB.token}`,
          },
        }),
      },
      env,
    );

    // Правила и локации должны сохраниться на профиле браузера B
    const alertsB = (await (
      await app.request("/api/alerts", { headers: { Cookie: cookieB } }, env)
    ).json()) as { rules: Array<{ locationName: string; sendAt: string | null }> };
    expect(alertsB.rules).toHaveLength(1);
    expect(alertsB.rules[0]?.locationName).toBe("Rudniki");
    expect(alertsB.rules[0]?.sendAt).toBe("06:00");
  });

  it("renders inline controls on /home and enqueues command on hc: callback", async () => {
    const db = createTestD1();
    const env = createTestEnv(db);
    await db
      .prepare(
        `INSERT INTO indoor_latest (device_id, room_name, model, temperature, humidity, pm25, power_on, recorded_at)
         VALUES ('amf870-1', 'Спальня', 'AMF870/15', 22.5, 50, 3, 1, unixepoch())`,
      )
      .run();

    const apiCalls: Array<{ method: string; body: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = url.split("/").pop() ?? "";
      apiCalls.push({ method, body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const app = createApp({ telegram: { fetchImpl: mockFetch }, rateLimit: { disabled: true } });

    const homeRes = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "secret-123" },
        body: JSON.stringify({
          update_id: 201,
          message: {
            message_id: 1,
            chat: { id: 9911, type: "private" },
            from: { id: 9911, username: "ctrl_user", language_code: "ru" },
            text: "/home",
          },
        }),
      },
      env,
    );
    expect(homeRes.status).toBe(200);
    const sendCall = apiCalls.find((c) => c.method === "sendMessage");
    expect(sendCall).toBeDefined();
    expect(String(sendCall?.body.text)).toContain("Спальня");
    expect(JSON.stringify(sendCall?.body.reply_markup)).toContain("hc:mode:turbo");

    const cbRes = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": "secret-123" },
        body: JSON.stringify({
          update_id: 202,
          callback_query: {
            id: "cq-99",
            from: { id: 9911, username: "ctrl_user", language_code: "ru" },
            message: { message_id: 10, chat: { id: 9911 } },
            data: "hc:mode:turbo",
          },
        }),
      },
      env,
    );
    expect(cbRes.status).toBe(200);
    const answerCall = apiCalls.find((c) => c.method === "answerCallbackQuery");
    expect(String(answerCall?.body.text)).toContain("mode:turbo");

    const row = await db
      .prepare("SELECT device_id, action, payload, status FROM device_commands ORDER BY id DESC LIMIT 1")
      .first<{ device_id: string; action: string; payload: string; status: string }>();
    expect(row).toEqual({
      device_id: "amf870-1",
      action: "mode:turbo",
      payload: JSON.stringify({ D03102: 1, D0310C: 18 }),
      status: "pending",
    });
  });
});
