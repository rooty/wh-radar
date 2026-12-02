import { useQueries } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import { formatTemp, formatWind } from "../../shared/units";
import type { ForecastData, Units } from "../../shared/weather";
import { describeWmoCode } from "../../shared/wmo";
import type { SavedLocation } from "../types/preferences";
import { WeatherIcon } from "./WeatherIcon";

interface CompareModalProps {
  open: boolean;
  locations: SavedLocation[];
  units: Units;
  onSelectLocation: (loc: SavedLocation) => void;
  onClose: () => void;
}

export function CompareModal({
  open,
  locations,
  units,
  onSelectLocation,
  onClose,
}: CompareModalProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);

  const queries = useQueries({
    queries: open
      ? locations.map((loc) => ({
          queryKey: [
            "forecast",
            Math.round(loc.lat * 100) / 100,
            Math.round(loc.lon * 100) / 100,
          ],
          queryFn: async () => {
            const res = await fetch(`/api/forecast?lat=${loc.lat}&lon=${loc.lon}`);
            if (!res.ok) throw new Error("Forecast error");
            return (await res.json()) as ForecastData;
          },
        }))
      : [],
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t("compare.title")}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <h2 className="text-base font-semibold">{t("compare.title")}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("compare.close")}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-x-auto p-4 sm:p-6">
          <table className="w-full text-left text-sm tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--ink-muted)]">
                <th className="pb-2.5 pr-4 font-medium">{t("compare.city")}</th>
                <th className="pb-2.5 px-3 font-medium">{t("compare.temp")}</th>
                <th className="pb-2.5 px-3 font-medium">{t("compare.feels")}</th>
                <th className="pb-2.5 px-3 font-medium">{t("compare.wind")}</th>
                <th className="pb-2.5 px-3 font-medium">{t("compare.precip")}</th>
                <th className="pb-2.5 pl-3 font-medium">{t("compare.aqi")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {locations.map((loc, idx) => {
                const q = queries[idx];
                const d = q?.data;
                const wmo = d
                  ? describeWmoCode(d.current.weatherCode, lang, d.current.isDay)
                  : null;
                const precipProb = d?.daily[0]?.precipitationProbabilityMax;

                return (
                  <tr
                    key={loc.id}
                    onClick={() => {
                      onSelectLocation(loc);
                      onClose();
                    }}
                    className="cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <td className="py-3 pr-4">
                      <div className="font-semibold">{loc.name}</div>
                      {wmo && (
                        <div className="text-xs text-[var(--ink-muted)]">{wmo.label}</div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {q?.isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--ink-muted)]" />
                      ) : d && wmo ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <WeatherIcon name={wmo.icon} className="h-4 w-4" />
                          {formatTemp(d.current.temperature, units)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-3 text-[var(--ink-muted)]">
                      {d ? formatTemp(d.current.apparentTemperature, units) : "—"}
                    </td>
                    <td className="px-3 py-3">
                      {d ? formatWind(d.current.windSpeed, units, lang) : "—"}
                    </td>
                    <td className="px-3 py-3 text-sky-600 dark:text-sky-400">
                      {precipProb !== undefined ? `${Math.round(precipProb)}%` : "—"}
                    </td>
                    <td className="py-3 pl-3">
                      {d?.airQuality?.europeanAqi !== null &&
                      d?.airQuality?.europeanAqi !== undefined
                        ? Math.round(d.airQuality.europeanAqi)
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
