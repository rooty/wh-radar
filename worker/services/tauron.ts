import {
  computeBillingCycleDates,
  computeTempCorrelation,
  daysInYearMonth,
  estimateTauronCostPln,
  evaluateTauronTariffAnalysis,
  TAURON_G11_FIXED_MONTHLY_PLN,
  TAURON_G11_VAR_PLN,
  type TauronIngestPayload,
  type TauronMorningReport,
  type TauronSummaryDTO,
  type TauronTariffAnalysis,
} from "../../shared/tauron";

interface TotalRow {
  total_rows: number;
  first_ts: string | null;
  last_ts: string | null;
}

interface DailyRow {
  day: string;
  consumed: number | null;
  produced: number | null;
}

interface HourRow {
  hh: string;
  consumed: number | null;
  produced: number | null;
}

interface MonthRow {
  ym: string;
  consumed: number | null;
  produced: number | null;
  day_cnt?: number;
}

interface TariffMonthRow {
  ym: string;
  day_cnt: number;
  total_kwh: number | null;
  g12_off_kwh: number | null;
  g12w_off_kwh: number | null;
}

export async function getTauronTariffAnalysis(
  db: D1Database,
  site = "default",
): Promise<TauronTariffAnalysis | null> {
  const res = await db
    .prepare(
      `SELECT substr(ts, 1, 7) AS ym,
              COUNT(DISTINCT substr(ts, 1, 10)) AS day_cnt,
              SUM(COALESCE(consumed, 0)) AS total_kwh,
              SUM(CASE
                WHEN CAST(substr(ts, 12, 2) AS INTEGER) IN (22, 23, 0, 1, 2, 3, 4, 5, 13, 14)
                THEN COALESCE(consumed, 0) ELSE 0
              END) AS g12_off_kwh,
              SUM(CASE
                WHEN CAST(strftime('%w', substr(ts, 1, 10)) AS INTEGER) IN (0, 6)
                  OR substr(ts, 6, 5) IN ('01-01','01-06','05-01','05-03','08-15','11-01','11-11','12-25','12-26')
                  OR CAST(substr(ts, 12, 2) AS INTEGER) IN (22, 23, 0, 1, 2, 3, 4, 5, 13, 14)
                THEN COALESCE(consumed, 0) ELSE 0
              END) AS g12w_off_kwh
       FROM tauron_readings
       WHERE site = ?
       GROUP BY ym
       ORDER BY ym ASC`,
    )
    .bind(site)
    .all<TariffMonthRow>();

  const rows = (res.results ?? []).map((r) => ({
    ym: r.ym,
    dayCnt: r.day_cnt ?? 0,
    totalKwh: r.total_kwh ?? 0,
    g12OffPeakKwh: r.g12_off_kwh ?? 0,
    g12wOffPeakKwh: r.g12w_off_kwh ?? 0,
    isPartialMonth: (r.day_cnt ?? 0) < Math.max(1, daysInYearMonth(r.ym) - 2),
  }));

  return evaluateTauronTariffAnalysis(rows);
}

function roundKwh(val: number | null | undefined): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

function prevYearMonth(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return ym;
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}

export async function upsertTauronReadings(
  db: D1Database,
  payload: TauronIngestPayload,
): Promise<number> {
  // Бьём на чанки по 100 выражений, чтобы не упереться в лимиты D1 batch
  const CHUNK_SIZE = 100;
  for (let i = 0; i < payload.rows.length; i += CHUNK_SIZE) {
    const chunk = payload.rows.slice(i, i + CHUNK_SIZE);
    await db.batch(
      chunk.map((row) =>
        db
          .prepare(
            `INSERT INTO tauron_readings (
               site, ts, consumed, produced, consumed_net, produced_net, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, unixepoch())
             ON CONFLICT(site, ts) DO UPDATE SET
               consumed = excluded.consumed,
               produced = excluded.produced,
               consumed_net = excluded.consumed_net,
               produced_net = excluded.produced_net,
               updated_at = unixepoch()`,
          )
          .bind(
            payload.site,
            row.ts,
            row.consumed,
            row.produced,
            row.consumedNet,
            row.producedNet,
          ),
      ),
    );
  }
  return payload.rows.length;
}

export async function fetchDailyMeanTemps(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const rLat = Math.round(lat * 10) / 10;
  const rLon = Math.round(lon * 10) / 10;
  const cacheUrl = `https://cache.wh-radar.internal/tauron-temps?lat=${rLat}&lon=${rLon}`;

  try {
    const cache = typeof caches !== "undefined" ? caches.default : null;
    if (cache) {
      const hit = await cache.match(cacheUrl);
      if (hit) {
        const cachedObj = (await hit.json()) as Record<string, number>;
        for (const [k, v] of Object.entries(cachedObj)) out.set(k, v);
        return out;
      }
    }

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=temperature_2m_mean&past_days=14&forecast_days=1&timezone=auto`;
    const res = await fetchImpl(url);
    if (!res.ok) return out;
    const json = (await res.json()) as {
      daily?: { time?: string[]; temperature_2m_mean?: Array<number | null> };
    };
    const times = json.daily?.time ?? [];
    const temps = json.daily?.temperature_2m_mean ?? [];
    const record: Record<string, number> = {};
    for (let i = 0; i < times.length; i++) {
      const d = times[i];
      const t = temps[i];
      if (d && typeof t === "number" && Number.isFinite(t)) {
        const rounded = Math.round(t * 10) / 10;
        out.set(d, rounded);
        record[d] = rounded;
      }
    }
    if (cache && Object.keys(record).length > 0) {
      await cache.put(
        cacheUrl,
        new Response(JSON.stringify(record), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
          },
        }),
      );
    }
  } catch {
    // Open-Meteo недоступен — возвращаем без температур
  }
  return out;
}

export async function getTauronSummary(
  db: D1Database,
  site = "default",
  dailyTemps?: Map<string, number>,
): Promise<TauronSummaryDTO> {
  const [totals, dailyRes] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) as total_rows, MIN(ts) as first_ts, MAX(ts) as last_ts
         FROM tauron_readings
         WHERE site = ?`,
      )
      .bind(site)
      .first<TotalRow>(),
    db
      .prepare(
        `SELECT substr(ts, 1, 10) as day,
                SUM(COALESCE(consumed, 0)) as consumed,
                SUM(COALESCE(produced, 0)) as produced
         FROM tauron_readings
         WHERE site = ?
         GROUP BY day
         ORDER BY day DESC
         LIMIT 14`,
      )
      .bind(site)
      .all<DailyRow>(),
  ]);

  const dailyDesc = dailyRes.results ?? [];
  const latestDay = dailyDesc[0] ?? null;
  const latestDate = latestDay?.day ?? null;

  if (!latestDate) {
    return {
      site,
      latestDate: null,
      latestDayConsumed: 0,
      latestDayProduced: 0,
      latestDayHours: [],
      last7DaysConsumed: 0,
      last7DaysProduced: 0,
      recentAvgDailyKwh: 0,
      monthForecastKwh: 0,
      monthForecastPln: 0,
      yoy: null,
      billingCycle: null,
      tempCorrelation: null,
      tariffAnalysis: null,
      dailySeries: [],
      monthlySeries: [],
      currentMonthConsumed: 0,
      currentMonthProduced: 0,
      prevMonthConsumed: 0,
      prevMonthProduced: 0,
      totalRows: 0,
      firstTs: null,
      lastTs: null,
    };
  }

  const currentYm = latestDate.slice(0, 7);
  const prevYm = prevYearMonth(currentYm);
  const prevYearYm = `${Number(currentYm.slice(0, 4)) - 1}-${currentYm.slice(5, 7)}`;
  const prevYearFrom = `${prevYearYm}-01`;
  const prevYearTo = `${prevYearYm}-${latestDate.slice(8, 10)}`;
  const prevYearLatestDate = `${Number(latestDate.slice(0, 4)) - 1}${latestDate.slice(4)}`;
  const prevDailyDates = dailyDesc.map((d) => `${Number(d.day.slice(0, 4)) - 1}${d.day.slice(4)}`);
  const dailyPlaceholders = prevDailyDates.map(() => "?").join(", ");
  const cycle = computeBillingCycleDates(latestDate);

  const [hoursRes, prevHoursRes, prevDailyRes, monthsRes, yoyRow, cycleRow, tariffAnalysis] =
    await Promise.all([
      db
        .prepare(
          `SELECT substr(ts, 12, 5) as hh,
                  COALESCE(consumed, 0) as consumed,
                  COALESCE(produced, 0) as produced
           FROM tauron_readings
           WHERE site = ? AND substr(ts, 1, 10) = ?
           ORDER BY ts ASC`,
        )
        .bind(site, latestDate)
        .all<HourRow>(),
      db
        .prepare(
          `SELECT substr(ts, 12, 5) as hh,
                  COALESCE(consumed, 0) as consumed,
                  COALESCE(produced, 0) as produced
           FROM tauron_readings
           WHERE site = ? AND substr(ts, 1, 10) = ?`,
        )
        .bind(site, prevYearLatestDate)
        .all<HourRow>(),
      prevDailyDates.length > 0
        ? db
            .prepare(
              `SELECT substr(ts, 1, 10) as day,
                      SUM(COALESCE(consumed, 0)) as consumed,
                      SUM(COALESCE(produced, 0)) as produced
               FROM tauron_readings
               WHERE site = ? AND substr(ts, 1, 10) IN (${dailyPlaceholders})
               GROUP BY day`,
            )
            .bind(site, ...prevDailyDates)
            .all<DailyRow>()
        : Promise.resolve({ results: [] as DailyRow[] }),
      db
        .prepare(
          `SELECT substr(ts, 1, 7) as ym,
                  SUM(COALESCE(consumed, 0)) as consumed,
                  SUM(COALESCE(produced, 0)) as produced,
                  COUNT(DISTINCT substr(ts, 1, 10)) as day_cnt
           FROM tauron_readings
           WHERE site = ?
           GROUP BY ym
           ORDER BY ym DESC
           LIMIT 26`,
        )
        .bind(site)
        .all<MonthRow>(),
      db
        .prepare(
          `SELECT SUM(COALESCE(consumed, 0)) as consumed, COUNT(*) as cnt
           FROM tauron_readings
           WHERE site = ? AND substr(ts, 1, 10) BETWEEN ? AND ?`,
        )
        .bind(site, prevYearFrom, prevYearTo)
        .first<{ consumed: number | null; cnt: number }>(),
      db
        .prepare(
          `SELECT SUM(COALESCE(consumed, 0)) as consumed
           FROM tauron_readings
           WHERE site = ? AND substr(ts, 1, 10) BETWEEN ? AND ?`,
        )
        .bind(site, cycle.from, cycle.to)
        .first<{ consumed: number | null }>(),
      getTauronTariffAnalysis(db, site),
    ]);

  const last7 = dailyDesc.slice(0, 7);
  const last7DaysConsumed = roundKwh(last7.reduce((acc, d) => acc + (d.consumed ?? 0), 0));
  const last7DaysProduced = roundKwh(last7.reduce((acc, d) => acc + (d.produced ?? 0), 0));
  const recentAvgDailyKwh =
    last7.length > 0 ? Math.round((last7DaysConsumed / last7.length) * 100) / 100 : 0;

  const monthsDesc = monthsRes.results ?? [];
  const monthMap = new Map<string, MonthRow>();
  for (const m of monthsDesc) {
    monthMap.set(m.ym, m);
  }

  const currentMonthConsumed = roundKwh(monthMap.get(currentYm)?.consumed);
  const daysElapsedInMonth = Math.max(1, Number(latestDate.slice(8, 10)) || 1);
  const [yNum, mNum] = currentYm.split("-").map(Number);
  const daysTotalInMonth =
    Number.isFinite(yNum) && Number.isFinite(mNum)
      ? new Date(Date.UTC(yNum!, mNum!, 0)).getUTCDate()
      : 30;
  const remainingDays = Math.max(0, daysTotalInMonth - daysElapsedInMonth);
  const monthForecastKwh = roundKwh(currentMonthConsumed + recentAvgDailyKwh * remainingDays);
  const monthForecastPln = estimateTauronCostPln(monthForecastKwh, 1, 1);

  const prevYearSameDays = yoyRow && yoyRow.cnt > 0 ? roundKwh(yoyRow.consumed) : null;
  const yoy =
    prevYearSameDays !== null
      ? {
          prevYm: prevYearYm,
          prevConsumed: prevYearSameDays,
          currentConsumed: currentMonthConsumed,
          diffPct:
            prevYearSameDays > 0
              ? Math.round(((currentMonthConsumed - prevYearSameDays) / prevYearSameDays) * 100)
              : null,
        }
      : null;

  const cycleConsumed = roundKwh(cycleRow?.consumed);
  const remainingCycleDays = Math.max(0, cycle.daysTotal - cycle.daysElapsed);
  const projectedKwh = roundKwh(cycleConsumed + recentAvgDailyKwh * remainingCycleDays);
  const billingCycle = {
    from: cycle.from,
    to: cycle.to,
    consumed: cycleConsumed,
    estimatedPln: estimateTauronCostPln(
      cycleConsumed,
      cycle.daysElapsed,
      cycle.daysTotal,
      TAURON_G11_VAR_PLN,
      TAURON_G11_FIXED_MONTHLY_PLN * 2,
    ),
    projectedKwh,
    projectedPln: estimateTauronCostPln(projectedKwh, 2, 1),
    daysElapsed: cycle.daysElapsed,
    daysTotal: cycle.daysTotal,
  };

  const prevHourMap = new Map<string, number>();
  for (const h of prevHoursRes.results ?? []) {
    prevHourMap.set(h.hh, roundKwh(h.consumed));
  }

  const prevDailyMap = new Map<string, number>();
  for (const pd of prevDailyRes.results ?? []) {
    prevDailyMap.set(pd.day, roundKwh(pd.consumed));
  }

  const dailySeries = dailyDesc
    .slice()
    .reverse()
    .map((d) => {
      const prevDate = `${Number(d.day.slice(0, 4)) - 1}${d.day.slice(4)}`;
      const prevConsumed = prevDailyMap.get(prevDate);
      return {
        date: d.day,
        consumed: roundKwh(d.consumed),
        produced: roundKwh(d.produced),
        ...(dailyTemps?.has(d.day) ? { avgTempC: dailyTemps.get(d.day) ?? null } : {}),
        ...(prevConsumed !== undefined ? { prevYearConsumed: prevConsumed } : {}),
      };
    });

  return {
    site,
    latestDate,
    latestDayConsumed: roundKwh(latestDay?.consumed),
    latestDayProduced: roundKwh(latestDay?.produced),
    latestDayHours: (hoursRes.results ?? []).map((h) => ({
      hour: h.hh,
      consumed: roundKwh(h.consumed),
      produced: roundKwh(h.produced),
      ...(prevHourMap.has(h.hh) ? { prevYearConsumed: prevHourMap.get(h.hh) ?? null } : {}),
    })),
    last7DaysConsumed,
    last7DaysProduced,
    recentAvgDailyKwh,
    monthForecastKwh,
    monthForecastPln,
    yoy,
    billingCycle,
    tempCorrelation: computeTempCorrelation(dailySeries),
    tariffAnalysis,
    dailySeries,
    monthlySeries: monthsDesc
      .slice(0, 13)
      .reverse()
      .map((m) => {
        let prevYearConsumed: number | null = null;
        if (m.ym === currentYm && prevYearSameDays !== null) {
          prevYearConsumed = prevYearSameDays;
        } else {
          const prevYmKey = `${Number(m.ym.slice(0, 4)) - 1}${m.ym.slice(4)}`;
          const prevM = monthMap.get(prevYmKey);
          if (prevM && (prevM.day_cnt ?? 0) >= 25) {
            prevYearConsumed = roundKwh(prevM.consumed);
          }
        }
        return {
          ym: m.ym,
          consumed: roundKwh(m.consumed),
          produced: roundKwh(m.produced),
          ...(prevYearConsumed !== null ? { prevYearConsumed } : {}),
        };
      }),
    currentMonthConsumed,
    currentMonthProduced: roundKwh(monthMap.get(currentYm)?.produced),
    prevMonthConsumed: roundKwh(monthMap.get(prevYm)?.consumed),
    prevMonthProduced: roundKwh(monthMap.get(prevYm)?.produced),
    totalRows: totals?.total_rows ?? 0,
    firstTs: totals?.first_ts ?? null,
    lastTs: totals?.last_ts ?? null,
  };
}

export async function buildTauronCsv(
  db: D1Database,
  site = "default",
  limitDays = 60,
  opts: {
    granularity?: "daily" | "hourly";
    varRate?: number;
    fixedMonthly?: number;
  } = {},
): Promise<string> {
  const safeDays = Math.min(365, Math.max(1, limitDays));
  const granularity = opts.granularity === "hourly" ? "hourly" : "daily";
  const varRate =
    typeof opts.varRate === "number" && Number.isFinite(opts.varRate) && opts.varRate >= 0
      ? opts.varRate
      : TAURON_G11_VAR_PLN;
  const fixedMonthly =
    typeof opts.fixedMonthly === "number" &&
    Number.isFinite(opts.fixedMonthly) &&
    opts.fixedMonthly >= 0
      ? opts.fixedMonthly
      : TAURON_G11_FIXED_MONTHLY_PLN;

  if (granularity === "hourly") {
    const rows = await db
      .prepare(
        `SELECT ts, COALESCE(consumed, 0) as consumed, COALESCE(produced, 0) as produced
         FROM tauron_readings
         WHERE site = ?
         ORDER BY ts DESC
         LIMIT ?`,
      )
      .bind(site, safeDays * 24)
      .all<{ ts: string; consumed: number; produced: number }>();

    const fixedPerHour = fixedMonthly / (30 * 24);
    const header = "ts,consumed_kwh,produced_kwh,est_var_pln,est_total_g11_pln";
    const lines = (rows.results ?? []).map((r) => {
      const c = roundKwh(r.consumed);
      const p = roundKwh(r.produced);
      const varPln = Math.round(c * varRate * 100) / 100;
      const totalPln = Math.round((c * varRate + fixedPerHour) * 100) / 100;
      return `${r.ts},${c},${p},${varPln},${totalPln}`;
    });
    return `\uFEFF${[header, ...lines].join("\n")}\n`;
  }

  const rows = await db
    .prepare(
      `SELECT substr(ts, 1, 10) as day,
              SUM(COALESCE(consumed, 0)) as consumed,
              SUM(COALESCE(produced, 0)) as produced
       FROM tauron_readings
       WHERE site = ?
       GROUP BY day
       ORDER BY day DESC
       LIMIT ?`,
    )
    .bind(site, safeDays)
    .all<DailyRow>();

  const header = "date,consumed_kwh,produced_kwh,est_var_pln,est_total_g11_pln";
  const lines = (rows.results ?? []).map((r) => {
    const c = roundKwh(r.consumed);
    const p = roundKwh(r.produced);
    const varPln = Math.round(c * varRate * 100) / 100;
    const totalPln = estimateTauronCostPln(c, 1, 30, varRate, fixedMonthly);
    return `${r.day},${c},${p},${varPln},${totalPln}`;
  });
  return `\uFEFF${[header, ...lines].join("\n")}\n`;
}

function shiftIsoDay(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(ms)) return isoDate;
  return new Date(ms + deltaDays * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

interface AggregateRow {
  consumed: number | null;
  produced: number | null;
  cnt: number;
}

export async function getTauronMorningReportForBot(
  db: D1Database,
  localTodayIso: string,
  site = "default",
): Promise<TauronMorningReport | null> {
  try {
    const yesterdayIso = shiftIsoDay(localTodayIso, -1);
    const currentYm = localTodayIso.slice(0, 7);

    const [yRow, mRow] = await Promise.all([
      db
        .prepare(
          `SELECT SUM(COALESCE(consumed, 0)) as consumed,
                  SUM(COALESCE(produced, 0)) as produced,
                  COUNT(*) as cnt
           FROM tauron_readings
           WHERE site = ? AND substr(ts, 1, 10) = ?`,
        )
        .bind(site, yesterdayIso)
        .first<AggregateRow>(),
      db
        .prepare(
          `SELECT SUM(COALESCE(consumed, 0)) as consumed,
                  SUM(COALESCE(produced, 0)) as produced,
                  COUNT(*) as cnt
           FROM tauron_readings
           WHERE site = ? AND substr(ts, 1, 7) = ?`,
        )
        .bind(site, currentYm)
        .first<AggregateRow>(),
    ]);

    const yesterday =
      yRow && yRow.cnt > 0
        ? { date: yesterdayIso, consumed: roundKwh(yRow.consumed), produced: roundKwh(yRow.produced) }
        : null;
    const month =
      mRow && mRow.cnt > 0
        ? { ym: currentYm, consumed: roundKwh(mRow.consumed), produced: roundKwh(mRow.produced) }
        : null;

    if (!yesterday && !month) return null;
    return { yesterday, month };
  } catch {
    return null;
  }
}
