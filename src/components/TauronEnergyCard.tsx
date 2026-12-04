import { Calendar, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  daysInYearMonth,
  estimateTauronCostPln,
  TAURON_G11_FIXED_MONTHLY_PLN,
  TAURON_G11_VAR_PLN,
} from "../../shared/tauron";
import { useEnergyQuery } from "../hooks/useWeatherQueries";
import { BarChartWithAxes, type BarDatum } from "./BarChartWithAxes";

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

export function TauronEnergyCard() {
  const { t } = useTranslation();
  const energyQuery = useEnergyQuery();
  const [chartMode, setChartMode] = useState<EnergyChartMode>("daily");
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

  const avg7 =
    data.dailySeries.length > 0
      ? Math.round((data.last7DaysConsumed / Math.min(7, data.dailySeries.length)) * 10) / 10
      : 0;
  const hasProduction =
    data.latestDayProduced > 0 || data.last7DaysProduced > 0 || data.currentMonthProduced > 0;
  const unit = t("energy.kwh");

  const dailyBars: BarDatum[] = data.dailySeries.map((day, idx) => {
    const shortDate = formatShortDate(day.date);
    const est = canPrice
      ? estimateTauronCostPln(day.consumed, 1, daysInYearMonth(day.date.slice(0, 7)), varRate, fixedMonthly)
      : null;
    return {
      key: day.date,
      xLabel: shortDate.slice(0, 2),
      showXLabel: idx % 2 === 0 || idx === data.dailySeries.length - 1,
      value: day.consumed,
      barValueLabel: String(Math.round(day.consumed)),
      detailText: `${shortDate}: ${day.consumed.toFixed(2)} ${unit}${
        est !== null ? ` (~${est.toFixed(1)} zł)` : ""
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
    return {
      key: m.ym,
      xLabel: m.ym.slice(5, 7),
      showXLabel: idx % 2 === 0 || idx === arr.length - 1,
      value: m.consumed,
      barValueLabel: String(Math.round(m.consumed)),
      detailText: `${label}: ${m.consumed.toFixed(1)} ${unit}${
        est !== null ? ` (~${Math.round(est)} zł)` : ""
      }`,
    };
  });

  const hourlyBars: BarDatum[] = data.latestDayHours.map((pt, idx) => {
    const hourNum = Number(pt.hour.slice(0, 2));
    return {
      key: pt.hour,
      xLabel: pt.hour.slice(0, 2),
      showXLabel:
        (Number.isFinite(hourNum) && hourNum % 3 === 0) || idx === data.latestDayHours.length - 1,
      value: pt.consumed,
      detailText: `${pt.hour}: ${pt.consumed.toFixed(2)} ${unit}`,
    };
  });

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
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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
          <dt className="text-xs text-[var(--ink-muted)]">
            {t("energy.month", { month: formatMonthLabel(data.latestDate) })}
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
        </div>
      </dl>

      {(dailyBars.length > 1 || monthlyBars.length > 1) && (
        <div className="mt-4">
          {monthlyBars.length > 1 && (
            <div className="mb-2 inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs">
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
          )}

          {chartMode === "daily" && dailyBars.length > 1 ? (
            <BarChartWithAxes
              title={t("energy.dailyChart")}
              unit={unit}
              bars={dailyBars}
              heightClass="h-40"
              barColorClass="bg-[var(--accent)]/85 group-hover:bg-[var(--accent)]"
            />
          ) : (
            monthlyBars.length > 1 && (
              <BarChartWithAxes
                title={t("energy.monthlyChart")}
                unit={unit}
                bars={monthlyBars}
                heightClass="h-40"
                barColorClass="bg-[var(--accent)]/85 group-hover:bg-[var(--accent)]"
              />
            )
          )}
        </div>
      )}

      {hourlyBars.length > 0 && (
        <div className="mt-4">
          <BarChartWithAxes
            title={t("energy.hourlyChart", { date: formatShortDate(data.latestDate) })}
            unit={unit}
            bars={hourlyBars}
            heightClass="h-32"
            barColorClass="bg-amber-500/80 group-hover:bg-amber-400"
          />
        </div>
      )}
    </section>
  );
}
