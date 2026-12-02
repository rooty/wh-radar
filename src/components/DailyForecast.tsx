import { ChevronDown, Droplets, Sunrise, Sunset, Wind } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import { formatPrecip, formatTemp, formatWind } from "../../shared/units";
import type { DailyPoint, Units } from "../../shared/weather";
import { describeWmoCode } from "../../shared/wmo";
import type { TimeFormat } from "../types/preferences";
import { formatDayDate, formatLocalClock } from "../utils/formatTime";
import { WeatherIcon } from "./WeatherIcon";

interface DailyForecastProps {
  daily: DailyPoint[];
  units: Units;
  timeFormat: TimeFormat;
}

export function DailyForecast({ daily, units, timeFormat }: DailyForecastProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);

  if (daily.length === 0) return null;

  const globalMin = Math.min(...daily.map((d) => d.tempMin));
  const globalMax = Math.max(...daily.map((d) => d.tempMax));
  const totalSpan = Math.max(globalMax - globalMin, 1);

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6">
      <h2 className="text-base font-semibold">{t("weather.dailyTitle")}</h2>

      <div className="mt-4 divide-y divide-[var(--border)]">
        {daily.map((day, index) => {
          const wmo = describeWmoCode(day.weatherCode, lang, true);
          const label = formatDayDate(day.date, index, lang, {
            today: t("weather.today"),
            tomorrow: t("weather.tomorrow"),
          });
          const leftPct = ((day.tempMin - globalMin) / totalSpan) * 100;
          const widthPct = Math.max(((day.tempMax - day.tempMin) / totalSpan) * 100, 6);
          const isOpen = expandedDate === day.date;

          return (
            <div key={day.date} className="py-2 first:pt-0 last:pb-0">
              <button
                type="button"
                onClick={() => setExpandedDate(isOpen ? null : day.date)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-[var(--surface-muted)]"
              >
                <div className="w-20 shrink-0">
                  <div className="text-sm font-medium">{label.primary}</div>
                  <div className="text-xs text-[var(--ink-muted)]">{label.secondary}</div>
                </div>

                <div className="flex w-16 shrink-0 items-center gap-1.5">
                  <WeatherIcon name={wmo.icon} className="h-5 w-5 shrink-0" />
                  <span className="text-xs tabular-nums text-sky-600 dark:text-sky-400">
                    {day.precipitationProbabilityMax >= 15
                      ? `${Math.round(day.precipitationProbabilityMax)}%`
                      : ""}
                  </span>
                </div>

                <div className="flex flex-1 items-center gap-2 tabular-nums">
                  <span className="w-9 text-right text-xs text-[var(--ink-muted)]">
                    {formatTemp(day.tempMin, units, false)}
                  </span>
                  <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="absolute top-0 h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-400 to-orange-500"
                      style={{
                        left: `${leftPct.toFixed(1)}%`,
                        width: `${widthPct.toFixed(1)}%`,
                      }}
                    />
                  </div>
                  <span className="w-9 text-left text-xs font-semibold">
                    {formatTemp(day.tempMax, units, false)}
                  </span>
                </div>

                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--ink-muted)] transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div className="mt-1 mb-1.5 grid grid-cols-2 gap-2 rounded-2xl bg-[var(--surface-muted)] p-3 text-xs tabular-nums sm:grid-cols-4">
                  <div className="col-span-2 text-[var(--ink-muted)] sm:col-span-4">
                    {wmo.label}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Droplets className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
                    <span>
                      {t("weather.precipSum")}:{" "}
                      <strong>{formatPrecip(day.precipitationSum, units, lang)}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Wind className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                    <span>
                      {t("weather.windMax")}:{" "}
                      <strong>{formatWind(day.windSpeedMax, units, lang)}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Sunrise className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                    <span>{formatLocalClock(day.sunrise, timeFormat)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Sunset className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
                    <span>{formatLocalClock(day.sunset, timeFormat)}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
