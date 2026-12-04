import type { TauronIngestPayload, TauronMorningReport, TauronSummaryDTO } from "../../shared/tauron";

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

export async function getTauronSummary(
  db: D1Database,
  site = "default",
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
      dailySeries: [],
      monthlySeries: [],
      currentMonthConsumed: 0,
      currentMonthProduced: 0,
      currentMonthZones: { peakKwh: 0, offPeakKwh: 0 },
      prevMonthConsumed: 0,
      prevMonthProduced: 0,
      totalRows: 0,
      firstTs: null,
      lastTs: null,
    };
  }

  const currentYm = latestDate.slice(0, 7);
  const prevYm = prevYearMonth(currentYm);

  const [hoursRes, monthsRes, zoneRow] = await Promise.all([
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
        `SELECT substr(ts, 1, 7) as ym,
                SUM(COALESCE(consumed, 0)) as consumed,
                SUM(COALESCE(produced, 0)) as produced
         FROM tauron_readings
         WHERE site = ?
         GROUP BY ym
         ORDER BY ym DESC
         LIMIT 13`,
      )
      .bind(site)
      .all<MonthRow>(),
    db
      .prepare(
        `SELECT
           SUM(CASE
             WHEN strftime('%w', substr(ts, 1, 10)) IN ('0', '6')
               OR CAST(substr(ts, 12, 2) AS INTEGER) IN (0, 1, 2, 3, 4, 5, 13, 14, 22, 23)
             THEN COALESCE(consumed, 0) ELSE 0 END) as off_peak,
           SUM(CASE
             WHEN strftime('%w', substr(ts, 1, 10)) NOT IN ('0', '6')
               AND CAST(substr(ts, 12, 2) AS INTEGER) NOT IN (0, 1, 2, 3, 4, 5, 13, 14, 22, 23)
             THEN COALESCE(consumed, 0) ELSE 0 END) as peak
         FROM tauron_readings
         WHERE site = ? AND substr(ts, 1, 7) = ?`,
      )
      .bind(site, currentYm)
      .first<{ off_peak: number | null; peak: number | null }>(),
  ]);

  const last7 = dailyDesc.slice(0, 7);
  const last7DaysConsumed = roundKwh(last7.reduce((acc, d) => acc + (d.consumed ?? 0), 0));
  const last7DaysProduced = roundKwh(last7.reduce((acc, d) => acc + (d.produced ?? 0), 0));

  const monthsDesc = monthsRes.results ?? [];
  const monthMap = new Map<string, MonthRow>();
  for (const m of monthsDesc) {
    monthMap.set(m.ym, m);
  }

  return {
    site,
    latestDate,
    latestDayConsumed: roundKwh(latestDay?.consumed),
    latestDayProduced: roundKwh(latestDay?.produced),
    latestDayHours: (hoursRes.results ?? []).map((h) => ({
      hour: h.hh,
      consumed: roundKwh(h.consumed),
      produced: roundKwh(h.produced),
    })),
    last7DaysConsumed,
    last7DaysProduced,
    dailySeries: dailyDesc
      .slice()
      .reverse()
      .map((d) => ({
        date: d.day,
        consumed: roundKwh(d.consumed),
        produced: roundKwh(d.produced),
      })),
    monthlySeries: monthsDesc
      .slice()
      .reverse()
      .map((m) => ({
        ym: m.ym,
        consumed: roundKwh(m.consumed),
        produced: roundKwh(m.produced),
      })),
    currentMonthConsumed: roundKwh(monthMap.get(currentYm)?.consumed),
    currentMonthProduced: roundKwh(monthMap.get(currentYm)?.produced),
    currentMonthZones: {
      peakKwh: roundKwh(zoneRow?.peak),
      offPeakKwh: roundKwh(zoneRow?.off_peak),
    },
    prevMonthConsumed: roundKwh(monthMap.get(prevYm)?.consumed),
    prevMonthProduced: roundKwh(monthMap.get(prevYm)?.produced),
    totalRows: totals?.total_rows ?? 0,
    firstTs: totals?.first_ts ?? null,
    lastTs: totals?.last_ts ?? null,
  };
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
