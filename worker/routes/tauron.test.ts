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
      currentMonthZones: { peakKwh: number; offPeakKwh: number };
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
    expect(summary.currentMonthZones).toEqual({ peakKwh: 0.9, offPeakKwh: 0.6 });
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
});
