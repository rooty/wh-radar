import { describe, expect, it } from "vitest";
import { createApp } from "../index";
import { getTauronMorningReportForBot } from "../services/tauron";
import { createTestD1 } from "../test/mockD1";
import type { Env } from "../env";

function makeEnv(db: D1Database): Env {
  return {
    DB: db,
    TELEGRAM_BOT_USERNAME: "wh_radar_bot",
    CRON_SECRET: "test-cron-secret",
    SESSION_SECRET: "test-session-secret",
  } as Env;
}

describe("energy routes (Tauron)", () => {
  it("requires auth on POST /api/energy and computes daily, 7d, and monthly aggregates", async () => {
    const db = createTestD1();
    const app = createApp({ rateLimit: { disabled: true } });
    const env = makeEnv(db);

    const rows = [
      { ts: "2026-11-30T10:00:00", consumed: 2.5, produced: 0 },
      // 2026-12-01 — вторник: 00:00 off-peak, 10:00 peak
      { ts: "2026-12-01T00:00:00", consumed: 0.6, produced: 0 },
      { ts: "2026-12-01T10:00:00", consumed: 0.9, produced: 0 },
    ];

    const unauth = await app.request(
      "/api/energy",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      },
      env,
    );
    expect(unauth.status).toBe(401);

    const postRes = await app.request(
      "/api/energy",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Cron-Secret": "test-cron-secret",
        },
        body: JSON.stringify({ site: "default", rows }),
      },
      env,
    );
    expect(postRes.status).toBe(200);
    expect(await postRes.json()).toEqual({ ok: true, site: "default", upserted: 3 });

    const getRes = await app.request("/api/energy", undefined, env);
    expect(getRes.status).toBe(200);
    const summary = (await getRes.json()) as {
      latestDate: string;
      latestDayConsumed: number;
      last7DaysConsumed: number;
      currentMonthConsumed: number;
      prevMonthConsumed: number;
      monthlySeries: Array<{ ym: string; consumed: number }>;
      totalRows: number;
      latestDayHours: Array<{ hour: string; consumed: number }>;
    };

    expect(summary.latestDate).toBe("2026-12-01");
    expect(summary.latestDayConsumed).toBe(1.5);
    expect(summary.last7DaysConsumed).toBe(4);
    expect(summary.currentMonthConsumed).toBe(1.5);
    expect(summary.prevMonthConsumed).toBe(2.5);
    expect(summary.monthlySeries).toEqual([
      { ym: "2026-11", consumed: 2.5, produced: 0 },
      { ym: "2026-12", consumed: 1.5, produced: 0 },
    ]);
    expect(summary.totalRows).toBe(3);
    expect(summary.latestDayHours).toEqual([
      { hour: "00:00", consumed: 0.6, produced: 0 },
      { hour: "10:00", consumed: 0.9, produced: 0 },
    ]);

    const morningWithYesterday = await getTauronMorningReportForBot(db, "2026-12-02");
    expect(morningWithYesterday).toEqual({
      yesterday: { date: "2026-12-01", consumed: 1.5, produced: 0 },
      month: { ym: "2026-12", consumed: 1.5, produced: 0 },
    });

    const morningWithoutYesterday = await getTauronMorningReportForBot(db, "2026-12-04");
    expect(morningWithoutYesterday).toEqual({
      yesterday: null,
      month: { ym: "2026-12", consumed: 1.5, produced: 0 },
    });
  });

  it("computes forecast, billingCycle, yoy and outdoor daily avgTempC", async () => {
    const db = createTestD1();
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.open-meteo.com")) {
        return new Response(
          JSON.stringify({
            daily: {
              time: ["2026-11-30", "2026-12-01"],
              temperature_2m_mean: [-2.4, 1.8],
            },
          }),
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    };

    const app = createApp({ rateLimit: { disabled: true }, weather: { fetchImpl: mockFetch } });
    const env = makeEnv(db);

    const rows = [
      { ts: "2025-12-01T10:00:00", consumed: 20, produced: 0 },
      { ts: "2026-11-30T10:00:00", consumed: 25, produced: 0 },
      { ts: "2026-12-01T10:00:00", consumed: 30, produced: 0 },
    ];
    await app.request(
      "/api/energy",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Cron-Secret": "test-cron-secret" },
        body: JSON.stringify({ rows }),
      },
      env,
    );

    const res = await app.request("/api/energy?lat=50.88&lon=19.25", undefined, env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      monthForecastKwh: number;
      billingCycle: { from: string; to: string; consumed: number; projectedKwh: number; projectedPln: number } | null;
      yoy: { prevYm: string; prevConsumed: number; currentConsumed: number; diffPct: number | null } | null;
      dailySeries: Array<{ date: string; avgTempC?: number | null; prevYearConsumed?: number | null }>;
      latestDayHours: Array<{ hour: string; consumed: number; prevYearConsumed?: number | null }>;
      monthlySeries: Array<{ ym: string; consumed: number; prevYearConsumed?: number | null }>;
      tariffAnalysis?: {
        currentTariff: string;
        thresholds: { g12BreakevenPct: number; g12wBreakevenPct: number };
        monthly: Array<{ ym: string; bestTariff: string; g11Pln: number; g12Pln: number; g12wPln: number }>;
      } | null;
    };

    expect(data.monthForecastKwh).toBeGreaterThan(0);
    expect(data.billingCycle?.from).toBe("2026-11-20");
    expect(data.billingCycle?.to).toBe("2027-01-19");
    expect(data.billingCycle?.consumed).toBe(55);
    expect(data.billingCycle?.projectedKwh).toBeGreaterThan(55);
    expect(data.billingCycle?.projectedPln).toBeGreaterThan(150);
    expect(data.yoy).toEqual({
      prevYm: "2025-12",
      prevConsumed: 20,
      currentConsumed: 30,
      diffPct: 50,
    });
    expect(data.dailySeries.find((d) => d.date === "2026-12-01")?.avgTempC).toBe(1.8);
    expect(data.dailySeries.find((d) => d.date === "2026-12-01")?.prevYearConsumed).toBe(20);
    expect(data.latestDayHours.find((h) => h.hour === "10:00")?.prevYearConsumed).toBe(20);
    expect(data.monthlySeries.find((m) => m.ym === "2026-12")?.prevYearConsumed).toBe(20);
    expect(data.tariffAnalysis?.currentTariff).toBe("G11");
    expect(data.tariffAnalysis?.thresholds.g12BreakevenPct).toBeCloseTo(23.0, 0.5);
    expect(data.tariffAnalysis?.monthly.length).toBeGreaterThanOrEqual(2);

    const csvRes = await app.request("/api/energy/export", undefined, env);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("Content-Type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("date,consumed_kwh,produced_kwh");
    expect(csvText).toContain("2026-12-01,30,0");

    const hourlyCsvRes = await app.request("/api/energy/export?granularity=hourly", undefined, env);
    expect(hourlyCsvRes.status).toBe(200);
    const hourlyCsvText = await hourlyCsvRes.text();
    expect(hourlyCsvText).toContain("ts,consumed_kwh,produced_kwh,est_var_pln,est_total_g11_pln");
    expect(hourlyCsvText).toContain("2026-12-01T10:00:00,30,0");
  });
});
