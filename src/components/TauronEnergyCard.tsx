import { Calendar, Zap } from "lucide-react";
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

export function TauronEnergyCard() {
  const { t } = useTranslation();
  const energyQuery = useEnergyQuery();
  const data = energyQuery.data;

  if (!data || data.totalRows === 0 || !data.latestDate) return null;

  const avg7 = data.dailySeries.length > 0
    ? Math.round((data.last7DaysConsumed / Math.min(7, data.dailySeries.length)) * 10) / 10
    : 0;
  const maxDaily = Math.max(0.1, ...data.dailySeries.map((d) => d.consumed));
  const maxHourly = Math.max(0.1, ...data.latestDayHours.map((h) => h.consumed));
  const hasProduction =
    data.latestDayProduced > 0 || data.last7DaysProduced > 0 || data.currentMonthProduced > 0;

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
            {data.latestDayConsumed.toFixed(1)} {t("energy.kwh")}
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
            {data.last7DaysConsumed.toFixed(1)} {t("energy.kwh")}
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
            {data.currentMonthConsumed.toFixed(1)} {t("energy.kwh")}
            {data.prevMonthConsumed > 0 && (
              <span className="ml-1.5 text-xs font-normal text-[var(--ink-muted)]">
                · {t("energy.prevMonth", { val: data.prevMonthConsumed.toFixed(0) })}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {data.dailySeries.length > 1 && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>{t("energy.dailyChart")}</span>
            <span className="tabular-nums">
              {formatShortDate(data.dailySeries[0]!.date)} –{" "}
              {formatShortDate(data.dailySeries[data.dailySeries.length - 1]!.date)}
            </span>
          </div>
          <div className="flex h-16 items-end gap-1 rounded-2xl bg-[var(--surface-muted)] px-2.5 py-2">
            {data.dailySeries.map((day) => {
              const pct = Math.max(8, Math.round((day.consumed / maxDaily) * 100));
              return (
                <div
                  key={day.date}
                  title={`${formatShortDate(day.date)}: ${day.consumed.toFixed(2)} ${t("energy.kwh")}`}
                  className="group relative flex h-full flex-1 items-end"
                >
                  <div
                    className="w-full rounded-t bg-[var(--accent)]/80 transition-opacity group-hover:bg-[var(--accent)]"
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {data.latestDayHours.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>{t("energy.hourlyChart", { date: formatShortDate(data.latestDate) })}</span>
            <span className="tabular-nums">00:00 – 23:00</span>
          </div>
          <div className="flex h-12 items-end gap-0.5 rounded-2xl bg-[var(--surface-muted)] px-2.5 py-2">
            {data.latestDayHours.map((pt) => {
              const pct = Math.max(6, Math.round((pt.consumed / maxHourly) * 100));
              return (
                <div
                  key={pt.hour}
                  title={`${pt.hour}: ${pt.consumed.toFixed(3)} ${t("energy.kwh")}`}
                  className="flex h-full flex-1 items-end"
                >
                  <div
                    className="w-full rounded-t bg-amber-500/75 hover:bg-amber-400"
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
