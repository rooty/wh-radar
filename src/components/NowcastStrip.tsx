import { Umbrella } from "lucide-react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import { formatPrecip } from "../../shared/units";
import type { Minutely15Point, Units } from "../../shared/weather";
import { isPrecipCode } from "../../shared/wmo";
import type { TimeFormat } from "../types/preferences";
import { formatLocalClock } from "../utils/formatTime";

interface NowcastStripProps {
  minutely15?: Minutely15Point[];
  units: Units;
  timeFormat: TimeFormat;
}

export function NowcastStrip({ minutely15, units, timeFormat }: NowcastStripProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);
  const points = (minutely15 ?? []).slice(0, 8);
  if (points.length === 0) return null;

  const firstRain = points.find((p) => p.precipitation >= 0.1 || isPrecipCode(p.weatherCode));
  const maxPrecip = Math.max(0.5, ...points.map((p) => p.precipitation));

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Umbrella
            className={`h-4 w-4 ${firstRain ? "text-sky-500" : "text-[var(--ink-muted)]"}`}
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold">{t("nowcast.title")}</h2>
        </div>
        <span
          className={`text-xs font-medium ${
            firstRain ? "text-sky-600 dark:text-sky-400" : "text-[var(--ink-muted)]"
          }`}
        >
          {firstRain
            ? t("nowcast.rainAt", { time: formatLocalClock(firstRain.time, timeFormat) })
            : t("nowcast.dry")}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-8 gap-1.5">
        {points.map((pt) => {
          const pct = Math.min(100, Math.round((pt.precipitation / maxPrecip) * 100));
          const hasPrecip = pt.precipitation > 0.05 || isPrecipCode(pt.weatherCode);
          return (
            <div key={pt.time} className="flex flex-col items-center gap-1 tabular-nums">
              <div className="flex h-10 w-full items-end overflow-hidden rounded-lg bg-[var(--surface-muted)] p-0.5">
                <div
                  className={`w-full rounded-md transition-all ${
                    hasPrecip ? "bg-sky-500" : "bg-transparent"
                  }`}
                  style={{ height: `${hasPrecip ? Math.max(pct, 18) : 0}%` }}
                  title={formatPrecip(pt.precipitation, units, lang)}
                />
              </div>
              <span className="text-[10px] text-[var(--ink-muted)]">
                {formatLocalClock(pt.time, timeFormat)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
