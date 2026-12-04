import { useState } from "react";

export interface BarDatum {
  key: string;
  xLabel: string;
  showXLabel: boolean;
  value: number;
  barValueLabel?: string;
  detailText: string;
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

interface BarChartWithAxesProps {
  title: string;
  unit: string;
  bars: BarDatum[];
  heightClass: string;
  barColorClass: string;
  minZero?: boolean;
}

export function BarChartWithAxes({
  title,
  unit,
  bars,
  heightClass,
  barColorClass,
  minZero = true,
}: BarChartWithAxesProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const values = bars.map((b) => b.value);
  const rawMax = Math.max(0.1, ...values);
  const rawMin = minZero ? 0 : Math.floor(Math.min(...values) - 1);
  const yMin = Math.max(0, rawMin);
  const spanMax = Math.max(1, rawMax - yMin);
  const yTop = yMin + niceAxisMax(spanMax);
  const yMid = yMin + (yTop - yMin) / 2;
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

      <div className="rounded-2xl bg-[var(--surface-muted)] px-3 pt-7 pb-2.5">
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
            <div className="pointer-events-none absolute inset-x-0 bottom-0 border-b border-[var(--border)]" />

            <div className="relative z-10 flex h-full items-end gap-0.5 sm:gap-1">
              {bars.map((bar, idx) => {
                const norm = (bar.value - yMin) / Math.max(0.1, yTop - yMin);
                const pct = bar.value > yMin ? Math.max(3, Math.round(norm * 100)) : 0;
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
                    title={bar.detailText}
                    onMouseEnter={() => setActiveKey(bar.key)}
                    onMouseLeave={() => setActiveKey((prev) => (prev === bar.key ? null : prev))}
                    onClick={() => setActiveKey((prev) => (prev === bar.key ? null : bar.key))}
                    className="group relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                  >
                    {isActive && (
                      <span
                        className={`pointer-events-none absolute -top-6 z-20 whitespace-nowrap rounded-md bg-[var(--ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--surface)] shadow-sm tabular-nums ${alignClass}`}
                      >
                        {bar.detailText}
                      </span>
                    )}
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

        <div className="mt-1.5 flex items-center pl-10">
          <div className="flex flex-1 gap-0.5 sm:gap-1">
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
