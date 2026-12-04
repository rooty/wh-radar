import { describe, expect, it } from "vitest";
import type { ForecastData } from "../../shared/weather";
import type { Env } from "../env";
import { createApp } from "../index";
import { createTestD1 } from "../test/mockD1";
import { evaluateAlertRule, isInQuietHours, runScheduledAlerts } from "./alerts";

const BASE_FORECAST: ForecastData = {
  location: { lat: 52.23, lon: 21.01, timezone: "Europe/Warsaw", utcOffsetSeconds: 3600 },
  fetchedAt: "2026-12-02T07:00:00Z",
  current: {
    time: "2026-12-02T08:00",
    temperature: 2,
    apparentTemperature: -1,
    humidity: 80,
    pressure: 1010,
    windSpeed: 4,
    windGusts: 7,
    windDirection: 200,
    precipitation: 0,
    cloudCover: 80,
    uvIndex: 1,
    isDay: true,
    weatherCode: 3,
  },
  hourly: [
    {
      time: "2026-12-02T08:00",
      temperature: 2,
      apparentTemperature: -1,
      precipitationProbability: 10,
      precipitation: 0,
      weatherCode: 3,
      windSpeed: 4,
      windGusts: 7,
      humidity: 80,
      uvIndex: 1,
      isDay: true,
    },
    {
      time: "2026-12-02T09:00",
      temperature: -2,
      apparentTemperature: -6,
      precipitationProbability: 85,
      precipitation: 2.5,
      weatherCode: 63,
      windSpeed: 8,
      windGusts: 17,
      humidity: 90,
      uvIndex: 1,
      isDay: true,
    },
    {
      time: "2026-12-02T10:00",
      temperature: 1,
      apparentTemperature: -2,
      precipitationProbability: 40,
      precipitation: 0.4,
      weatherCode: 95,
      windSpeed: 9,
      windGusts: 19,
      humidity: 85,
      uvIndex: 1,
      isDay: true,
    },
  ],
  daily: [
    {
      date: "2026-12-02",
      weatherCode: 63,
      tempMax: 4,
      tempMin: -2,
      apparentTempMax: 1,
      apparentTempMin: -6,
      sunrise: "2026-12-02T07:24",
      sunset: "2026-12-02T15:26",
      precipitationSum: 4.5,
      precipitationProbabilityMax: 85,
      windSpeedMax: 9,
      windGustsMax: 19,
      uvIndexMax: 1,
    },
  ],
  airQuality: null,
};

describe("alert evaluation and cron", () => {
  it("handles same-day and overnight quiet hours", () => {
    expect(isInQuietHours("23:30", "22:00", "07:00")).toBe(true);
    expect(isInQuietHours("06:59", "22:00", "07:00")).toBe(true);
    expect(isInQuietHours("07:00", "22:00", "07:00")).toBe(false);
    expect(isInQuietHours("14:00", "13:00", "15:00")).toBe(true);
    expect(isInQuietHours("16:00", "13:00", "15:00")).toBe(false);
  });

  it("evaluates precip, temp_low, wind, storm, and daily_summary", () => {
    // 08:05 local = 07:05 UTC (utcOffsetSeconds = 3600)
    const nowMs = Date.UTC(2026, 11, 2, 7, 5, 0);
    const baseRule = {
      id: 1,
      userId: "u1",
      chatId: 100,
      lang: "ru" as const,
      units: "metric" as const,
      locationId: 1,
      locationName: "Варшава",
      lat: 52.23,
      lon: 21.01,
      leadHours: 3,
      sendAt: null,
      quietFrom: null,
      quietTo: null,
    };

    const precip = evaluateAlertRule({ ...baseRule, type: "precip", threshold: 60 }, BASE_FORECAST, nowMs);
    expect(precip?.line).toContain("85%");

    const frost = evaluateAlertRule({ ...baseRule, type: "temp_low", threshold: 0 }, BASE_FORECAST, nowMs);
    expect(frost?.line).toContain("-2°C");

    const wind = evaluateAlertRule({ ...baseRule, type: "wind", threshold: 15 }, BASE_FORECAST, nowMs);
    expect(wind?.line).toContain("19");

    const storm = evaluateAlertRule({ ...baseRule, type: "storm", threshold: null }, BASE_FORECAST, nowMs);
    expect(storm?.line).toContain("10:00");

    const daily = evaluateAlertRule(
      { ...baseRule, type: "daily_summary", threshold: null, sendAt: "08:00" },
      BASE_FORECAST,
      nowMs,
    );
    expect(daily?.eventKey).toBe("daily:2026-12-02");

    // Вне окна 08:00..08:30 daily_summary не срабатывает
    const tooLate = evaluateAlertRule(
      { ...baseRule, type: "daily_summary", threshold: null, sendAt: "08:00" },
      BASE_FORECAST,
      Date.UTC(2026, 11, 2, 7, 35, 0),
    );
    expect(tooLate).toBeNull();

    // Тихие часы подавляют не-daily правила
    const silenced = evaluateAlertRule(
      { ...baseRule, type: "precip", threshold: 60, quietFrom: "07:00", quietTo: "09:00" },
      BASE_FORECAST,
      nowMs,
    );
    expect(silenced).toBeNull();
  });

  it("creates rules via API, sends combined cron alert once, and deduplicates repeat ticks", async () => {
    const db = createTestD1();
    const env: Env = {
      DB: db,
      ASSETS: {} as Fetcher,
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
      TELEGRAM_BOT_TOKEN: "bot-token",
      SESSION_SECRET: "test-session-secret-1234",
    };

    const app = createApp();
    const meRes = await app.request("/api/me", {}, env);
    const cookie = meRes.headers.get("Set-Cookie")!.split(";")[0]!;
    const meData = (await meRes.json()) as { user: { id: string } };

    // Привязываем Telegram напрямую в тестовой БД
    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username, blocked) VALUES (?, ?, ?, 0)")
      .bind(meData.user.id, 555111, "tester")
      .run();

    // Создаём 2 правила через API
    const r1 = await app.request(
      "/api/alerts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          location: { name: "Warsaw", lat: 52.23, lon: 21.01 },
          type: "precip",
          threshold: 60,
          leadHours: 3,
        }),
      },
      env,
    );
    expect(r1.status).toBe(201);

    const r2 = await app.request(
      "/api/alerts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          location: { name: "Warsaw", lat: 52.23, lon: 21.01 },
          type: "storm",
          leadHours: 3,
        }),
      },
      env,
    );
    expect(r2.status).toBe(201);

    const sentPayloads: Array<{ chat_id: number; text: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("air-quality-api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            current: { european_aqi: 45, us_aqi: 55, pm2_5: 18, pm10: 25, birch_pollen: 12 },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            latitude: 52.23,
            longitude: 21.01,
            utc_offset_seconds: 3600,
            timezone: "Europe/Warsaw",
            current: {
              time: "2026-12-02T08:00",
              temperature_2m: 2,
              relative_humidity_2m: 80,
              apparent_temperature: -1,
              is_day: 1,
              precipitation: 0,
              weather_code: 3,
              cloud_cover: 80,
              pressure_msl: 1010,
              wind_speed_10m: 4,
              wind_gusts_10m: 7,
              wind_direction_10m: 200,
            },
            hourly: {
              time: BASE_FORECAST.hourly.map((h) => h.time),
              temperature_2m: BASE_FORECAST.hourly.map((h) => h.temperature),
              relative_humidity_2m: BASE_FORECAST.hourly.map((h) => h.humidity),
              apparent_temperature: BASE_FORECAST.hourly.map((h) => h.apparentTemperature),
              precipitation_probability: BASE_FORECAST.hourly.map((h) => h.precipitationProbability),
              precipitation: BASE_FORECAST.hourly.map((h) => h.precipitation),
              weather_code: BASE_FORECAST.hourly.map((h) => h.weatherCode),
              wind_speed_10m: BASE_FORECAST.hourly.map((h) => h.windSpeed),
              wind_gusts_10m: BASE_FORECAST.hourly.map((h) => h.windGusts),
              uv_index: BASE_FORECAST.hourly.map((h) => h.uvIndex),
              is_day: BASE_FORECAST.hourly.map((h) => (h.isDay ? 1 : 0)),
            },
            daily: {
              time: BASE_FORECAST.daily.map((d) => d.date),
              weather_code: BASE_FORECAST.daily.map((d) => d.weatherCode),
              temperature_2m_max: BASE_FORECAST.daily.map((d) => d.tempMax),
              temperature_2m_min: BASE_FORECAST.daily.map((d) => d.tempMin),
              apparent_temperature_max: BASE_FORECAST.daily.map((d) => d.apparentTempMax),
              apparent_temperature_min: BASE_FORECAST.daily.map((d) => d.apparentTempMin),
              sunrise: BASE_FORECAST.daily.map((d) => d.sunrise),
              sunset: BASE_FORECAST.daily.map((d) => d.sunset),
              uv_index_max: BASE_FORECAST.daily.map((d) => d.uvIndexMax),
              precipitation_sum: BASE_FORECAST.daily.map((d) => d.precipitationSum),
              precipitation_probability_max: BASE_FORECAST.daily.map((d) => d.precipitationProbabilityMax),
              wind_speed_10m_max: BASE_FORECAST.daily.map((d) => d.windSpeedMax),
              wind_gusts_10m_max: BASE_FORECAST.daily.map((d) => d.windGustsMax),
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.telegram.org")) {
        sentPayloads.push(JSON.parse(String(init?.body ?? "{}")) as { chat_id: number; text: string });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const tickTime = Date.UTC(2026, 11, 2, 7, 5, 0);
    const first = await runScheduledAlerts(env, tickTime, { fetchImpl: mockFetch });
    expect(first).toEqual({ checked: 2, sent: 1 });
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.text).toContain("Warsaw");
    expect(sentPayloads[0]?.text).toContain("☔");
    expect(sentPayloads[0]?.text).toContain("⛈");

    // Второй тик в том же окне не должен отправлять дубль
    const second = await runScheduledAlerts(env, tickTime + 15 * 60 * 1000, { fetchImpl: mockFetch });
    expect(second).toEqual({ checked: 2, sent: 0 });
    expect(sentPayloads).toHaveLength(1);
  });

  it("protects POST /api/cron/alerts with CRON_SECRET", async () => {
    const db = createTestD1();
    const env: Env = {
      DB: db,
      ASSETS: {} as Fetcher,
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
      TELEGRAM_BOT_TOKEN: "bot-token",
      CRON_SECRET: "cron-secret-xyz",
    };

    const app = createApp({ rateLimit: { disabled: true } });

    const unauth = await app.request("/api/cron/alerts", { method: "POST" }, env);
    expect(unauth.status).toBe(401);

    const ok = await app.request(
      "/api/cron/alerts",
      { method: "POST", headers: { "X-Cron-Secret": "cron-secret-xyz" } },
      env,
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, checked: 0, sent: 0 });
  });

  it("evaluates pollen alerts and 15-min nowcast precipitation", () => {
    const nowMs = Date.UTC(2026, 11, 2, 7, 5, 0);
    const forecastWithPollenAndNowcast: ForecastData = {
      ...BASE_FORECAST,
      minutely15: [{ time: "2026-12-02T08:15", precipitation: 0.4, weatherCode: 61 }],
      airQuality: {
        europeanAqi: 30,
        usAqi: 40,
        pm25: 10,
        pm10: 15,
        pollen: { alder: 10, birch: 85, grass: 12, mugwort: 0, ragweed: 0, maxPollen: 85 },
      },
    };
    const baseRule = {
      id: 9,
      userId: "u1",
      chatId: 100,
      lang: "ru" as const,
      units: "metric" as const,
      locationId: 1,
      locationName: "Варшава",
      lat: 52.23,
      lon: 21.01,
      leadHours: 3,
      sendAt: null,
      quietFrom: null,
      quietTo: null,
    };

    const nowcastPrecip = evaluateAlertRule(
      { ...baseRule, type: "precip", threshold: 60 },
      forecastWithPollenAndNowcast,
      nowMs,
    );
    expect(nowcastPrecip?.line).toContain("08:15");

    const pollen = evaluateAlertRule(
      { ...baseRule, type: "pollen", threshold: 50 },
      forecastWithPollenAndNowcast,
      nowMs,
    );
    expect(pollen?.line).toContain("85");
  });

  it("includes clothing advice in daily_summary cron Telegram message", async () => {
    const db = createTestD1();
    const env: Env = {
      DB: db,
      ASSETS: {} as Fetcher,
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
      TELEGRAM_BOT_TOKEN: "bot-token",
      AI: {
        async run() {
          return {
            response: JSON.stringify({
              dayClothing: "Одягніть теплу куртку та шапку.",
              weekGarden: "Заморозки.",
              airAllergens: "Повітря нормальне.",
            }),
          };
        },
      },
    };

    const app = createApp({ rateLimit: { disabled: true } });
    const meRes = await app.request("/api/me", {}, env);
    const cookie = meRes.headers.get("Set-Cookie")!.split(";")[0]!;
    const meData = (await meRes.json()) as { user: { id: string } };

    await app.request(
      "/api/me",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ lang: "uk" }),
      },
      env,
    );

    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username, blocked) VALUES (?, ?, ?, 0)")
      .bind(meData.user.id, 777222, "uk_user")
      .run();

    const createRes = await app.request(
      "/api/alerts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          location: { name: "Warszawa", lat: 52.23, lon: 21.01 },
          type: "daily_summary",
          sendAt: "06:00",
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);

    let sentText = "";
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("air-quality-api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            current: { european_aqi: 45, us_aqi: 55, pm2_5: 18, pm10: 25, birch_pollen: 12 },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            latitude: 52.23,
            longitude: 21.01,
            utc_offset_seconds: 3600,
            timezone: "Europe/Warsaw",
            current: {
              time: "2026-12-02T06:00",
              temperature_2m: -2,
              relative_humidity_2m: 80,
              apparent_temperature: -6,
              is_day: 0,
              precipitation: 0,
              weather_code: 3,
              cloud_cover: 80,
              pressure_msl: 1015,
              wind_speed_10m: 3,
              wind_gusts_10m: 5,
              wind_direction_10m: 200,
            },
            hourly: {
              time: BASE_FORECAST.hourly.map((h) => h.time),
              temperature_2m: BASE_FORECAST.hourly.map((h) => h.temperature),
              relative_humidity_2m: BASE_FORECAST.hourly.map((h) => h.humidity),
              apparent_temperature: BASE_FORECAST.hourly.map((h) => h.apparentTemperature),
              precipitation_probability: BASE_FORECAST.hourly.map((h) => h.precipitationProbability),
              precipitation: BASE_FORECAST.hourly.map((h) => h.precipitation),
              weather_code: BASE_FORECAST.hourly.map((h) => h.weatherCode),
              wind_speed_10m: BASE_FORECAST.hourly.map((h) => h.windSpeed),
              wind_gusts_10m: BASE_FORECAST.hourly.map((h) => h.windGusts),
              uv_index: BASE_FORECAST.hourly.map((h) => h.uvIndex),
              is_day: BASE_FORECAST.hourly.map((h) => (h.isDay ? 1 : 0)),
            },
            daily: {
              time: BASE_FORECAST.daily.map((d) => d.date),
              weather_code: BASE_FORECAST.daily.map((d) => d.weatherCode),
              temperature_2m_max: BASE_FORECAST.daily.map((d) => d.tempMax),
              temperature_2m_min: BASE_FORECAST.daily.map((d) => d.tempMin),
              apparent_temperature_max: BASE_FORECAST.daily.map((d) => d.apparentTempMax),
              apparent_temperature_min: BASE_FORECAST.daily.map((d) => d.apparentTempMin),
              sunrise: BASE_FORECAST.daily.map((d) => d.sunrise),
              sunset: BASE_FORECAST.daily.map((d) => d.sunset),
              uv_index_max: BASE_FORECAST.daily.map((d) => d.uvIndexMax),
              precipitation_sum: BASE_FORECAST.daily.map((d) => d.precipitationSum),
              precipitation_probability_max: BASE_FORECAST.daily.map((d) => d.precipitationProbabilityMax),
              wind_speed_10m_max: BASE_FORECAST.daily.map((d) => d.windSpeedMax),
              wind_gusts_10m_max: BASE_FORECAST.daily.map((d) => d.windGustsMax),
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.telegram.org")) {
        sentText = (JSON.parse(String(init?.body ?? "{}")) as { text: string }).text;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    // 06:00 Europe/Warsaw (UTC+1) = 05:00 UTC
    const tick0600 = Date.UTC(2026, 11, 2, 5, 0, 0);
    const res = await runScheduledAlerts(env, tick0600, { fetchImpl: mockFetch });
    expect(res).toEqual({ checked: 1, sent: 1 });
    expect(sentText).toContain("Warszawa");
    expect(sentText).toContain("Як одягатися на день");
    expect(sentText).toContain("Одягніть теплу куртку");
    expect(sentText).toContain("Пил та алергени");
    expect(sentText).toContain("Повітря нормальне");
  });

  it("delivers shared alerts to all non-muted subscribers and isolates personal mutes", async () => {
    const db = createTestD1();
    const env: Env = {
      DB: db,
      ASSETS: {} as Fetcher,
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
      TELEGRAM_BOT_TOKEN: "bot-token",
    };

    const app = createApp({ rateLimit: { disabled: true } });

    // User A (владелец, язык uk) и User B (подписчик, язык ru)
    const meA = await app.request("/api/me", {}, env);
    const cookieA = meA.headers.get("Set-Cookie")!.split(";")[0]!;
    const userA = ((await meA.json()) as { user: { id: string } }).user.id;
    await app.request(
      "/api/me",
      { method: "PATCH", headers: { "Content-Type": "application/json", Cookie: cookieA }, body: JSON.stringify({ lang: "uk" }) },
      env,
    );
    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username, blocked) VALUES (?, ?, ?, 0)")
      .bind(userA, 1001, "owner")
      .run();

    const meB = await app.request("/api/me", {}, env);
    const cookieB = meB.headers.get("Set-Cookie")!.split(";")[0]!;
    const userB = ((await meB.json()) as { user: { id: string } }).user.id;
    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username, blocked) VALUES (?, ?, ?, 0)")
      .bind(userB, 1002, "sub")
      .run();

    // User A создаёт общее правило
    const createRes = await app.request(
      "/api/alerts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({
          location: { name: "Rudniki", lat: 50.88, lon: 19.25 },
          type: "precip",
          threshold: 60,
          leadHours: 3,
          isShared: true,
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const createdRuleId = ((await createRes.json()) as { rule: { id: number } }).rule.id;

    // User B видит общее правило, не может удалить, но может выключить у себя
    const listB = (await (
      await app.request("/api/alerts", { headers: { Cookie: cookieB } }, env)
    ).json()) as { rules: Array<{ id: number; isShared: boolean; isOwner: boolean; enabled: boolean }> };
    expect(listB.rules).toHaveLength(1);
    expect(listB.rules[0]?.isShared).toBe(true);
    expect(listB.rules[0]?.isOwner).toBe(false);
    expect(listB.rules[0]?.enabled).toBe(true);

    const delB = await app.request(`/api/alerts/${createdRuleId}`, { method: "DELETE", headers: { Cookie: cookieB } }, env);
    expect(delB.status).toBe(404);

    // Пока оба включены -> cron шлёт обоим в их языках
    const sentToChats: Array<{ chatId: number; text: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            latitude: 50.88,
            longitude: 19.25,
            utc_offset_seconds: 3600,
            timezone: "Europe/Warsaw",
            current: {
              time: "2026-12-02T08:00",
              temperature_2m: 2,
              relative_humidity_2m: 80,
              apparent_temperature: -1,
              is_day: 1,
              precipitation: 0,
              weather_code: 3,
              cloud_cover: 80,
              pressure_msl: 1010,
              wind_speed_10m: 4,
              wind_gusts_10m: 7,
              wind_direction_10m: 200,
            },
            hourly: {
              time: BASE_FORECAST.hourly.map((h) => h.time),
              temperature_2m: BASE_FORECAST.hourly.map((h) => h.temperature),
              relative_humidity_2m: BASE_FORECAST.hourly.map((h) => h.humidity),
              apparent_temperature: BASE_FORECAST.hourly.map((h) => h.apparentTemperature),
              precipitation_probability: BASE_FORECAST.hourly.map((h) => h.precipitationProbability),
              precipitation: BASE_FORECAST.hourly.map((h) => h.precipitation),
              weather_code: BASE_FORECAST.hourly.map((h) => h.weatherCode),
              wind_speed_10m: BASE_FORECAST.hourly.map((h) => h.windSpeed),
              wind_gusts_10m: BASE_FORECAST.hourly.map((h) => h.windGusts),
              uv_index: BASE_FORECAST.hourly.map((h) => h.uvIndex),
              is_day: BASE_FORECAST.hourly.map((h) => (h.isDay ? 1 : 0)),
            },
            daily: {
              time: BASE_FORECAST.daily.map((d) => d.date),
              weather_code: BASE_FORECAST.daily.map((d) => d.weatherCode),
              temperature_2m_max: BASE_FORECAST.daily.map((d) => d.tempMax),
              temperature_2m_min: BASE_FORECAST.daily.map((d) => d.tempMin),
              apparent_temperature_max: BASE_FORECAST.daily.map((d) => d.apparentTempMax),
              apparent_temperature_min: BASE_FORECAST.daily.map((d) => d.apparentTempMin),
              sunrise: BASE_FORECAST.daily.map((d) => d.sunrise),
              sunset: BASE_FORECAST.daily.map((d) => d.sunset),
              uv_index_max: BASE_FORECAST.daily.map((d) => d.uvIndexMax),
              precipitation_sum: BASE_FORECAST.daily.map((d) => d.precipitationSum),
              precipitation_probability_max: BASE_FORECAST.daily.map((d) => d.precipitationProbabilityMax),
              wind_speed_10m_max: BASE_FORECAST.daily.map((d) => d.windSpeedMax),
              wind_gusts_10m_max: BASE_FORECAST.daily.map((d) => d.windGustsMax),
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.telegram.org")) {
        const b = JSON.parse(String(init?.body ?? "{}")) as { chat_id: number; text: string };
        sentToChats.push({ chatId: b.chat_id, text: b.text });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const tick = Date.UTC(2026, 11, 2, 7, 5, 0);
    const res = await runScheduledAlerts(env, tick, { fetchImpl: mockFetch });
    expect(res).toEqual({ checked: 2, sent: 2 });
    expect(sentToChats.find((m) => m.chatId === 1001)?.text).toContain("Очікуються опади");
    expect(sentToChats.find((m) => m.chatId === 1002)?.text).toContain("Ожидаются осадки");

    // User B отключает общее правило у себя — для User A оно остаётся включённым
    await app.request(
      `/api/alerts/${createdRuleId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({ enabled: false }),
      },
      env,
    );
    const listAAfter = (await (
      await app.request("/api/alerts", { headers: { Cookie: cookieA } }, env)
    ).json()) as { rules: Array<{ enabled: boolean }> };
    const listBAfter = (await (
      await app.request("/api/alerts", { headers: { Cookie: cookieB } }, env)
    ).json()) as { rules: Array<{ enabled: boolean }> };
    expect(listAAfter.rules[0]?.enabled).toBe(true);
    expect(listBAfter.rules[0]?.enabled).toBe(false);
  });

  it("advances alert window to next hour when minute >= 30 across midnight", () => {
    // 23:45 Europe/Warsaw = 22:45 UTC
    const now2345 = Date.UTC(2026, 11, 2, 22, 45, 0);
    const forecast: ForecastData = {
      ...BASE_FORECAST,
      hourly: [
        { ...BASE_FORECAST.hourly[0]!, time: "2026-12-02T23:00", temperature: -1 },
        { ...BASE_FORECAST.hourly[1]!, time: "2026-12-03T00:00", temperature: -6 },
      ],
    };
    const res = evaluateAlertRule(
      {
        id: 10,
        userId: "u1",
        chatId: 1,
        lang: "uk",
        units: "metric",
        locationId: 1,
        locationName: "Rudniki",
        lat: 50.88,
        lon: 19.25,
        type: "temp_low",
        threshold: -5,
        leadHours: 1,
        sendAt: null,
        quietFrom: null,
        quietTo: null,
      },
      forecast,
      now2345,
    );
    expect(res?.line).toContain("00:00");
  });

  it("sends deduplicated home indoor and stale tauron sync alerts", async () => {
    const db = createTestD1();
    const nowMs = Date.UTC(2026, 11, 4, 12, 0, 0);
    const nowSec = Math.floor(nowMs / 1000);

    await db.prepare("INSERT INTO users (id, lang, units) VALUES ('u1', 'ru', 'metric')").run();
    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username) VALUES ('u1', 9001, 'alice')")
      .run();
    await db
      .prepare(
        `INSERT INTO indoor_latest (
           device_id, room_name, model, temperature, humidity, pm25, pre_filter_pct, recorded_at
         ) VALUES ('d1', 'Спальня', 'AMF870/15', 22.0, 29, 32, 8, ?)`,
      )
      .bind(nowSec - 60)
      .run();
    await db
      .prepare("INSERT INTO tauron_readings (site, ts, consumed) VALUES ('default', '2026-11-28T23:00:00', 1.2)")
      .run();

    const sentPayloads: Array<{ chat_id: number; text: string }> = [];
    const fetchMock: typeof fetch = async (_input, init) => {
      if (init?.body) {
        sentPayloads.push(JSON.parse(String(init.body)) as { chat_id: number; text: string });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const env = {
      DB: db,
      TELEGRAM_BOT_TOKEN: "test-token",
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    } as Env;

    const first = await runScheduledAlerts(env, nowMs, { fetchImpl: fetchMock });
    expect(first.sent).toBe(1);
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.text).toContain("PM2.5");
    expect(sentPayloads[0]?.text).toContain("сухой воздух");
    expect(sentPayloads[0]?.text).toContain("префильтра");
    expect(sentPayloads[0]?.text).toContain("Tauron eLicznik");

    // Повторный прогон в том же окне дедуплицируется
    const second = await runScheduledAlerts(env, nowMs + 15 * 60 * 1000, { fetchImpl: fetchMock });
    expect(second.sent).toBe(0);
    expect(sentPayloads).toHaveLength(1);
  });

  it("alerts once when home sensor is offline > 35 minutes", async () => {
    const db = createTestD1();
    const nowMs = Date.UTC(2026, 11, 4, 15, 0, 0);
    const nowSec = Math.floor(nowMs / 1000);

    await db.prepare("INSERT INTO users (id, lang, units) VALUES ('u1', 'ru', 'metric')").run();
    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username) VALUES ('u1', 9002, 'bob')")
      .run();
    await db
      .prepare(
        `INSERT INTO indoor_latest (device_id, room_name, model, temperature, recorded_at)
         VALUES ('d1', 'Спальня', 'AMF870/15', 22.0, ?)`,
      )
      .bind(nowSec - 45 * 60)
      .run();

    const sentPayloads: Array<{ chat_id: number; text: string }> = [];
    const fetchMock: typeof fetch = async (_input, init) => {
      if (init?.body) {
        sentPayloads.push(JSON.parse(String(init.body)) as { chat_id: number; text: string });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const env = {
      DB: db,
      TELEGRAM_BOT_TOKEN: "test-token",
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    } as Env;

    const first = await runScheduledAlerts(env, nowMs, { fetchImpl: fetchMock });
    expect(first.sent).toBe(1);
    expect(sentPayloads[0]?.text).toContain("офлайн");

    const second = await runScheduledAlerts(env, nowMs + 30 * 60 * 1000, { fetchImpl: fetchMock });
    expect(second.sent).toBe(0);
  });

  it("alerts on Tauron daily consumption spike and high hourly peak", async () => {
    const db = createTestD1();
    const nowMs = Date.UTC(2026, 11, 4, 15, 0, 0);

    await db.prepare("INSERT INTO users (id, lang, units) VALUES ('u1', 'ru', 'metric')").run();
    await db
      .prepare("INSERT INTO telegram_links (user_id, chat_id, username) VALUES ('u1', 9003, 'eva')")
      .run();

    // 7 базовых дней по ~20 кВт·ч + пиковый день 2026-12-03 = 36 кВт·ч (включая час 4.8 кВт·ч)
    for (let d = 26; d <= 30; d++) {
      await db
        .prepare("INSERT INTO tauron_readings (site, ts, consumed) VALUES ('default', ?, 20)")
        .bind(`2026-11-${d}T12:00:00`)
        .run();
    }
    await db
      .prepare("INSERT INTO tauron_readings (site, ts, consumed) VALUES ('default', '2026-12-01T12:00:00', 20)")
      .run();
    await db
      .prepare("INSERT INTO tauron_readings (site, ts, consumed) VALUES ('default', '2026-12-02T12:00:00', 20)")
      .run();
    await db
      .prepare("INSERT INTO tauron_readings (site, ts, consumed) VALUES ('default', '2026-12-03T15:00:00', 4.8)")
      .run();
    for (let h = 0; h < 10; h++) {
      await db
        .prepare("INSERT INTO tauron_readings (site, ts, consumed) VALUES ('default', ?, 3.12)")
        .bind(`2026-12-03T${String(h).padStart(2, "0")}:00:00`)
        .run();
    }

    const sentPayloads: Array<{ chat_id: number; text: string }> = [];
    const fetchMock: typeof fetch = async (_input, init) => {
      if (init?.body) {
        sentPayloads.push(JSON.parse(String(init.body)) as { chat_id: number; text: string });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const env = {
      DB: db,
      TELEGRAM_BOT_TOKEN: "test-token",
      TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    } as Env;

    const first = await runScheduledAlerts(env, nowMs, { fetchImpl: fetchMock });
    expect(first.sent).toBe(1);
    expect(sentPayloads[0]?.text).toContain("36.0 кВт·ч");
    expect(sentPayloads[0]?.text).toContain("+80%");
    expect(sentPayloads[0]?.text).toContain("4.8 кВт·ч/ч");

    // Дедуплицируется по дате
    const second = await runScheduledAlerts(env, nowMs + 30 * 60 * 1000, { fetchImpl: fetchMock });
    expect(second.sent).toBe(0);
  });
});
