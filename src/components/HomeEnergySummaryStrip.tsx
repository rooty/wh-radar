import { ArrowRight, Home, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { computeVentilationAdvice } from "../../shared/indoor";
import { daysInYearMonth, estimateTauronCostPln } from "../../shared/tauron";
import { formatTemp } from "../../shared/units";
import type { Units } from "../../shared/weather";
import { useEnergyQuery, useIndoorQuery } from "../hooks/useWeatherQueries";

interface HomeEnergySummaryStripProps {
  units: Units;
  outdoorPm25?: number | null;
  lat?: number;
  lon?: number;
  onOpenHome: () => void;
}

export function HomeEnergySummaryStrip({
  units,
  outdoorPm25 = null,
  lat,
  lon,
  onOpenHome,
}: HomeEnergySummaryStripProps) {
  const { t } = useTranslation();
  const indoorQuery = useIndoorQuery(lat, lon);
  const energyQuery = useEnergyQuery(lat, lon);

  const device = indoorQuery.data?.latest ?? null;
  const energy = energyQuery.data;
  const hasEnergy = Boolean(energy && energy.totalRows > 0 && energy.latestDate);

  if (!device && !hasEnergy) return null;

  const advice = device ? computeVentilationAdvice(device, outdoorPm25) : null;
  const monthCost =
    hasEnergy && energy?.latestDate
      ? estimateTauronCostPln(
          energy.monthForecastKwh || energy.currentMonthConsumed,
          1,
          daysInYearMonth(energy.latestDate.slice(0, 7)),
        )
      : null;

  return (
    <button
      type="button"
      onClick={onOpenHome}
      className="group flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left shadow-xs transition-colors hover:border-[var(--accent)]/50"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
        {device && (
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
            <Home className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>{device.roomName}:</span>
            <span className="tabular-nums font-semibold">
              {device.temperature !== null ? formatTemp(device.temperature, units) : "—"}
              {device.humidity !== null ? ` · ${Math.round(device.humidity)}%` : ""}
              {device.pm25 !== null ? ` · PM2.5 ${device.pm25}` : ""}
            </span>
            {advice && (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                  advice === "keep_closed"
                    ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                    : advice === "ventilate"
                      ? "bg-sky-500/12 text-sky-600 dark:text-sky-400"
                      : advice === "humidify"
                        ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
                        : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {t(`indoor.advice.${advice}`)}
              </span>
            )}
          </span>
        )}

        {hasEnergy && energy && energy.latestDate && (
          <span className="inline-flex items-center gap-1.5 text-[var(--ink-muted)] tabular-nums">
            <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>
              {energy.latestDate.slice(8, 10)}.{energy.latestDate.slice(5, 7)}:{" "}
              <strong className="font-semibold text-[var(--ink)]">
                {energy.latestDayConsumed.toFixed(1)} {t("energy.kwh")}
              </strong>
              {monthCost !== null && energy.monthForecastKwh > 0
                ? ` · ~${Math.round(energy.monthForecastKwh)} ${t("energy.kwh")} (~${Math.round(monthCost)} zł)`
                : ""}
            </span>
          </span>
        )}
      </div>

      <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] group-hover:underline">
        {t("homeStrip.open")}
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </button>
  );
}
