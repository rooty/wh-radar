import { Calendar, Zap } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEnergyQuery } from "../hooks/useWeatherQueries";

function formatShortDate(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  return d && m ? `${d}.${m}` : isoDate;
}

function formatMonthLabel(isoDate: string): string {
  const [y, m] = isoDate.split("-");
  return y && m ? `${m}.${y}` : isoDate;
}

function niceAxisMax(rawMax: number): number {
  if (rawMax <= 0) return 1;
  if (rawMax <= 2) return Math.ceil(rawMax * 2) / 2;
  if (rawMax <= 6) return Math.ceil(rawMax);
  const step = rawMax <= 20 ? 5 : 10;
  return Math.ceil(rawMax / step) * step;
}

function formatAxisTick(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

interface BarDatum {
  key: string;
  xLabel: string;
  showXLabel: boolean;
  value: number;
  barValueLabel?: string;
  detailText: string;
}

function BarChartWithAxes({
  title,
  unit,
  bars,
  heightClass,
  barColorClass,
}: {
  title: string;
  unit: string;
  bars: BarDatum[];
  heightClass: string;
  barColorClass: string;
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const rawMax = Math.max(0.1, ...bars.map((b) => b.value));
  const yMax = niceAxisMax(rawMax);
  const yMid = yMax / 2;
  const activeBar = bars.find((b) => b.key === activeKey) ?? null;

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <span>
          {title} <span className="opacity-75">({unit})</span>
        </span>
        <span className="font-medium text-[var(--ink)] tabular-nums">
          {activeBar ? activeBar.detailText : `max ${rawMax.toFixed(1)} ${unit}`}
        </span>
      </div>

      <div className="rounded-2xl bg-[var(--surface-muted)] px-3 pt-3 pb-2.5">
        <div className="flex items-stretch">
          {/* Ось Y */}
          <div
            className={`flex w-9 shrink-0 flex-col justify-between pr-2 text-right text-[10px] leading-none text-[var(--ink-muted)] tabular-nums ${heightClass}`}
          >
            <span>{formatAxisTick(yMax)}</span>
            <span>{formatAxisTick(yMid)}</span>
            <span>0</span>
          </div>

          {/* Сетка + столбцы */}
          <div className={`relative flex-1 ${heightClass}`}>
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[var(--border)]" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--border)]" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 border-b border-[var(--border)]" />

            <div className="relative z-10 flex h-full items-end gap-1">
              {bars.map((bar) => {
                const pct = bar.value > 0 ? Math.max(3, Math.round((bar.value / yMax) * 100)) : 0;
                const isActive = activeKey === bar.key;
                return (
                  <button
                    key={bar.key}
                    type="button"
                    title={bar.detailText}
                    onMouseEnter={() => setActiveKey(bar.key)}
                    onMouseLeave={() => setActiveKey((prev) => (prev === bar.key ? null : prev))}
                    onClick={() => setActiveKey((prev) => (prev === bar.key ? null : bar.key))}
                    className="group relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                  >
                    {bar.barValueLabel && (
                      <span className="mb-0.5 hidden text-[9px] leading-none text-[var(--ink-muted)] tabular-nums sm:block">
                        {bar.barValueLabel}
                      </span>
                    )}
                    <div
                      className={`w-full rounded-t transition-all ${barColorClass} ${
                        isActive ? "ring-1 ring-[var(--ink)]/50 brightness-110" : ""
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Ось X */}
        <div className="mt-1.5 flex items-center pl-9">
          <div className="flex flex-1 gap-1">
            {bars.map((bar) => (
              <span
                key={bar.key}
                className="flex-1 text-center text-[10px] leading-none text-[var(--ink-muted)] tabular-nums"
              >
                {bar.showXLabel ? bar.xLabel : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function TauronEnergyCard() {
  const { t } = useTranslation();
  const energyQuery = useEnergyQuery();
  const data = energyQuery.data;

  if (!data || data.totalRows === 0 || !data.latestDate) return null;

  const avg7 =
    data.dailySeries.length > 0
      ? Math.round((data.last7DaysConsumed / Math.min(7, data.dailySeries.length)) * 10) / 10
      : 0;
  const hasProduction =
    data.latestDayProduced > 0 || data.last7DaysProduced > 0 || data.currentMonthProduced > 0;
  const unit = t("energy.kwh");

  const dailyBars: BarDatum[] = data.dailySeries.map((day, idx) => {
    const shortDate = formatShortDate(day.date);
    return {
      key: day.date,
      xLabel: shortDate.slice(0, 2),
      showXLabel: idx % 2 === 0 || idx === data.dailySeries.length - 1,
      value: day.consumed,
      barValueLabel: String(Math.round(day.consumed)),
      detailText: `${shortDate}: ${day.consumed.toFixed(2)} ${unit}`,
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
            Tauron eLicznik
          </span>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--ink-muted)]">
          <Calendar className="h-3 w-3" aria-hidden="true" />
          <span>{formatShortDate(data.latestDate)}</span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
          <dt className="text-xs text-[var(--ink-muted)]">
            {t("energy.lastDay", { date: formatShortDate(data.latestDate) })}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
            {data.latestDayConsumed.toFixed(1)} {unit}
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
              · {avg7.toFixed(1)}/{t("energy.day")}
            </span>
          </dd>
        </div>

        <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
          <dt className="text-xs text-[var(--ink-muted)]">
            {t("energy.month", { month: formatMonthLabel(data.latestDate) })}
          </dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">
            {data.currentMonthConsumed.toFixed(1)} {unit}
            {data.prevMonthConsumed > 0 && (
              <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                · {t("energy.prevMonth", { val: data.prevMonthConsumed.toFixed(0) })}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {dailyBars.length > 1 && (
        <div className="mt-4">
          <BarChartWithAxes
            title={t("energy.dailyChart")}
            unit={unit}
            bars={dailyBars}
            heightClass="h-40"
            barColorClass="bg-[var(--accent)]/85 group-hover:bg-[var(--accent)]"
          />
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
