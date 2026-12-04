import { Droplets, Flower2, Gauge, Home, ShieldCheck, Thermometer, Wind } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatTemp } from "../../shared/units";
import type { Units } from "../../shared/weather";
import { useIndoorQuery } from "../hooks/useWeatherQueries";
import type { TimeFormat } from "../types/preferences";

interface IndoorAirCardProps {
  units: Units;
  timeFormat: TimeFormat;
  outdoorTemp?: number | null;
  outdoorPm25?: number | null;
}

function pm25Level(pm25: number | null): "good" | "moderate" | "poor" {
  if (pm25 === null || pm25 <= 12) return "good";
  if (pm25 <= 35) return "moderate";
  return "poor";
}

function humidityComfort(humidity: number | null): "dry" | "comfort" | "humid" | null {
  if (humidity === null) return null;
  if (humidity < 35) return "dry";
  if (humidity <= 60) return "comfort";
  return "humid";
}

function formatEpochClock(epochSec: number, timeFormat: TimeFormat): string {
  const d = new Date(epochSec * 1000);
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: timeFormat === "12",
  });
}

export function IndoorAirCard({
  units,
  timeFormat,
  outdoorTemp = null,
  outdoorPm25 = null,
}: IndoorAirCardProps) {
  const { t } = useTranslation();
  const indoorQuery = useIndoorQuery();
  const devices = indoorQuery.data?.devices ?? [];

  if (devices.length === 0) return null;

  return (
    <div className="flex flex-col gap-4">
      {devices.map((device) => {
        const level = pm25Level(device.pm25);
        const humState = humidityComfort(device.humidity);
        const tempDelta =
          device.temperature !== null && outdoorTemp !== null
            ? Math.round((device.temperature - outdoorTemp) * 10) / 10
            : null;
        const deltaPrefix = tempDelta !== null && tempDelta > 0 ? "+" : "";

        return (
          <section
            key={device.deviceId}
            className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Home className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <h2 className="text-base font-semibold">
                  {t("indoor.title", { room: device.roomName })}
                </h2>
                <span className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                  {device.model}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`rounded-lg px-2 py-0.5 font-medium ${
                    device.powerOn
                      ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                      : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                  }`}
                >
                  {device.powerOn ? t("indoor.on") : t("indoor.off")}
                </span>
                <span
                  className={`rounded-lg px-2 py-0.5 font-medium ${
                    level === "poor"
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                      : level === "moderate"
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                        : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {t(`indoor.level.${level}`)}
                </span>
                <span
                  className={`rounded-lg px-2 py-0.5 font-medium ${
                    device.stale
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                  }`}
                >
                  {device.stale ? `${t("indoor.stale")} · ` : ""}
                  {formatEpochClock(device.recordedAt, timeFormat)}
                </span>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
                <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                  <Thermometer className="h-3 w-3 text-amber-500" aria-hidden="true" />
                  {t("indoor.temp")}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {device.temperature !== null ? formatTemp(device.temperature, units) : "—"}
                  {tempDelta !== null && (
                    <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                      ({deltaPrefix}
                      {units === "imperial"
                        ? `${Math.round(tempDelta * 1.8)}°F`
                        : `${tempDelta}°C`}{" "}
                      {t("indoor.vsOutside")})
                    </span>
                  )}
                </dd>
              </div>

              <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
                <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                  <Droplets className="h-3 w-3 text-sky-500" aria-hidden="true" />
                  {t("indoor.humidity")}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {device.humidity !== null ? `${Math.round(device.humidity)}%` : "—"}
                  {humState && (
                    <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                      · {t(`indoor.humState.${humState}`)}
                    </span>
                  )}
                </dd>
              </div>

              <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
                <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                  <Wind className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                  PM2.5
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {device.pm25 !== null ? `${device.pm25} µg/m³` : "—"}
                  {outdoorPm25 !== null && (
                    <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                      · {t("indoor.outdoorPm", { val: Math.round(outdoorPm25) })}
                    </span>
                  )}
                </dd>
              </div>

              <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
                <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                  <Flower2 className="h-3 w-3 text-amber-500" aria-hidden="true" />
                  {t("indoor.allergens")}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {device.allergenIndex !== null ? `IAI ${device.allergenIndex}` : "—"}
                </dd>
              </div>

              <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
                <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                  <Gauge className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                  {t("indoor.gas")}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {device.gasLevel !== null ? device.gasLevel : "—"}
                </dd>
              </div>

              <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
                <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                  <ShieldCheck className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                  {t("indoor.filters")}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {device.hepaFilterPct !== null || device.preFilterPct !== null
                    ? [
                        device.hepaFilterPct !== null ? `HEPA ${device.hepaFilterPct}%` : null,
                        device.preFilterPct !== null
                          ? `${t("indoor.preFilter")} ${device.preFilterPct}%`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "—"}
                </dd>
              </div>
            </dl>
          </section>
        );
      })}
    </div>
  );
}
