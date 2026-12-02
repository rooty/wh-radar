import { Droplets, Wind } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import { convertTemp, formatPrecip, formatTemp, formatWind } from "../../shared/units";
import type { HourlyPoint, Units } from "../../shared/weather";
import { describeWmoCode } from "../../shared/wmo";
import type { TimeFormat } from "../types/preferences";
import { formatLocalClock } from "../utils/formatTime";
import { WeatherIcon } from "./WeatherIcon";

interface HourlyForecastProps {
  hourly: HourlyPoint[];
  units: Units;
  timeFormat: TimeFormat;
}

export function HourlyForecast({ hourly, units, timeFormat }: HourlyForecastProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);
  const points = useMemo(() => hourly.slice(0, 48), [hourly]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (points.length === 0) return null;

  const active = points[Math.min(selectedIndex, points.length - 1)]!;
  const activeWmo = describeWmoCode(active.weatherCode, lang, active.isDay);

  // Построение SVG-графика для первых 24 часов
  const chartPoints = points.slice(0, 24);
  const width = 680;
  const height = 140;
  const padX = 16;
  const padTop = 26;
  const padBottom = 26;

  const temps = chartPoints.map((p) => convertTemp(p.temperature, units));
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const span = Math.max(maxT - minT, 4);

  const coords = chartPoints.map((p, idx) => {
    const x =
      chartPoints.length === 1
        ? width / 2
        : padX + (idx / (chartPoints.length - 1)) * (width - padX * 2);
    const val = convertTemp(p.temperature, units);
    const y = padTop + ((maxT - val) / span) * (height - padTop - padBottom);
    return { x, y, point: p, idx };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(height - padBottom).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(height - padBottom).toFixed(1)} Z`;

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t("weather.hourlyTitle")}</h2>

        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--surface-muted)] px-3 py-1.5 text-xs tabular-nums">
          <span className="font-semibold">{formatLocalClock(active.time, timeFormat)}</span>
          <span className="flex items-center gap-1">
            <WeatherIcon name={activeWmo.icon} className="h-4 w-4" />
            <span className="font-semibold">{formatTemp(active.temperature, units)}</span>
          </span>
          <span className="hidden text-[var(--ink-muted)] sm:inline">{activeWmo.label}</span>
          <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400">
            <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
            {Math.round(active.precipitationProbability)}%
            {active.precipitation > 0 ? ` · ${formatPrecip(active.precipitation, units, lang)}` : ""}
          </span>
          <span className="flex items-center gap-1 text-[var(--ink-muted)]">
            <Wind className="h-3.5 w-3.5" aria-hidden="true" />
            {formatWind(active.windSpeed, units, lang)}
          </span>
        </div>
      </div>

      {/* SVG график первых 24 часов */}
      <div className="mt-4 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-36 w-full select-none"
          role="img"
          aria-label={t("weather.hourlyTitle")}
        >
          <defs>
            <linearGradient id="tempAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Столбики вероятности осадков */}
          {coords.map(({ x, point, idx }) => {
            const barH = (Math.max(0, Math.min(100, point.precipitationProbability)) / 100) * 32;
            if (barH < 1) return null;
            return (
              <rect
                key={`bar-${point.time}`}
                x={x - 5}
                y={height - padBottom - barH}
                width={10}
                height={barH}
                rx={2}
                className="fill-sky-500/25 dark:fill-sky-400/25"
                onMouseEnter={() => setSelectedIndex(idx)}
              />
            );
          })}

          <path d={areaPath} fill="url(#tempAreaGrad)" />
          <path
            d={linePath}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {coords.map(({ x, y, point, idx }) => {
            const isSelected = idx === selectedIndex;
            const showLabel = isSelected || idx % 3 === 0;
            return (
              <g
                key={point.time}
                className="cursor-pointer"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => setSelectedIndex(idx)}
              >
                <rect
                  x={x - 12}
                  y={0}
                  width={24}
                  height={height}
                  fill="transparent"
                />
                <circle
                  cx={x}
                  cy={y}
                  r={isSelected ? 5 : 2.5}
                  fill={isSelected ? "var(--accent)" : "var(--surface)"}
                  stroke="var(--accent)"
                  strokeWidth={2}
                />
                {showLabel && (
                  <>
                    <text
                      x={x}
                      y={y - 10}
                      textAnchor="middle"
                      className="fill-[var(--ink)] text-[11px] font-semibold tabular-nums"
                    >
                      {formatTemp(point.temperature, units, false)}
                    </text>
                    <text
                      x={x}
                      y={height - 7}
                      textAnchor="middle"
                      className="fill-[var(--ink-muted)] text-[10px] tabular-nums"
                    >
                      {formatLocalClock(point.time, timeFormat)}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Горизонтальная лента всех 48 часов */}
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
        {points.map((pt, idx) => {
          const wmo = describeWmoCode(pt.weatherCode, lang, pt.isDay);
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={pt.time}
              type="button"
              onClick={() => setSelectedIndex(idx)}
              className={`flex w-16 shrink-0 flex-col items-center gap-1.5 rounded-2xl border px-2 py-2.5 text-xs tabular-nums transition-colors ${
                isSelected
                  ? "border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--ink)]"
                  : "border-transparent bg-[var(--surface-muted)] text-[var(--ink)] hover:border-[var(--border)]"
              }`}
            >
              <span className="text-[11px] text-[var(--ink-muted)]">
                {formatLocalClock(pt.time, timeFormat)}
              </span>
              <WeatherIcon name={wmo.icon} className="h-5 w-5" />
              <span className="font-semibold">{formatTemp(pt.temperature, units, false)}</span>
              <span className="text-[10px] text-sky-600 dark:text-sky-400">
                {pt.precipitationProbability > 0
                  ? `${Math.round(pt.precipitationProbability)}%`
                  : "·"}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
