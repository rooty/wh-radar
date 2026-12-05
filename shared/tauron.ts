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

export type TauronTariffCode = "G11" | "G12" | "G12w";

export interface TauronTariffRates {
  g11VarPln: number;
  g12PeakPln: number;
  g12OffPeakPln: number;
  g12wPeakPln: number;
  g12wOffPeakPln: number;
  fixedMonthlyPln: number;
}

export interface TauronTariffMonthlyRaw {
  ym: string;
  dayCnt: number;
  totalKwh: number;
  g12OffPeakKwh: number;
  g12wOffPeakKwh: number;
  isPartialMonth: boolean;
}

export interface TauronTariffMonthlyPoint {
  ym: string;
  dayCnt: number;
  totalKwh: number;
  g12OffPeakKwh: number;
  g12wOffPeakKwh: number;
  g12OffPeakPct: number;
  g12wOffPeakPct: number;
  g11Pln: number;
  g12Pln: number;
  g12wPln: number;
  bestTariff: TauronTariffCode;
  bestSavingsVsG11Pln: number;
  isPartialMonth: boolean;
}

export interface TauronTariffAnalysis {
  currentTariff: TauronTariffCode;
  recommendedTariff: TauronTariffCode;
  switchSuggested: boolean;
  boundaryState: "switch_ready" | "near_boundary" | "stay_g11";
  ratesUsed: TauronTariffRates;
  thresholds: {
    g12BreakevenPct: number;
    g12wBreakevenPct: number;
  };
  recentSummary: {
    monthsCount: number;
    totalKwh: number;
    g12OffPeakPct: number;
    g12wOffPeakPct: number;
    g11Pln: number;
    g12Pln: number;
    g12wPln: number;
    bestTariff: TauronTariffCode;
    annualizedSavingsPln: number;
    monthlyAvgSavingsPln: number;
    bestMonthWins: Record<TauronTariffCode, number>;
  };
  monthly: TauronTariffMonthlyPoint[];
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
  tariffAnalysis?: TauronTariffAnalysis | null;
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

// Калибровка G12 / G12w по ставкам Tauron Sprzedaż + Tauron Dystrybucja 2026 (VAT 23%),
// пропорционально текущей переменной ставке G11 в фактуре пользователя:
// G12:  день 1.0101 zł/kWh, ночь/13-15 0.5839 zł/kWh
// G12w: пик 1.1546 zł/kWh, ночь/13-15/выходные и праздники 0.5782 zł/kWh
export function deriveTauronTariffRates(
  g11VarPln = TAURON_G11_VAR_PLN,
  fixedMonthlyPln = TAURON_G11_FIXED_MONTHLY_PLN,
): TauronTariffRates {
  const safeVar = Number.isFinite(g11VarPln) && g11VarPln >= 0 ? g11VarPln : TAURON_G11_VAR_PLN;
  const safeFixed =
    Number.isFinite(fixedMonthlyPln) && fixedMonthlyPln >= 0
      ? fixedMonthlyPln
      : TAURON_G11_FIXED_MONTHLY_PLN;
  const scale = TAURON_G11_VAR_PLN > 0 ? safeVar / TAURON_G11_VAR_PLN : 1;
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  return {
    g11VarPln: r4(safeVar),
    g12PeakPln: r4(1.0101 * scale),
    g12OffPeakPln: r4(0.5839 * scale),
    g12wPeakPln: r4(1.1546 * scale),
    g12wOffPeakPln: r4(0.5782 * scale),
    fixedMonthlyPln: Math.round(safeFixed * 100) / 100,
  };
}

export function computeBreakevenSharePct(
  flatPln: number,
  peakPln: number,
  offPeakPln: number,
): number {
  const denom = peakPln - offPeakPln;
  if (denom <= 0.0001) return 100;
  const pct = ((peakPln - flatPln) / denom) * 100;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}

export function evaluateTauronTariffAnalysis(
  rawMonths: TauronTariffMonthlyRaw[],
  rates: TauronTariffRates = deriveTauronTariffRates(),
  currentTariff: TauronTariffCode = "G11",
): TauronTariffAnalysis | null {
  if (!rawMonths || rawMonths.length === 0) return null;

  const r1 = (v: number) => Math.round(v * 10) / 10;
  const r2 = (v: number) => Math.round(v * 100) / 100;

  const monthly: TauronTariffMonthlyPoint[] = rawMonths
    .filter((m) => m.totalKwh > 0)
    .map((m) => {
      const daysInCal = daysInYearMonth(m.ym);
      const dayFraction = m.isPartialMonth
        ? Math.min(1, Math.max(1, m.dayCnt) / Math.max(1, daysInCal))
        : 1;
      const fixedPart = rates.fixedMonthlyPln * dayFraction;

      const total = Math.max(0, m.totalKwh);
      const g12Off = Math.min(total, Math.max(0, m.g12OffPeakKwh));
      const g12Peak = Math.max(0, total - g12Off);
      const g12wOff = Math.min(total, Math.max(0, m.g12wOffPeakKwh));
      const g12wPeak = Math.max(0, total - g12wOff);

      const g11Pln = r2(total * rates.g11VarPln + fixedPart);
      const g12Pln = r2(g12Peak * rates.g12PeakPln + g12Off * rates.g12OffPeakPln + fixedPart);
      const g12wPln = r2(g12wPeak * rates.g12wPeakPln + g12wOff * rates.g12wOffPeakPln + fixedPart);

      const ranked: Array<{ code: TauronTariffCode; pln: number }> = [
        { code: "G11", pln: g11Pln },
        { code: "G12", pln: g12Pln },
        { code: "G12w", pln: g12wPln },
      ];
      ranked.sort((a, b) => a.pln - b.pln);
      const bestTariff = ranked[0]!.code;
      const bestSavingsVsG11Pln = r2(Math.max(0, g11Pln - ranked[0]!.pln));

      return {
        ym: m.ym,
        dayCnt: m.dayCnt,
        totalKwh: r1(total),
        g12OffPeakKwh: r1(g12Off),
        g12wOffPeakKwh: r1(g12wOff),
        g12OffPeakPct: total > 0 ? r1((g12Off / total) * 100) : 0,
        g12wOffPeakPct: total > 0 ? r1((g12wOff / total) * 100) : 0,
        g11Pln,
        g12Pln,
        g12wPln,
        bestTariff,
        bestSavingsVsG11Pln,
        isPartialMonth: m.isPartialMonth,
      };
    });

  if (monthly.length === 0) return null;

  const fullMonths = monthly.filter((m) => !m.isPartialMonth);
  const evalWindow = (fullMonths.length > 0 ? fullMonths : monthly).slice(-12);

  let sumKwh = 0;
  let sumG12Off = 0;
  let sumG12wOff = 0;
  let sumG11 = 0;
  let sumG12 = 0;
  let sumG12w = 0;
  const bestMonthWins: Record<TauronTariffCode, number> = { G11: 0, G12: 0, G12w: 0 };

  for (const m of evalWindow) {
    sumKwh += m.totalKwh;
    sumG12Off += m.g12OffPeakKwh;
    sumG12wOff += m.g12wOffPeakKwh;
    sumG11 += m.g11Pln;
    sumG12 += m.g12Pln;
    sumG12w += m.g12wPln;
    bestMonthWins[m.bestTariff] += 1;
  }

  const periodRanked: Array<{ code: TauronTariffCode; pln: number }> = [
    { code: "G11", pln: r2(sumG11) },
    { code: "G12", pln: r2(sumG12) },
    { code: "G12w", pln: r2(sumG12w) },
  ];
  periodRanked.sort((a, b) => a.pln - b.pln);
  const bestTariff = periodRanked[0]!.code;
  const monthsCount = evalWindow.length;
  const periodSavingsVsG11 = Math.max(0, sumG11 - periodRanked[0]!.pln);
  const monthlyAvgSavingsPln = r1(periodSavingsVsG11 / Math.max(1, monthsCount));
  const annualizedSavingsPln = Math.round(monthlyAvgSavingsPln * 12);

  const g12BreakevenPct = computeBreakevenSharePct(
    rates.g11VarPln,
    rates.g12PeakPln,
    rates.g12OffPeakPln,
  );
  const g12wBreakevenPct = computeBreakevenSharePct(
    rates.g11VarPln,
    rates.g12wPeakPln,
    rates.g12wOffPeakPln,
  );

  const avgG12Pct = sumKwh > 0 ? r1((sumG12Off / sumKwh) * 100) : 0;
  const avgG12wPct = sumKwh > 0 ? r1((sumG12wOff / sumKwh) * 100) : 0;

  // Граничные условия смены тарифа (2 п.п. гистерезис + экономия ≥ 10 zł/мес):
  const bufferPp = 2;
  const crossedG12 = avgG12Pct >= g12BreakevenPct + bufferPp;
  const crossedG12w = avgG12wPct >= g12wBreakevenPct + bufferPp;
  const nearG12 = Math.abs(avgG12Pct - g12BreakevenPct) <= bufferPp;
  const nearG12w = Math.abs(avgG12wPct - g12wBreakevenPct) <= bufferPp;

  const switchSuggested =
    bestTariff !== currentTariff &&
    monthlyAvgSavingsPln >= 10 &&
    ((bestTariff === "G12" && crossedG12) || (bestTariff === "G12w" && crossedG12w));

  const boundaryState: "switch_ready" | "near_boundary" | "stay_g11" = switchSuggested
    ? "switch_ready"
    : nearG12 || nearG12w || (bestTariff !== currentTariff && monthlyAvgSavingsPln < 10)
      ? "near_boundary"
      : "stay_g11";

  return {
    currentTariff,
    recommendedTariff: switchSuggested ? bestTariff : currentTariff,
    switchSuggested,
    boundaryState,
    ratesUsed: rates,
    thresholds: {
      g12BreakevenPct,
      g12wBreakevenPct,
    },
    recentSummary: {
      monthsCount,
      totalKwh: r1(sumKwh),
      g12OffPeakPct: avgG12Pct,
      g12wOffPeakPct: avgG12wPct,
      g11Pln: r2(sumG11),
      g12Pln: r2(sumG12),
      g12wPln: r2(sumG12w),
      bestTariff,
      annualizedSavingsPln,
      monthlyAvgSavingsPln,
      bestMonthWins,
    },
    monthly,
  };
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
