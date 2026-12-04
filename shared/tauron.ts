// Реальные ставки G11 brutto (VAT 23%) по фактуре Tauron E/TM3/BN832639/0005/26:
// Переменная часть: 0.45180 + 0.24640 + 0.03320 + 0.00730 + 0.00300 = 0.74170 netto -> 0.9123 brutto zł/kWh
// Постоянная часть: 25.61 + 24.05 + 2.28 + 10.86 = 62.80 netto -> 77.25 brutto zł/мес
export const TAURON_G11_VAR_PLN = 0.9123;
export const TAURON_G11_FIXED_MONTHLY_PLN = 77.25;

export function daysInYearMonth(ym: string): number {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return 30;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function estimateTauronCostPln(
  kwh: number,
  days: number,
  daysInPeriodMonth = 30,
  varPerKwh = TAURON_G11_VAR_PLN,
  fixedMonthly = TAURON_G11_FIXED_MONTHLY_PLN,
): number {
  const fixedShare = (fixedMonthly * days) / Math.max(1, daysInPeriodMonth);
  return Math.round((kwh * varPerKwh + fixedShare) * 100) / 100;
}

export interface TauronReadingInput {
  ts: string;
  consumed: number | null;
  produced: number | null;
  consumedNet: number | null;
  producedNet: number | null;
}

export interface TauronIngestPayload {
  site: string;
  rows: TauronReadingInput[];
}

export interface TauronHourlyPoint {
  hour: string; // HH:00
  consumed: number;
  produced: number;
  prevYearConsumed?: number | null;
}

export interface TauronDailyPoint {
  date: string; // YYYY-MM-DD
  consumed: number;
  produced: number;
  avgTempC?: number | null;
  prevYearConsumed?: number | null;
}

export interface TauronMonthlyPoint {
  ym: string; // YYYY-MM
  consumed: number;
  produced: number;
  prevYearConsumed?: number | null;
}

export interface TauronBillingCycle {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  consumed: number;
  estimatedPln: number;
  projectedKwh: number;
  projectedPln: number;
  daysElapsed: number;
  daysTotal: number;
}

export interface TauronTempCorrelation {
  sampleDays: number;
  slopeKwhPerDegC: number | null;
  coldAvgKwh: number | null;
  mildAvgKwh: number | null;
  avgTempC: number | null;
}

export interface TauronYoyComparison {
  prevYm: string;
  prevConsumed: number;
  currentConsumed: number;
  diffPct: number | null;
}

export interface TauronSummaryDTO {
  site: string;
  latestDate: string | null;
  latestDayConsumed: number;
  latestDayProduced: number;
  latestDayHours: TauronHourlyPoint[];
  last7DaysConsumed: number;
  last7DaysProduced: number;
  recentAvgDailyKwh: number;
  monthForecastKwh: number;
  monthForecastPln: number;
  yoy: TauronYoyComparison | null;
  billingCycle: TauronBillingCycle | null;
  tempCorrelation: TauronTempCorrelation | null;
  dailySeries: TauronDailyPoint[]; // до 14 последних дней по возрастанию даты
  monthlySeries: TauronMonthlyPoint[]; // до 13 последних месяцев по возрастанию
  currentMonthConsumed: number;
  currentMonthProduced: number;
  prevMonthConsumed: number;
  prevMonthProduced: number;
  totalRows: number;
  firstTs: string | null;
  lastTs: string | null;
}

export function computeTempCorrelation(
  dailySeries: TauronDailyPoint[],
): TauronTempCorrelation | null {
  const pts = dailySeries.filter(
    (d): d is TauronDailyPoint & { avgTempC: number } =>
      typeof d.avgTempC === "number" && Number.isFinite(d.avgTempC) && d.consumed > 0,
  );
  if (pts.length < 4) return null;

  const avgT = pts.reduce((s, p) => s + p.avgTempC, 0) / pts.length;
  const avgK = pts.reduce((s, p) => s + p.consumed, 0) / pts.length;

  let num = 0;
  let den = 0;
  for (const p of pts) {
    const dt = p.avgTempC - avgT;
    num += dt * (p.consumed - avgK);
    den += dt * dt;
  }
  const slopeKwhPerDegC = den > 0.5 ? Math.round((num / den) * 100) / 100 : null;

  const cold = pts.filter((p) => p.avgTempC < 2);
  const mild = pts.filter((p) => p.avgTempC >= 2);
  const coldAvgKwh =
    cold.length > 0 ? Math.round((cold.reduce((s, p) => s + p.consumed, 0) / cold.length) * 10) / 10 : null;
  const mildAvgKwh =
    mild.length > 0 ? Math.round((mild.reduce((s, p) => s + p.consumed, 0) / mild.length) * 10) / 10 : null;

  return {
    sampleDays: pts.length,
    slopeKwhPerDegC,
    coldAvgKwh,
    mildAvgKwh,
    avgTempC: Math.round(avgT * 10) / 10,
  };
}

/**
 * 2-месячный расчётный цикл Tauron по фактуре клиента (например 20.07–19.09, 20.09–19.11, 20.11–19.01):
 * начинается 20-го числа нечётного месяца и заканчивается 19-го числа через 2 месяца.
 */
export function computeBillingCycleDates(isoDate: string): {
  from: string;
  to: string;
  daysElapsed: number;
  daysTotal: number;
} {
  const [yStr, mStr, dStr] = isoDate.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return { from: isoDate, to: isoDate, daysElapsed: 1, daysTotal: 60 };
  }

  // Начало текущего 2-месячного цикла: 20-е число нечётного месяца
  let startY = y;
  let startM: number;
  if (m % 2 === 1) {
    if (d >= 20) {
      startM = m;
    } else {
      startM = m - 2;
      if (startM <= 0) {
        startM += 12;
        startY -= 1;
      }
    }
  } else {
    startM = m - 1;
  }

  let endY = startY;
  let endM = startM + 2;
  if (endM > 12) {
    endM -= 12;
    endY += 1;
  }

  const from = `${startY}-${String(startM).padStart(2, "0")}-20`;
  const to = `${endY}-${String(endM).padStart(2, "0")}-19`;
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  const curMs = Date.parse(`${isoDate}T00:00:00Z`);
  const daysTotal = Math.max(1, Math.round((toMs - fromMs) / 86_400_000) + 1);
  const daysElapsed = Math.max(1, Math.min(daysTotal, Math.round((curMs - fromMs) / 86_400_000) + 1));

  return { from, to, daysElapsed, daysTotal };
}

export interface TauronMorningReport {
  yesterday: { date: string; consumed: number; produced: number } | null;
  month: { ym: string; consumed: number; produced: number } | null;
}

function asFiniteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100_000) {
    return Math.round(v * 10000) / 10000;
  }
  if (typeof v === "string") {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0 && n <= 100_000) {
      return Math.round(n * 10000) / 10000;
    }
  }
  return null;
}

function normalizeTs(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim().replace(" ", "T");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?/.test(trimmed)) return null;
  return trimmed.slice(0, 19).length === 16 ? `${trimmed.slice(0, 16)}:00` : trimmed.slice(0, 19);
}

export function normalizeTauronIngest(raw: unknown): TauronIngestPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const siteRaw = typeof obj.site === "string" ? obj.site.trim() : "";
  const site = (siteRaw || "default").slice(0, 64);

  if (!Array.isArray(obj.rows) || obj.rows.length === 0 || obj.rows.length > 1000) {
    return null;
  }

  const rows: TauronReadingInput[] = [];
  for (const item of obj.rows) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const ts = normalizeTs(r.ts);
    if (!ts) continue;
    rows.push({
      ts,
      consumed: asFiniteNum(r.consumed),
      produced: asFiniteNum(r.produced),
      consumedNet: asFiniteNum(r.consumedNet ?? r.consumed_net),
      producedNet: asFiniteNum(r.producedNet ?? r.produced_net),
    });
  }

  if (rows.length === 0) return null;
  return { site, rows };
}
