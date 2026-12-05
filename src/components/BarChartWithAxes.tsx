import { useId, useState } from "react";

export interface BarDatum {
  key: string;
  xLabel: string;
  showXLabel: boolean;
  showXLabelDesktop?: boolean;
  value: number;
  overlayValue?: number | null;
  barValueLabel?: string;
  overlayValueLabel?: string;
  barDeltaLabel?: string;
  barDeltaClass?: string;
  detailText: string;
}

export interface ChartLegendItem {
  label: string;
  swatchClass: string;
  kind?: "bar" | "line";
  active?: boolean;
  onClick?: () => void;
}

function niceAxisMax(rawMax: number): number {
  if (rawMax <= 0) return 1;
  if (rawMax <= 2) return Math.ceil(rawMax * 2) / 2;
  if (rawMax <= 6) return Math.ceil(rawMax);
  if (rawMax <= 20) return Math.ceil(rawMax / 5) * 5;
  if (rawMax <= 100) return Math.ceil(rawMax / 10) * 10;
  return Math.ceil(rawMax / 100) * 100;
}

function formatAxisTick(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

function buildSvgSegments(
  coords: Array<{ x: number; y: number } | null>,
): string[] {
  const paths: string[] = [];
  let current: Array<{ x: number; y: number }> = [];
  for (const pt of coords) {
    if (pt) {
      current.push(pt);
    } else if (current.length > 0) {
      paths.push(
        current
          .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(2)}`)
          .join(" "),
      );
      current = [];
    }
  }
  if (current.length > 0) {
    paths.push(
      current
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(2)}`)
        .join(" "),
    );
  }
  return paths;
}

interface BarChartWithAxesProps {
  title: string;
  unit: string;
  bars: BarDatum[];
  heightClass: string;
  barColorClass: string;
  minZero?: boolean;
  chartStyle?: "bars" | "lines";
  showOverlay?: boolean;
  overlayStyle?: "line" | "grouped";
  overlayDashed?: boolean;
  deltaRowLabel?: string;
  legend?: ChartLegendItem[];
}

export function BarChartWithAxes({
  title,
  unit,
  bars,
  heightClass,
  barColorClass,
  minZero = true,
  chartStyle = "bars",
  showOverlay = true,
  overlayStyle = "line",
  overlayDashed = false,
  deltaRowLabel,
  legend,
}: BarChartWithAxesProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const gradientId = useId();
  const values = bars.map((b) => b.value);
  const overlayValues = showOverlay
    ? bars
        .map((b) => b.overlayValue)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
    : [];
  const allValues = [...values, ...overlayValues];
  const rawMax = Math.max(0.1, ...allValues);
  const minAll = Math.min(...allValues);
  const yMin = minZero && minAll >= 0 ? 0 : Math.floor(minAll - 1);
  const spanMax = Math.max(1, rawMax - yMin);
  const yTop = yMin + niceAxisMax(spanMax);
  const yMid = yMin + (yTop - yMin) / 2;

  const ySpan = Math.max(0.1, yTop - yMin);
  const toNorm = (v: number) => Math.max(0, Math.min(1, (v - yMin) / ySpan));
  const zeroPct = yMin < 0 && yTop > 0 ? toNorm(0) * 100 : null;
  const n = bars.length;

  const primaryCoords =
    n >= 2
      ? bars.map((b, idx) => ({
          x: ((idx + 0.5) / n) * 1000,
          y: (1 - toNorm(b.value)) * 100,
        }))
      : [];
  const primaryPaths = chartStyle === "lines" ? buildSvgSegments(primaryCoords) : [];
  const primaryAreaPath =
    chartStyle === "lines" && primaryCoords.length >= 2
      ? `${primaryPaths[0]} L${primaryCoords[primaryCoords.length - 1]!.x.toFixed(1)},100 L${primaryCoords[0]!.x.toFixed(1)},100 Z`
      : null;

  const useGroupedOverlay = chartStyle === "bars" && showOverlay && overlayStyle === "grouped";
  const showLineOverlay = showOverlay && overlayStyle === "line";

  const overlayCoords =
    showLineOverlay && overlayValues.length >= 2 && n >= 2
      ? bars.map((b, idx) =>
          typeof b.overlayValue === "number" && Number.isFinite(b.overlayValue)
            ? {
                x: ((idx + 0.5) / n) * 1000,
                y: (1 - toNorm(b.overlayValue)) * 100,
              }
            : null,
        )
      : [];
  const overlayPaths = buildSvgSegments(overlayCoords);

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <span className="font-medium text-[var(--ink)]/90">
          {title} <span className="font-normal opacity-75">({unit})</span>
        </span>
        <span className="font-medium text-[var(--ink-muted)] tabular-nums">
          max {Math.max(0.1, ...values).toFixed(1)} {unit}
        </span>
      </div>

      <div
        className={`rounded-2xl bg-[var(--surface-muted)] px-3 pb-2.5 ${
          legend && legend.length > 0 ? "pt-2.5" : "pt-7"
        }`}
      >
        {legend && legend.length > 0 && (
          <div className="mb-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-muted)]">
            {legend.map((item) => {
              const isInactive = item.active === false;
              const swatch =
                item.kind === "line" ? (
                  <span className={`inline-block h-0.5 w-3.5 rounded-full ${item.swatchClass}`} />
                ) : (
                  <span className={`inline-block h-2.5 w-2.5 rounded-xs ${item.swatchClass}`} />
                );
              if (item.onClick) {
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 transition-colors ${
                      isInactive
                        ? "border-[var(--border)] opacity-55 line-through"
                        : "border-[var(--border)]/80 bg-[var(--surface)]/60 text-[var(--ink)] hover:bg-[var(--surface)]"
                    }`}
                  >
                    {swatch}
                    <span>{item.label}</span>
                  </button>
                );
              }
              return (
                <span
                  key={item.label}
                  className={`inline-flex items-center gap-1.5 ${isInactive ? "opacity-55" : "text-[var(--ink)]/90"}`}
                >
                  {swatch}
                  <span>{item.label}</span>
                </span>
              );
            })}
          </div>
        )}
        <div className="flex items-stretch">
          <div
            className={`flex w-10 shrink-0 flex-col justify-between pr-2 text-right text-[10px] leading-none text-[var(--ink-muted)] tabular-nums ${heightClass}`}
          >
            <span>{formatAxisTick(yTop)}</span>
            <span>{formatAxisTick(yMid)}</span>
            <span>{formatAxisTick(yMin)}</span>
          </div>

          <div className={`relative flex-1 ${heightClass}`}>
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[var(--border)]" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--border)]" />
            {zeroPct !== null && (
              <div
                className="pointer-events-none absolute inset-x-0 border-t border-dotted border-sky-400/50"
                style={{ bottom: `${zeroPct}%` }}
              />
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 border-b border-[var(--border)]" />

            {(primaryPaths.length > 0 || overlayPaths.length > 0) && (
              <svg
                viewBox="0 0 1000 100"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-25 h-full w-full overflow-visible"
              >
                {primaryAreaPath && (
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                )}
                {primaryAreaPath && <path d={primaryAreaPath} fill={`url(#${gradientId})`} />}
                {primaryPaths.map((d, i) => (
                  <path
                    key={`p-${i}`}
                    d={d}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {overlayPaths.map((d, i) => (
                  <path
                    key={`o-${i}`}
                    d={d}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2"
                    strokeDasharray={overlayDashed ? "4 3" : undefined}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            )}

            <div className="relative z-20 flex h-full items-end gap-0.5 sm:gap-1">
              {bars.map((bar, idx) => {
                const norm = toNorm(bar.value);
                const pct = bar.value > yMin ? Math.max(3, Math.round(norm * 100)) : 0;
                const overlayPct =
                  showOverlay && typeof bar.overlayValue === "number" && Number.isFinite(bar.overlayValue)
                    ? toNorm(bar.overlayValue) * 100
                    : null;
                const isActive = activeKey === bar.key;
                const alignClass =
                  idx <= 1
                    ? "left-0"
                    : idx >= bars.length - 2
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2";
                return (
                  <button
                    key={bar.key}
                    type="button"
                    aria-label={bar.detailText}
                    onMouseEnter={() => setActiveKey(bar.key)}
                    onMouseLeave={() => setActiveKey((prev) => (prev === bar.key ? null : prev))}
                    onClick={() => setActiveKey((prev) => (prev === bar.key ? null : bar.key))}
                    className="group relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                  >
                    {isActive && (
                      <>
                        <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[var(--ink)]/20" />
                        <span
                          className={`pointer-events-none absolute -top-6 z-30 whitespace-nowrap rounded-md bg-[var(--ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--surface)] shadow-sm tabular-nums ${alignClass}`}
                        >
                          {bar.detailText}
                        </span>
                      </>
                    )}
                    {chartStyle === "lines" ? (
                      <span
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full bg-amber-400 transition-transform ${
                          isActive ? "h-2.5 w-2.5 ring-2 ring-[var(--ink)]" : "h-1.5 w-1.5"
                        }`}
                        style={{ bottom: `${norm * 100}%` }}
                      />
                    ) : useGroupedOverlay &&
                      typeof bar.overlayValue === "number" &&
                      Number.isFinite(bar.overlayValue) ? (
                      <div className="flex h-full w-full items-end gap-[2px]">
                        <div className="relative h-full flex-1">
                          {bar.barValueLabel && (
                            <span
                              className="pointer-events-none absolute left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-[9px] leading-none text-[var(--ink-muted)] tabular-nums sm:block"
                              style={{ bottom: `calc(${pct}% + 2px)` }}
                            >
                              {bar.barValueLabel}
                            </span>
                          )}
                          <div
                            className={`absolute inset-x-0 bottom-0 rounded-t transition-all ${barColorClass} ${
                              isActive ? "ring-1 ring-[var(--ink)]/50 brightness-110" : ""
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <div className="relative h-full flex-1">
                          {(() => {
                            const oVal = bar.overlayValue!;
                            const oNorm = toNorm(oVal);
                            const oPct = oVal > yMin ? Math.max(3, Math.round(oNorm * 100)) : 0;
                            return (
                              <>
                                {bar.overlayValueLabel && (
                                  <span
                                    className="pointer-events-none absolute left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-[9px] leading-none text-sky-400/90 tabular-nums sm:block"
                                    style={{ bottom: `calc(${oPct}% + 2px)` }}
                                  >
                                    {bar.overlayValueLabel}
                                  </span>
                                )}
                                <div
                                  className={`absolute inset-x-0 bottom-0 rounded-t bg-sky-400/80 transition-all group-hover:bg-sky-400 ${
                                    isActive ? "ring-1 ring-sky-200/70 brightness-110" : ""
                                  }`}
                                  style={{ height: `${oPct}%` }}
                                />
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    ) : (
                      <div className="relative h-full w-full">
                        {bar.barValueLabel && (
                          <span
                            className="pointer-events-none absolute left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-[9px] leading-none text-[var(--ink-muted)] tabular-nums sm:block"
                            style={{ bottom: `calc(${pct}% + 2px)` }}
                          >
                            {bar.barValueLabel}
                          </span>
                        )}
                        <div
                          className={`absolute inset-x-0 bottom-0 rounded-t transition-all ${barColorClass} ${
                            isActive ? "ring-1 ring-[var(--ink)]/50 brightness-110" : ""
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    )}
                    {showLineOverlay && overlayPct !== null && (
                      <span
                        className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 translate-y-1/2 rounded-full bg-sky-400 transition-transform ${
                          isActive ? "h-2.5 w-2.5 ring-2 ring-[var(--ink)]" : "h-1.5 w-1.5 opacity-85"
                        }`}
                        style={{ bottom: `${overlayPct}%` }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-1.5 flex items-center pl-10">
          <div className="flex flex-1 gap-0.5 sm:gap-1">
            {bars.map((bar) => {
              if (bar.showXLabel) {
                return (
                  <span
                    key={bar.key}
                    className="flex-1 text-center text-[10px] leading-none text-[var(--ink-muted)] tabular-nums"
                  >
                    {bar.xLabel}
                  </span>
                );
              }
              if (bar.showXLabelDesktop) {
                return (
                  <span
                    key={bar.key}
                    className="flex-1 text-center text-[10px] leading-none text-[var(--ink-muted)] tabular-nums"
                  >
                    <span className="hidden sm:inline">{bar.xLabel}</span>
                  </span>
                );
              }
              return (
                <span
                  key={bar.key}
                  className="flex-1 text-center text-[10px] leading-none text-[var(--ink-muted)] tabular-nums"
                />
              );
            })}
          </div>
        </div>

        {bars.some((b) => b.barDeltaLabel) && (
          <div className="mt-1 hidden items-center sm:flex">
            <span className="w-10 shrink-0 pr-2 text-right text-[9px] leading-none text-[var(--ink-muted)] opacity-80">
              {deltaRowLabel ?? ""}
            </span>
            <div className="flex flex-1 gap-0.5 sm:gap-1">
              {bars.map((bar) => (
                <span
                  key={`${bar.key}-delta`}
                  className={`flex-1 text-center text-[9px] font-semibold leading-none tabular-nums ${
                    bar.barDeltaClass ?? "text-[var(--ink-muted)]"
                  }`}
                >
                  {bar.barDeltaLabel ?? ""}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
