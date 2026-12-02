import { describe, expect, it } from "vitest";
import type { Env } from "../env";
import { createApp } from "../index";
import { createTestD1 } from "../test/mockD1";

describe("rate limit & telegram session restore", () => {
  it("enforces read rate limit and returns 429 with Retry-After", async () => {
    const db = createTestD1();
    const env: Env = {
      DB: db,
      ASSETS: {} as Fetcher,
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    };

    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ results: [] }), { status: 200 });

    const app = createApp({
      weather: { fetchImpl: mockFetch },
      rateLimit: { readLimit: 2, writeLimit: 2, windowMs: 60_000 },
    });

    const r1 = await app.request("/api/geocode?q=Warsaw", { headers: { "CF-Connecting-IP": "1.2.3.4" } }, env);
    const r2 = await app.request("/api/geocode?q=Krakow", { headers: { "CF-Connecting-IP": "1.2.3.4" } }, env);
    const r3 = await app.request("/api/geocode?q=Gdansk", { headers: { "CF-Connecting-IP": "1.2.3.4" } }, env);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.headers.get("Retry-After")).toBeTruthy();
  });

  it("restores web session from Telegram /site one-time link", async () => {
    const db = createTestD1();
    const env: Env = {
      DB: db,
      ASSETS: {} as Fetcher,
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
      TELEGRAM_BOT_TOKEN: "bot-token",
      TELEGRAM_WEBHOOK_SECRET: "sec",
      SESSION_SECRET: "session-secret-key-1234",
      APP_ORIGIN: "https://wh-radar.example.workers.dev",
    };

    let sentText = "";
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.telegram.org")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
        sentText = body.text ?? "";
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const app = createApp({ telegram: { fetchImpl: mockFetch }, rateLimit: { disabled: true } });

    const webhookRes = await app.request(
      "/api/telegram/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "sec",
        },
        body: JSON.stringify({
          update_id: 50,
          message: {
            message_id: 1,
            chat: { id: 4242, type: "private" },
            from: { id: 4242, username: "bob", language_code: "en" },
            text: "/site",
          },
        }),
      },
      env,
    );
    expect(webhookRes.status).toBe(200);
    const match = sentText.match(/restore=([a-f0-9]+)/);
    expect(match?.[1]).toBeTruthy();
    const token = match![1]!;

    const restoreRes = await app.request(
      "/api/auth/restore",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      },
      env,
    );
    expect(restoreRes.status).toBe(200);
    const cookie = restoreRes.headers.get("Set-Cookie")!.split(";")[0]!;

    // Проверяем, что cookie привязана к тому же аккаунту tg:4242
    const meRes = await app.request("/api/me", { headers: { Cookie: cookie } }, env);
    const meData = (await meRes.json()) as {
      user: { id: string };
      telegram: { linked: boolean; username: string | null };
    };
    expect(meData.user.id).toBe("tg:4242");
    expect(meData.telegram.linked).toBe(true);
    expect(meData.telegram.username).toBe("bob");

    // Токен одноразовый: повторная попытка возвращает 404
    const reuseRes = await app.request(
      "/api/auth/restore",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      },
      env,
    );
    expect(reuseRes.status).toBe(404);
  });
});
