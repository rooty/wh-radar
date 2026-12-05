import { Calendar, Download, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  daysInYearMonth,
  deriveTauronTariffRates,
  estimateTauronCostPln,
  evaluateTauronTariffAnalysis,
  TAURON_G11_FIXED_MONTHLY_PLN,
  TAURON_G11_VAR_PLN,
} from "../../shared/tauron";
import { convertTemp } from "../../shared/units";
import type { Units } from "../../shared/weather";
import { useEnergyQuery } from "../hooks/useWeatherQueries";
import { BarChartWithAxes, type BarDatum } from "./BarChartWithAxes";
import { TauronTariffSection } from "./TauronTariffSection";

interface TauronEnergyCardProps {
  lat?: number;
  lon?: number;
  units?: Units;
}

const VAR_RATE_STORAGE_KEY = "wh_radar_g11_var_pln_v1";
const FIXED_RATE_STORAGE_KEY = "wh_radar_g11_fixed_pln_v1";

function formatShortDate(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  return d && m ? `${d}.${m}` : isoDate;
}

function formatMonthLabel(ymOrDate: string): string {
  const [y, m] = ymOrDate.split("-");
  return y && m ? `${m}.${y}` : ymOrDate;
}

function formatFullDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return y && m && d ? `${d}.${m}.${y}` : isoDate;
}

function loadStoredNum(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function parsePositiveNum(raw: string, max: number): number | null {
  const n = Number(raw.replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return n;
}

type EnergyChartMode = "daily" | "monthly";

function formatDeltaStats(cur: number, prev: number | null | undefined, decimals = 1) {
  if (typeof prev !== "number" || !Number.isFinite(prev) || prev <= 0) return null;
  const diff = Math.round((cur - prev) * 10) / 10;
  const pct = Math.round(((cur - prev) / prev) * 100);
  return {
    prevStr: prev.toFixed(decimals),
    diffStr: diff > 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1),
    pctStr: pct > 0 ? `+${pct}%` : `${pct}%`,
    isMore: diff > 0,
    isLess: diff < 0,
  };
}

function summarizeYoYSeries(
  items: Array<{ consumed: number; prevYearConsumed?: number | null }>,
) {
  let curSum = 0;
  let prevSum = 0;
  let count = 0;
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (typeof item.prevYearConsumed === "number" && item.prevYearConsumed > 0) {
      curSum += item.consumed;
      prevSum += item.prevYearConsumed;
      if (firstIdx === -1) firstIdx = i;
      lastIdx = i;
      count += 1;
    }
  }
  if (count === 0 || prevSum <= 0) return null;
  const diff = Math.round((curSum - prevSum) * 10) / 10;
  const pct = Math.round(((curSum - prevSum) / prevSum) * 100);
  return {
    count,
    firstIdx,
    lastIdx,
    curStr: curSum.toFixed(1),
    prevStr: prevSum.toFixed(1),
    diffStr: diff > 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1),
    pctStr: pct > 0 ? `+${pct}%` : `${pct}%`,
    isMore: diff > 0,
    isLess: diff < 0,
  };
}

export function TauronEnergyCard({ lat, lon, units = "metric" }: TauronEnergyCardProps) {
  const { t } = useTranslation();
  const energyQuery = useEnergyQuery(lat, lon);
  const [chartMode, setChartMode] = useState<EnergyChartMode>("daily");
  const [showPrevYear, setShowPrevYear] = useState<boolean>(true);
  const [varInput, setVarInput] = useState<string>(() =>
    loadStoredNum(VAR_RATE_STORAGE_KEY, TAURON_G11_VAR_PLN.toFixed(4)),
  );
  const [fixedInput, setFixedInput] = useState<string>(() =>
    loadStoredNum(FIXED_RATE_STORAGE_KEY, TAURON_G11_FIXED_MONTHLY_PLN.toFixed(2)),
  );

  useEffect(() => {
    try {
      localStorage.setItem(VAR_RATE_STORAGE_KEY, varInput);
      localStorage.setItem(FIXED_RATE_STORAGE_KEY, fixedInput);
    } catch {
      // Ignore storage errors
    }
  }, [varInput, fixedInput]);

  const data = energyQuery.data;
  if (!data || data.totalRows === 0 || !data.latestDate) return null;

  const varRate = parsePositiveNum(varInput, 20);
  const fixedMonthly = parsePositiveNum(fixedInput, 1000);
  const canPrice = varRate !== null && fixedMonthly !== null;

  const latestYm = data.latestDate.slice(0, 7);
  const monthDaysTotal = daysInYearMonth(latestYm);
  const monthDaysElapsed = Math.max(1, Number(data.latestDate.slice(8, 10)) || monthDaysTotal);

  const dayCost = canPrice
    ? estimateTauronCostPln(data.latestDayConsumed, 1, monthDaysTotal, varRate, fixedMonthly)
    : null;
  const weekDaysCount = Math.min(7, data.dailySeries.length || 7);
  const weekCost = canPrice
    ? estimateTauronCostPln(
        data.last7DaysConsumed,
        weekDaysCount,
        monthDaysTotal,
        varRate,
        fixedMonthly,
      )
    : null;
  const currentMonthCost = canPrice
    ? estimateTauronCostPln(
        data.currentMonthConsumed,
        monthDaysElapsed,
        monthDaysTotal,
        varRate,
        fixedMonthly,
      )
    : null;
  const prevMonthCost =
    canPrice && data.prevMonthConsumed > 0
      ? estimateTauronCostPln(data.prevMonthConsumed, 1, 1, varRate, fixedMonthly)
      : null;

  const forecastCost =
    canPrice && data.monthForecastKwh > 0
      ? estimateTauronCostPln(data.monthForecastKwh, 1, 1, varRate, fixedMonthly)
      : data.monthForecastPln;

  const cycleCost =
    canPrice && data.billingCycle
      ? estimateTauronCostPln(
          data.billingCycle.consumed,
          data.billingCycle.daysElapsed,
          data.billingCycle.daysTotal,
          varRate,
          fixedMonthly * 2,
        )
      : data.billingCycle?.estimatedPln ?? 0;

  const cycleForecastCost =
    canPrice && data.billingCycle && data.billingCycle.projectedKwh > 0
      ? estimateTauronCostPln(data.billingCycle.projectedKwh, 2, 1, varRate, fixedMonthly)
      : data.billingCycle?.projectedPln ?? 0;

  const avg7 =
    data.dailySeries.length > 0
      ? Math.round((data.last7DaysConsumed / Math.min(7, data.dailySeries.length)) * 10) / 10
      : 0;
  const hasProduction =
    data.latestDayProduced > 0 || data.last7DaysProduced > 0 || data.currentMonthProduced > 0;
  const unit = t("energy.kwh");
  const tempUnit = units === "imperial" ? "°F" : "°C";

  const latestYearNum = Number(data.latestDate.slice(0, 4));
  const prevYearLabel = Number.isFinite(latestYearNum) ? String(latestYearNum - 1) : "prev";

  const dailyBars: BarDatum[] = data.dailySeries.map((day, idx) => {
    const shortDate = formatShortDate(day.date);
    const est = canPrice
      ? estimateTauronCostPln(day.consumed, 1, daysInYearMonth(day.date.slice(0, 7)), varRate, fixedMonthly)
      : null;
    const tempVal =
      day.avgTempC !== null && day.avgTempC !== undefined
        ? Math.round(convertTemp(day.avgTempC, units) * 10) / 10
        : null;
    const delta = formatDeltaStats(day.consumed, day.prevYearConsumed);
    const prevYr = String((Number(day.date.slice(0, 4)) || latestYearNum) - 1);
    return {
      key: day.date,
      xLabel: shortDate.slice(0, 2),
      showXLabel: idx % 2 === 0 || idx === data.dailySeries.length - 1,
      showXLabelDesktop: true,
      value: day.consumed,
      overlayValue: day.prevYearConsumed ?? null,
      barValueLabel: String(Math.round(day.consumed)),
      overlayValueLabel:
        typeof day.prevYearConsumed === "number" ? String(Math.round(day.prevYearConsumed)) : undefined,
      ...(delta
        ? {
            barDeltaLabel: delta.pctStr,
            barDeltaClass: delta.isMore
              ? "text-amber-500"
              : delta.isLess
                ? "text-emerald-500"
                : "text-[var(--ink-muted)]",
          }
        : {}),
      detailText: `${shortDate}: ${day.consumed.toFixed(2)} ${unit}${
        est !== null ? ` (~${est.toFixed(1)} zł)` : ""
      }${tempVal !== null ? ` · 🌡 ${tempVal}${tempUnit}` : ""}${
        delta
          ? ` · ${t("energy.yoyDeltaPoint", {
              prev: delta.prevStr,
              year: prevYr,
              diff: delta.diffStr,
              unit,
              pct: delta.pctStr,
            })}`
          : ""
      }`,
    };
  });

  const monthlyBars: BarDatum[] = (data.monthlySeries ?? []).map((m, idx, arr) => {
    const label = formatMonthLabel(m.ym);
    const isLatestPartialMonth = m.ym === latestYm;
    const est = canPrice
      ? isLatestPartialMonth
        ? estimateTauronCostPln(m.consumed, monthDaysElapsed, monthDaysTotal, varRate, fixedMonthly)
        : estimateTauronCostPln(m.consumed, 1, 1, varRate, fixedMonthly)
      : null;
    const delta = formatDeltaStats(m.consumed, m.prevYearConsumed);
    const prevYr = String((Number(m.ym.slice(0, 4)) || latestYearNum) - 1);
    const showYrInAxis = idx === 0 || idx === arr.length - 1 || m.ym.endsWith("-01") || m.ym.endsWith("-12");
    return {
      key: m.ym,
      xLabel: showYrInAxis ? `${m.ym.slice(5, 7)}.${m.ym.slice(2, 4)}` : m.ym.slice(5, 7),
      showXLabel: idx % 2 === 0 || idx === arr.length - 1,
      showXLabelDesktop: true,
      value: m.consumed,
      overlayValue: m.prevYearConsumed ?? null,
      barValueLabel: String(Math.round(m.consumed)),
      overlayValueLabel:
        typeof m.prevYearConsumed === "number" ? String(Math.round(m.prevYearConsumed)) : undefined,
      ...(delta
        ? {
            barDeltaLabel: delta.pctStr,
            barDeltaClass: delta.isMore
              ? "text-amber-500"
              : delta.isLess
                ? "text-emerald-500"
                : "text-[var(--ink-muted)]",
          }
        : {}),
      detailText: `${label}: ${m.consumed.toFixed(1)} ${unit}${
        est !== null ? ` (~${Math.round(est)} zł)` : ""
      }${
        delta
          ? ` · ${t("energy.yoyDeltaPoint", {
              prev: delta.prevStr,
              year: prevYr,
              diff: delta.diffStr,
              unit,
              pct: delta.pctStr,
            })}`
          : ""
      }`,
    };
  });

  const hourlyBars: BarDatum[] = data.latestDayHours.map((pt, idx) => {
    const hourNum = Number(pt.hour.slice(0, 2));
    const delta = formatDeltaStats(pt.consumed, pt.prevYearConsumed, 2);
    return {
      key: pt.hour,
      xLabel: pt.hour.slice(0, 2),
      showXLabel:
        (Number.isFinite(hourNum) && hourNum % 3 === 0) || idx === data.latestDayHours.length - 1,
      value: pt.consumed,
      overlayValue: pt.prevYearConsumed ?? null,
      detailText: `${pt.hour}: ${pt.consumed.toFixed(2)} ${unit}${
        delta
          ? ` · ${t("energy.yoyDeltaPoint", {
              prev: delta.prevStr,
              year: prevYearLabel,
              diff: delta.diffStr,
              unit,
              pct: delta.pctStr,
            })}`
          : ""
      }`,
    };
  });

  const dailyYoY = summarizeYoYSeries(data.dailySeries);
  const monthlyYoY = summarizeYoYSeries(data.monthlySeries ?? []);
  const hourlyYoY = summarizeYoYSeries(data.latestDayHours);
  const activeChartYoY = chartMode === "daily" ? dailyYoY : monthlyYoY;

  let activeYoYRange = "";
  if (chartMode === "daily" && dailyYoY && dailyYoY.firstIdx >= 0 && dailyYoY.lastIdx >= 0) {
    const firstDate = data.dailySeries[dailyYoY.firstIdx]!.date;
    const lastDate = data.dailySeries[dailyYoY.lastIdx]!.date;
    activeYoYRange =
      firstDate === lastDate
        ? formatShortDate(firstDate)
        : `${formatShortDate(firstDate)}–${formatShortDate(lastDate)}`;
  } else if (chartMode === "monthly" && monthlyYoY && monthlyYoY.firstIdx >= 0 && monthlyYoY.lastIdx >= 0) {
    const months = data.monthlySeries ?? [];
    const firstYm = months[monthlyYoY.firstIdx]!.ym;
    const lastYm = months[monthlyYoY.lastIdx]!.ym;
    if (monthlyYoY.count === 1 && lastYm === latestYm) {
      activeYoYRange = `01–${formatShortDate(data.latestDate)}`;
    } else if (firstYm === lastYm) {
      activeYoYRange = formatMonthLabel(firstYm);
    } else {
      activeYoYRange = `${formatMonthLabel(firstYm)}–${formatMonthLabel(lastYm)}`;
    }
  }
  const hasPartialHistoryOverlap =
    chartMode === "daily"
      ? Boolean(dailyYoY && dailyYoY.count < dailyBars.length)
      : Boolean(monthlyYoY && monthlyYoY.count < monthlyBars.length);
  const deltaRowLabel = t("energy.yoyDeltaRow", { yr: prevYearLabel.slice(-2) });

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-amber-500" aria-hidden="true" />
          <h2 className="text-base font-semibold">{t("energy.title")}</h2>
          <span className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
            Tauron G11
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs text-[var(--ink-muted)]">
            <input
              type="text"
              inputMode="decimal"
              value={varInput}
              onChange={(e) => setVarInput(e.target.value)}
              aria-label={t("energy.varRate")}
              className="w-12 bg-transparent text-right font-medium text-[var(--ink)] tabular-nums focus:outline-none"
            />
            <span>zł/{unit} +</span>
            <input
              type="text"
              inputMode="decimal"
              value={fixedInput}
              onChange={(e) => setFixedInput(e.target.value)}
              aria-label={t("energy.fixedFee")}
              className="w-11 bg-transparent text-right font-medium text-[var(--ink)] tabular-nums focus:outline-none"
            />
            <span>zł/{t("energy.mo")}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--ink-muted)]">
            <Calendar className="h-3 w-3" aria-hidden="true" />
            <span>{formatShortDate(data.latestDate)}</span>
          </div>
          <div className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-medium text-[var(--ink-muted)]">
            <a
              href={`/api/energy/export?granularity=daily${
                canPrice ? `&var=${varRate}&fixed=${fixedMonthly}` : ""
              }`}
              download
              className="inline-flex items-center gap-1 px-2 py-0.5 transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              {t("energy.exportCsv")}
            </a>
            <span className="h-3.5 w-px bg-[var(--border)]" />
            <a
              href={`/api/energy/export?granularity=hourly${
                canPrice ? `&var=${varRate}&fixed=${fixedMonthly}` : ""
              }`}
              download
              className="px-2 py-0.5 transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              {t("energy.exportCsvHours")}
            </a>
          </div>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
          <dt className="text-xs text-[var(--ink-muted)]">
            {t("energy.lastDay", { date: formatShortDate(data.latestDate) })}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
            {data.latestDayConsumed.toFixed(1)} {unit}
            {dayCost !== null && (
              <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                · ~{dayCost.toFixed(1)} zł
              </span>
            )}
            {hasProduction && (
              <span className="ml-1.5 text-xs font-normal text-emerald-500">
                +{data.latestDayProduced.toFixed(1)}
              </span>
            )}
          </dd>
        </div>

        <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
          <dt className="text-xs text-[var(--ink-muted)]">{t("energy.last7")}</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
            {data.last7DaysConsumed.toFixed(1)} {unit}
            <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
              {weekCost !== null ? `· ~${Math.round(weekCost)} zł` : `· ${avg7.toFixed(1)}/${t("energy.day")}`}
            </span>
          </dd>
        </div>

        <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
          <dt className="flex items-center justify-between gap-1 text-xs text-[var(--ink-muted)]">
            <span>{t("energy.month", { month: formatMonthLabel(data.latestDate) })}</span>
            {data.yoy && data.yoy.diffPct !== null && (
              <span
                title={t("energy.yoyTooltip", {
                  cur: data.yoy.currentConsumed.toFixed(1),
                  prev: data.yoy.prevConsumed.toFixed(1),
                  unit,
                  ym: formatMonthLabel(data.yoy.prevYm),
                })}
                className={`inline-flex cursor-help items-center gap-0.5 text-[11px] font-medium ${
                  data.yoy.diffPct > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {data.yoy.diffPct > 0 ? (
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <TrendingDown className="h-3 w-3" aria-hidden="true" />
                )}
                {t("energy.yoy", {
                  ym: formatMonthLabel(data.yoy.prevYm),
                  diff: data.yoy.diffPct > 0 ? `+${data.yoy.diffPct}%` : `${data.yoy.diffPct}%`,
                })}
              </span>
            )}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
            {data.currentMonthConsumed.toFixed(1)} {unit}
            {currentMonthCost !== null && (
              <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                · ~{Math.round(currentMonthCost)} zł
              </span>
            )}
            {data.prevMonthConsumed > 0 && (
              <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                ·{" "}
                {prevMonthCost !== null
                  ? t("energy.prevMonthCost", { val: Math.round(prevMonthCost) })
                  : t("energy.prevMonth", { val: data.prevMonthConsumed.toFixed(0) })}
              </span>
            )}
          </dd>
          {data.monthForecastKwh > 0 && (
            <p className="mt-1 text-[11px] text-[var(--ink-muted)] tabular-nums">
              {t("energy.forecastMonth", {
                kwh: `${Math.round(data.monthForecastKwh)} ${unit}`,
                pln: Math.round(forecastCost),
              })}
            </p>
          )}
        </div>

        {data.billingCycle && (
          <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
            <dt className="flex items-center justify-between gap-1 text-xs text-[var(--ink-muted)]">
              <span>
                {t("energy.cycleTitle", {
                  from: formatShortDate(data.billingCycle.from),
                  to: formatShortDate(data.billingCycle.to),
                })}
              </span>
              <span className="tabular-nums">
                {t("energy.cycleProgress", {
                  elapsed: data.billingCycle.daysElapsed,
                  total: data.billingCycle.daysTotal,
                })}
              </span>
            </dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">
              {data.billingCycle.consumed.toFixed(1)} {unit}
              <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                · ~{Math.round(cycleCost)} zł
              </span>
            </dd>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(4, Math.round((data.billingCycle.daysElapsed / data.billingCycle.daysTotal) * 100)),
                  )}%`,
                }}
              />
            </div>
            {data.billingCycle.projectedKwh > 0 && (
              <p className="mt-1 text-[11px] text-[var(--ink-muted)] tabular-nums">
                {t("energy.cycleForecast", {
                  kwh: `${Math.round(data.billingCycle.projectedKwh)} ${unit}`,
                  pln: Math.round(cycleForecastCost),
                })}
              </p>
            )}
          </div>
        )}
      </dl>

      {(dailyBars.length > 1 || monthlyBars.length > 1) && (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            {monthlyBars.length > 1 ? (
              <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setChartMode("daily")}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                    chartMode === "daily"
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-2xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {t("energy.tab14d")}
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("monthly")}
                  className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                    chartMode === "monthly"
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-2xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {t("energy.tab12m")}
                </button>
              </div>
            ) : (
              <span />
            )}

            {activeChartYoY && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[var(--ink)]">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--accent)]" />
                  {t("energy.yoyCurLine")}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPrevYear((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-medium transition-colors ${
                    showPrevYear
                      ? "border-sky-500/40 bg-sky-500/12 text-sky-600 dark:text-sky-300"
                      : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-muted)] opacity-75"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-xs bg-sky-400" />
                  {t("energy.yoyPrevLine", { year: prevYearLabel })}
                </button>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-medium tabular-nums ${
                    activeChartYoY.isMore
                      ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                      : activeChartYoY.isLess
                        ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
                        : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                  }`}
                >
                  {activeChartYoY.isMore ? (
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  ) : activeChartYoY.isLess ? (
                    <TrendingDown className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  {activeYoYRange ? `${activeYoYRange}: ` : ""}
                  {activeChartYoY.curStr} vs {activeChartYoY.prevStr} {unit} (
                  {activeChartYoY.diffStr} · {activeChartYoY.pctStr}
                  {activeChartYoY.isMore
                    ? ` ${t("energy.yoyMore")}`
                    : activeChartYoY.isLess
                      ? ` ${t("energy.yoyLess")}`
                      : ""}
                  )
                </span>
              </div>
            )}
          </div>

          {chartMode === "daily" && dailyBars.length > 1 ? (
            <>
              <BarChartWithAxes
                title={t("energy.dailyChart")}
                unit={unit}
                bars={dailyBars}
                heightClass="h-40"
                barColorClass="bg-[var(--accent)]/85 group-hover:bg-[var(--accent)]"
                showOverlay={showPrevYear}
                overlayStyle="grouped"
                deltaRowLabel={deltaRowLabel}
              />
              {hasPartialHistoryOverlap && data.firstTs && (
                <p className="mt-1.5 text-[11px] text-[var(--ink-muted)] opacity-85">
                  {t("energy.yoyHistoryNote", {
                    date: formatFullDate(data.firstTs.slice(0, 10)),
                    year: prevYearLabel,
                  })}
                </p>
              )}
              {data.dailySeries.some((d) => d.avgTempC !== null && d.avgTempC !== undefined) && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                  <span>{t("energy.tempHint")}</span>
                  {data.tempCorrelation &&
                    data.tempCorrelation.slopeKwhPerDegC !== null &&
                    data.tempCorrelation.slopeKwhPerDegC < -0.05 && (
                      <span className="tabular-nums font-medium text-[var(--ink)]">
                        {t("energy.tempSlopeCold", {
                          kwh: Math.abs(data.tempCorrelation.slopeKwhPerDegC).toFixed(1),
                          pln: (
                            Math.abs(data.tempCorrelation.slopeKwhPerDegC) *
                            (varRate ?? TAURON_G11_VAR_PLN)
                          ).toFixed(1),
                        })}
                        {data.tempCorrelation.coldAvgKwh !== null &&
                        data.tempCorrelation.mildAvgKwh !== null
                          ? ` · ${t("energy.tempSlopeSplit", {
                              cold: `${data.tempCorrelation.coldAvgKwh}`,
                              mild: `${data.tempCorrelation.mildAvgKwh}`,
                            })}`
                          : ""}
                      </span>
                    )}
                </div>
              )}
            </>
          ) : (
            monthlyBars.length > 1 && (
              <>
                <BarChartWithAxes
                  title={t("energy.monthlyChart")}
                  unit={unit}
                  bars={monthlyBars}
                  heightClass="h-40"
                  barColorClass="bg-[var(--accent)]/85 group-hover:bg-[var(--accent)]"
                  showOverlay={showPrevYear}
                  overlayStyle="grouped"
                  deltaRowLabel={deltaRowLabel}
                />
                {hasPartialHistoryOverlap && data.firstTs && (
                  <p className="mt-1.5 text-[11px] text-[var(--ink-muted)] opacity-85">
                    {t("energy.yoyHistoryNote", {
                      date: formatFullDate(data.firstTs.slice(0, 10)),
                      year: prevYearLabel,
                    })}
                  </p>
                )}
              </>
            )
          )}
        </div>
      )}

      {hourlyBars.length > 0 && (
        <div className="mt-4">
          {hourlyYoY && (
            <div className="mb-1.5 flex flex-wrap items-center justify-end gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[var(--ink)]">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-500/85" />
                {formatShortDate(data.latestDate)}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/12 px-2 py-0.5 text-sky-600 dark:text-sky-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-400" />
                {prevYearLabel}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-medium tabular-nums ${
                  hourlyYoY.isMore
                    ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                    : hourlyYoY.isLess
                      ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
                      : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                }`}
              >
                {hourlyYoY.isMore ? (
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                ) : hourlyYoY.isLess ? (
                  <TrendingDown className="h-3 w-3" aria-hidden="true" />
                ) : null}
                {formatShortDate(data.latestDate)}: {hourlyYoY.curStr} vs {hourlyYoY.prevStr} {unit} (
                {hourlyYoY.diffStr} · {hourlyYoY.pctStr}
                {hourlyYoY.isMore
                  ? ` ${t("energy.yoyMore")}`
                  : hourlyYoY.isLess
                    ? ` ${t("energy.yoyLess")}`
                    : ""}
                )
              </span>
            </div>
          )}
          <BarChartWithAxes
            title={t("energy.hourlyChart", { date: formatShortDate(data.latestDate) })}
            unit={unit}
            bars={hourlyBars}
            heightClass="h-32"
            barColorClass="bg-amber-500/80 group-hover:bg-amber-400"
            showOverlay={showPrevYear}
            overlayStyle="grouped"
          />
        </div>
      )}

      {data.tariffAnalysis && (() => {
        const liveTariffAnalysis =
          canPrice &&
          (varRate !== data.tariffAnalysis.ratesUsed.g11VarPln ||
            fixedMonthly !== data.tariffAnalysis.ratesUsed.fixedMonthlyPln)
            ? evaluateTauronTariffAnalysis(
                data.tariffAnalysis.monthly.map((m) => ({
                  ym: m.ym,
                  dayCnt: m.dayCnt,
                  totalKwh: m.totalKwh,
                  g12OffPeakKwh: m.g12OffPeakKwh,
                  g12wOffPeakKwh: m.g12wOffPeakKwh,
                  isPartialMonth: m.isPartialMonth,
                })),
                deriveTauronTariffRates(varRate, fixedMonthly),
              ) ?? data.tariffAnalysis
            : data.tariffAnalysis;
        return <TauronTariffSection analysis={liveTariffAnalysis} />;
      })()}
    </section>
  );
}
