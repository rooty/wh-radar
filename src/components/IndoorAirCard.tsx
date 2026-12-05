import { useQuery } from "@tanstack/react-query";
import {
  Cpu,
  Download,
  Droplets,
  Flame,
  Flower2,
  Gauge,
  Home,
  Minus,
  Plus,
  Power,
  ShieldCheck,
  SlidersHorizontal,
  Thermometer,
  Wind,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { computeVentilationAdvice, type IndoorControlInput } from "../../shared/indoor";
import { convertTemp, formatTemp } from "../../shared/units";
import type { Units } from "../../shared/weather";
import {
  IndoorControlError,
  useIndoorControlMutation,
  useIndoorQuery,
} from "../hooks/useWeatherQueries";
import type { TimeFormat } from "../types/preferences";
import { BarChartWithAxes, type BarDatum, type ChartLegendItem } from "./BarChartWithAxes";

interface IndoorAirCardProps {
  units: Units;
  timeFormat: TimeFormat;
  lat?: number;
  lon?: number;
  outdoorTemp?: number | null;
  outdoorPm25?: number | null;
  onOpenAlerts?: () => void;
}

type IndoorMetric = "temp" | "humidity" | "pm25";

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
  lat,
  lon,
  outdoorTemp = null,
  outdoorPm25 = null,
  onOpenAlerts,
}: IndoorAirCardProps) {
  const { t } = useTranslation();
  const indoorQuery = useIndoorQuery(lat, lon);
  const controlMutation = useIndoorControlMutation();
  const meQuery = useQuery<{ telegram?: { linked?: boolean } }>({
    queryKey: ["me"],
    staleTime: 60 * 1000,
    queryFn: async () => {
      const res = await fetch("/api/me");
      if (!res.ok) return {};
      return (await res.json()) as { telegram?: { linked?: boolean } };
    },
  });
  const [metric, setMetric] = useState<IndoorMetric>("temp");
  const [tempChartStyle, setTempChartStyle] = useState<"lines" | "bars">("lines");
  const [showOutdoorLine, setShowOutdoorLine] = useState(true);
  const [sentFlashDeviceId, setSentFlashDeviceId] = useState<string | null>(null);
  const devices = indoorQuery.data?.devices ?? [];
  const pendingCount = indoorQuery.data?.pendingCount ?? 0;
  const isTelegramLinked = Boolean(meQuery.data?.telegram?.linked);

  const sendControl = (deviceId: string, input: IndoorControlInput) => {
    setSentFlashDeviceId(null);
    controlMutation.mutate(
      { deviceId, input },
      {
        onSuccess: () => {
          setSentFlashDeviceId(deviceId);
        },
      },
    );
  };

  if (devices.length === 0) return null;

  return (
    <div className="flex flex-col gap-4">
      {devices.map((device) => {
        const level = pm25Level(device.pm25);
        const humState = humidityComfort(device.humidity);
        const advice = computeVentilationAdvice(device, outdoorPm25);
        const targetTempVal = device.targetTemp ?? 22;
        const tempDelta =
          device.temperature !== null && outdoorTemp !== null
            ? Math.round((device.temperature - outdoorTemp) * 10) / 10
            : null;
        const deltaPrefix = tempDelta !== null && tempDelta > 0 ? "+" : "";

        const history = device.history24h ?? [];
        const labelStep = Math.max(1, Math.floor(history.length / 7));
        const chartUnit =
          metric === "temp" ? (units === "imperial" ? "°F" : "°C") : metric === "humidity" ? "%" : "µg/m³";
        const outTempValues =
          metric === "temp"
            ? history
                .map((pt) => pt.outdoorTemp)
                .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
            : [];
        const hasOutdoorSeries = outTempValues.length >= 2;
        const outMinC = hasOutdoorSeries ? Math.min(...outTempValues) : null;
        const outMaxC = hasOutdoorSeries ? Math.max(...outTempValues) : null;

        const chartBars: BarDatum[] = history
          .map((pt, idx): BarDatum | null => {
            const rawVal =
              metric === "temp"
                ? pt.temperature !== null
                  ? Math.round(convertTemp(pt.temperature, units) * 10) / 10
                  : null
                : metric === "humidity"
                  ? pt.humidity
                  : pt.pm25;
            if (rawVal === null) return null;
            const clock = formatEpochClock(pt.recordedAt, timeFormat);
            const shortHour = clock.slice(0, 2);
            const outTempVal =
              metric === "temp" && pt.outdoorTemp !== null && pt.outdoorTemp !== undefined
                ? Math.round(convertTemp(pt.outdoorTemp, units) * 10) / 10
                : null;
            return {
              key: String(pt.recordedAt),
              xLabel: shortHour,
              showXLabel: idx % labelStep === 0 || idx === history.length - 1,
              value: rawVal,
              overlayValue: outTempVal,
              detailText: `${clock}: ${rawVal} ${chartUnit}${
                outTempVal !== null
                  ? ` · ${t("indoor.outdoorTempAtTime", { val: `${outTempVal}${chartUnit}` })}`
                  : ""
              }`,
            };
          })
          .filter((item): item is BarDatum => item !== null);
        const chartColor =
          metric === "temp"
            ? "bg-amber-500/85 group-hover:bg-amber-400"
            : metric === "humidity"
              ? "bg-sky-500/80 group-hover:bg-sky-400"
              : "bg-emerald-500/80 group-hover:bg-emerald-400";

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
                  {device.powerOn && (device.functionMode || device.fanMode)
                    ? ` · ${[
                        device.functionMode ? t(`indoor.ctrl.${device.functionMode}`) : null,
                        device.fanMode && device.fanMode !== "speed"
                          ? t(`indoor.ctrl.${device.fanMode}`)
                          : null,
                        device.functionMode === "heating" && device.targetTemp !== null
                          ? `${device.targetTemp}°C`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}`
                    : ""}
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
                <a
                  href="/api/indoor/export"
                  download
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-medium text-[var(--ink-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  {t("indoor.exportCsv")}
                </a>
              </div>
            </div>

            <div
              className={`mt-3 rounded-2xl px-3.5 py-2 text-xs font-medium ${
                advice === "keep_closed"
                  ? "bg-rose-500/10 text-rose-600 dark:text-rose-300"
                  : advice === "ventilate"
                    ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                    : advice === "humidify"
                      ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {t(`indoor.advice.${advice}`)}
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

            <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)]">
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("indoor.ctrl.title")}
                </span>
                {pendingCount > 0 ? (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                    {t("indoor.ctrl.pending")}
                  </span>
                ) : sentFlashDeviceId === device.deviceId ? (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {t("indoor.ctrl.sent")}
                  </span>
                ) : null}
              </div>

              {!isTelegramLinked ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                  <span>{t("indoor.ctrl.linkRequired")}</span>
                  {onOpenAlerts && (
                    <button
                      type="button"
                      onClick={onOpenAlerts}
                      className="rounded-lg bg-[var(--accent)] px-2.5 py-1 font-medium text-white hover:opacity-90"
                    >
                      {t("indoor.ctrl.linkBtn")}
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={controlMutation.isPending}
                    onClick={() =>
                      sendControl(device.deviceId, { kind: "power", power: !device.powerOn })
                    }
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                      device.powerOn
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    {device.powerOn ? t("indoor.ctrl.powerOff") : t("indoor.ctrl.powerOn")}
                  </button>

                  {(["auto", "sleep", "turbo"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={controlMutation.isPending}
                      onClick={() => sendControl(device.deviceId, { kind: "mode", mode: m })}
                      className={`rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                        device.powerOn && device.fanMode === m
                          ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
                      }`}
                    >
                      {t(`indoor.ctrl.${m}`)}
                    </button>
                  ))}

                  <span className="mx-0.5 hidden h-4 w-px bg-[var(--border)] sm:inline-block" />

                  {(["fan", "circulation", "heating"] as const).map((fn) => (
                    <button
                      key={fn}
                      type="button"
                      disabled={controlMutation.isPending}
                      onClick={() => sendControl(device.deviceId, { kind: "function", fn })}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                        device.powerOn && device.functionMode === fn
                          ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]"
                      }`}
                    >
                      {fn === "heating" && <Flame className="h-3 w-3" aria-hidden="true" />}
                      {t(`indoor.ctrl.${fn}`)}
                    </button>
                  ))}

                  <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-xs">
                    <button
                      type="button"
                      disabled={controlMutation.isPending || targetTempVal <= 15}
                      onClick={() =>
                        sendControl(device.deviceId, {
                          kind: "targetTemp",
                          temp: Math.max(15, targetTempVal - 1),
                        })
                      }
                      aria-label="-1°C"
                      className="rounded-md p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="px-1 font-medium tabular-nums">
                      {t("indoor.ctrl.targetTemp", { temp: targetTempVal })}
                    </span>
                    <button
                      type="button"
                      disabled={controlMutation.isPending || targetTempVal >= 30}
                      onClick={() =>
                        sendControl(device.deviceId, {
                          kind: "targetTemp",
                          temp: Math.min(30, targetTempVal + 1),
                        })
                      }
                      aria-label="+1°C"
                      className="rounded-md p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}

              {controlMutation.isError && (
                <p className="mt-2 text-xs text-rose-500">
                  {controlMutation.error instanceof IndoorControlError &&
                  controlMutation.error.status === 401
                    ? t("indoor.ctrl.linkRequired")
                    : controlMutation.error.message}
                </p>
              )}
            </div>

            {chartBars.length > 1 && (
              <div className="mt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs">
                    {(["temp", "humidity", "pm25"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMetric(m)}
                        className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                          metric === m
                            ? "bg-[var(--surface)] text-[var(--ink)] shadow-2xs"
                            : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {m === "temp"
                          ? t("indoor.temp")
                          : m === "humidity"
                            ? t("indoor.humidity")
                            : "PM2.5"}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {metric === "temp" && hasOutdoorSeries && (
                      <button
                        type="button"
                        onClick={() =>
                          setTempChartStyle((s) => (s === "lines" ? "bars" : "lines"))
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
                      >
                        {tempChartStyle === "lines"
                          ? t("indoor.viewBars")
                          : t("indoor.viewLines")}
                      </button>
                    )}

                    {device.stats24h && (
                      <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                        24h:{" "}
                        {device.stats24h.tempMin !== null && device.stats24h.tempMax !== null
                          ? `${formatTemp(device.stats24h.tempMin, units, false)}..${formatTemp(device.stats24h.tempMax, units)}`
                          : ""}{" "}
                        {device.stats24h.humidityMin !== null && device.stats24h.humidityMax !== null
                          ? `· ${Math.round(device.stats24h.humidityMin)}–${Math.round(device.stats24h.humidityMax)}%`
                          : ""}
                      </span>
                    )}
                  </div>
                </div>

                {(() => {
                  const chartTitle =
                    metric === "temp"
                      ? t("indoor.chartTitleTemp")
                      : metric === "humidity"
                        ? t("indoor.chartTitleHumidity")
                        : t("indoor.chartTitlePm25");
                  const swatchKind = metric === "temp" && tempChartStyle === "lines" ? "line" : "bar";
                  const outdoorRange =
                    outMinC !== null && outMaxC !== null
                      ? ` (${formatTemp(outMinC, units, false)}..${formatTemp(outMaxC, units)})`
                      : "";
                  const legend: ChartLegendItem[] =
                    metric === "temp"
                      ? [
                          {
                            label: t("indoor.legendHomeFull", { room: device.roomName }),
                            swatchClass: "bg-amber-400",
                            kind: swatchKind,
                          },
                          ...(hasOutdoorSeries
                            ? [
                                {
                                  label: `${t("indoor.legendOutsideFull")}${outdoorRange}`,
                                  swatchClass: "bg-sky-400",
                                  kind: swatchKind as "line" | "bar",
                                  active: showOutdoorLine,
                                  onClick: () => setShowOutdoorLine((v) => !v),
                                },
                              ]
                            : []),
                        ]
                      : metric === "humidity"
                        ? [
                            {
                              label: t("indoor.legendHumidityFull", { room: device.roomName }),
                              swatchClass: "bg-sky-400",
                              kind: "bar",
                            },
                          ]
                        : [
                            {
                              label: t("indoor.legendPm25Full", { room: device.roomName }),
                              swatchClass: "bg-amber-500",
                              kind: "bar",
                            },
                          ];

                  return (
                    <BarChartWithAxes
                      title={chartTitle}
                      unit={chartUnit}
                      bars={chartBars}
                      heightClass="h-28"
                      barColorClass={chartColor}
                      minZero={metric !== "temp"}
                      chartStyle={metric === "temp" ? tempChartStyle : "bars"}
                      showOverlay={metric === "temp" && showOutdoorLine}
                      legend={legend}
                    />
                  );
                })()}
                {metric === "temp" &&
                  history.some((pt) => pt.outdoorTemp !== null && pt.outdoorTemp !== undefined) && (
                    <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      {t("indoor.tempHint")}
                    </p>
                  )}
              </div>
            )}

            {device.hostHealth && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border)]/60 pt-2.5 text-[11px] text-[var(--ink-muted)] tabular-nums">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  {t("indoor.piHost")}:
                </span>
                {device.hostHealth.cpuTempC !== null && (
                  <span
                    className={
                      device.hostHealth.cpuTempC >= 70
                        ? "font-medium text-amber-500"
                        : undefined
                    }
                  >
                    CPU {device.hostHealth.cpuTempC}°C
                  </span>
                )}
                {device.hostHealth.uptimeSec !== null && (
                  <span>
                    · up{" "}
                    {device.hostHealth.uptimeSec >= 86400
                      ? `${Math.floor(device.hostHealth.uptimeSec / 86400)}d`
                      : `${Math.max(1, Math.floor(device.hostHealth.uptimeSec / 3600))}h`}
                  </span>
                )}
                {device.hostHealth.diskFreePct !== null && (
                  <span
                    className={
                      device.hostHealth.diskFreePct <= 15
                        ? "font-medium text-amber-500"
                        : undefined
                    }
                  >
                    · {t("indoor.piDiskFree", { pct: device.hostHealth.diskFreePct })}
                  </span>
                )}
                {device.hostHealth.load1m !== null && (
                  <span>· load {device.hostHealth.load1m.toFixed(2)}</span>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
