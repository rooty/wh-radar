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
}

export interface TauronDailyPoint {
  date: string; // YYYY-MM-DD
  consumed: number;
  produced: number;
}

export interface TauronMonthlyPoint {
  ym: string; // YYYY-MM
  consumed: number;
  produced: number;
}

export interface TauronSummaryDTO {
  site: string;
  latestDate: string | null;
  latestDayConsumed: number;
  latestDayProduced: number;
  latestDayHours: TauronHourlyPoint[];
  last7DaysConsumed: number;
  last7DaysProduced: number;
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
