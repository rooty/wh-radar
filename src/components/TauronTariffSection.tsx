import { ArrowRightLeft, CheckCircle2, Info, Scale } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TauronTariffAnalysis, TauronTariffCode } from "../../shared/tauron";

interface TauronTariffSectionProps {
  analysis: TauronTariffAnalysis;
}

function niceAxisMaxPln(rawMax: number): number {
  if (rawMax <= 100) return Math.max(50, Math.ceil(rawMax / 20) * 20);
  if (rawMax <= 500) return Math.ceil(rawMax / 50) * 50;
  return Math.ceil(rawMax / 100) * 100;
}

function formatCompactYm(ym: string, isPartial: boolean, idx: number, total: number): string {
  const [y, m] = ym.split("-");
  const showYr = idx === 0 || idx === total - 1 || m === "01" || m === "12";
  const base = showYr && y && m ? `${m}.${y.slice(2)}` : m || ym;
  return isPartial ? `${base}*` : base;
}

function formatFullYm(ym: string): string {
  const [y, m] = ym.split("-");
  return y && m ? `${m}.${y}` : ym;
}

const TARIFF_BADGE_STYLES: Record<TauronTariffCode, string> = {
  G11: "bg-amber-500/18 text-amber-600 dark:text-amber-300",
  G12: "bg-sky-500/18 text-sky-600 dark:text-sky-300",
  G12w: "bg-emerald-500/18 text-emerald-600 dark:text-emerald-300",
};

export function TauronTariffSection({ analysis }: TauronTariffSectionProps) {
  const { t } = useTranslation();
  const [activeYm, setActiveYm] = useState<string | null>(null);

  const { recommendedTariff, switchSuggested, boundaryState, ratesUsed, thresholds, recentSummary, monthly } =
    analysis;

  if (monthly.length === 0) return null;

  const maxCost = Math.max(
    50,
    ...monthly.flatMap((m) => [m.g11Pln, m.g12Pln, m.g12wPln]),
  );
  const yTop = niceAxisMaxPln(maxCost);
  const yMid = Math.round(yTop / 2);

  const activeMonth = monthly.find((m) => m.ym === activeYm) ?? null;
  const toHeightPct = (pln: number) => Math.max(3, Math.min(100, Math.round((pln / yTop) * 100)));

  const g12Above = recentSummary.g12OffPeakPct >= thresholds.g12BreakevenPct;
  const g12wAbove = recentSummary.g12wOffPeakPct >= thresholds.g12wBreakevenPct;

  const bannerClasses =
    boundaryState === "switch_ready"
      ? "border-emerald-500/35 bg-emerald-500/10"
      : boundaryState === "near_boundary"
        ? "border-amber-500/35 bg-amber-500/10"
        : "border-[var(--border)] bg-[var(--surface-muted)]";

  const headline =
    boundaryState === "switch_ready"
      ? t("energy.tariffSwitchReady", { tariff: recommendedTariff })
      : boundaryState === "near_boundary"
        ? t("energy.tariffNearBoundary", { tariff: recentSummary.bestTariff })
        : t("energy.tariffStayG11");

  const subline =
    boundaryState === "switch_ready"
      ? t("energy.tariffSwitchDesc", {
          months: recentSummary.monthsCount,
          saveMo: Math.round(recentSummary.monthlyAvgSavingsPln),
          saveYr: recentSummary.annualizedSavingsPln,
        })
      : boundaryState === "near_boundary"
        ? t("energy.tariffNearDesc", { saveMo: Math.round(recentSummary.monthlyAvgSavingsPln) })
        : t("energy.tariffStayDesc");

  return (
    <div className="mt-5 border-t border-[var(--border)]/70 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          <h3 className="text-sm font-semibold">{t("energy.tariffTitle")}</h3>
        </div>
        <span className="rounded-lg bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
          {t("energy.tariffWins", {
            w: recentSummary.bestMonthWins.G12w,
            g12: recentSummary.bestMonthWins.G12,
            g11: recentSummary.bestMonthWins.G11,
          })}
        </span>
      </div>

      {/* Статус пересечения граничных условий */}
      <div className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 ${bannerClasses}`}>
        <div className="flex items-start gap-2.5">
          {switchSuggested ? (
            <ArrowRightLeft className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
          ) : boundaryState === "near_boundary" ? (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
          )}
          <div>
            <p className="text-xs font-semibold text-[var(--ink)]">{headline}</p>
            <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{subline}</p>
          </div>
        </div>
        {switchSuggested && (
          <span className="rounded-xl bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-600 tabular-nums dark:text-emerald-300">
            −{Math.round(recentSummary.monthlyAvgSavingsPln)} zł/{t("energy.mo")}
          </span>
        )}
      </div>

      {/* Два прогресс-бара граничных условий: G12 и G12w */}
      <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-sky-600 dark:text-sky-300">{t("energy.tariffG12Zone")}</span>
            <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              {t("energy.tariffTotal")}: {Math.round(recentSummary.g12Pln)} vs {Math.round(recentSummary.g11Pln)} zł
            </span>
          </div>
          <div className="relative mt-2 h-2 w-full rounded-full bg-[var(--border)]">
            <div
              className={`h-full rounded-full transition-all ${g12Above ? "bg-sky-400" : "bg-amber-400/70"}`}
              style={{ width: `${Math.min(100, recentSummary.g12OffPeakPct)}%` }}
            />
            <span
              title={`${t("energy.tariffThreshold")}: ${thresholds.g12BreakevenPct}%`}
              className="absolute -top-0.5 bottom-[-2px] w-0.5 bg-[var(--ink)]"
              style={{ left: `${Math.min(98, thresholds.g12BreakevenPct)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
            <span>
              {t("energy.tariffFact")}:{" "}
              <strong className="text-[var(--ink)]">{recentSummary.g12OffPeakPct}%</strong>
            </span>
            <span>
              {t("energy.tariffThreshold")}: <strong>{thresholds.g12BreakevenPct}%</strong>
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-emerald-600 dark:text-emerald-300">{t("energy.tariffG12wZone")}</span>
            <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              {t("energy.tariffTotal")}: {Math.round(recentSummary.g12wPln)} vs {Math.round(recentSummary.g11Pln)} zł
            </span>
          </div>
          <div className="relative mt-2 h-2 w-full rounded-full bg-[var(--border)]">
            <div
              className={`h-full rounded-full transition-all ${g12wAbove ? "bg-emerald-400" : "bg-amber-400/70"}`}
              style={{ width: `${Math.min(100, recentSummary.g12wOffPeakPct)}%` }}
            />
            <span
              title={`${t("energy.tariffThreshold")}: ${thresholds.g12wBreakevenPct}%`}
              className="absolute -top-0.5 bottom-[-2px] w-0.5 bg-[var(--ink)]"
              style={{ left: `${Math.min(98, thresholds.g12wBreakevenPct)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
            <span>
              {t("energy.tariffFact")}:{" "}
              <strong className="text-[var(--ink)]">{recentSummary.g12wOffPeakPct}%</strong>
            </span>
            <span>
              {t("energy.tariffThreshold")}: <strong>{thresholds.g12wBreakevenPct}%</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Отдельный график по месяцам: какой тариф был бы лучше */}
      <div className="mt-3">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--ink-muted)]">{t("energy.tariffMonthlyChart")}</span>
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] text-[var(--ink)]">
              <span className="h-2 w-2 rounded-xs bg-amber-500" />
              G11
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] text-sky-600 dark:text-sky-300">
              <span className="h-2 w-2 rounded-xs bg-sky-400" />
              G12
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] text-emerald-600 dark:text-emerald-300">
              <span className="h-2 w-2 rounded-xs bg-emerald-400" />
              G12w
            </span>
          </div>
          <span className="font-medium text-[var(--ink)] tabular-nums">
            {activeMonth
              ? `${formatFullYm(activeMonth.ym)}: ${t("energy.tariffBest")} ${activeMonth.bestTariff} (${Math.round(
                  activeMonth.bestTariff === "G12w"
                    ? activeMonth.g12wPln
                    : activeMonth.bestTariff === "G12"
                      ? activeMonth.g12Pln
                      : activeMonth.g11Pln,
                )} zł · G11 ${Math.round(activeMonth.g11Pln)}, G12 ${Math.round(activeMonth.g12Pln)}, G12w ${Math.round(
                  activeMonth.g12wPln,
                )} zł · −${Math.round(activeMonth.bestSavingsVsG11Pln)} zł)`
              : `max ${yTop} zł`}
          </span>
        </div>

        <div className="overflow-x-auto rounded-2xl bg-[var(--surface-muted)] px-3 pt-7 pb-2.5">
          <div className="min-w-[540px]">
            <div className="flex items-stretch">
              <div className="flex h-36 w-10 shrink-0 flex-col justify-between pr-2 text-right text-[10px] leading-none text-[var(--ink-muted)] tabular-nums">
                <span>{yTop}</span>
                <span>{yMid}</span>
                <span>0</span>
              </div>

              <div className="relative h-36 flex-1">
                <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[var(--border)]" />
                <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--border)]" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 border-b border-[var(--border)]" />

                <div className="relative z-20 flex h-full items-end gap-1.5">
                  {monthly.map((m, idx) => {
                    const isActive = activeYm === m.ym;
                    const alignClass =
                      idx <= 1
                        ? "left-0"
                        : idx >= monthly.length - 2
                          ? "right-0"
                          : "left-1/2 -translate-x-1/2";
                    const p11 = toHeightPct(m.g11Pln);
                    const p12 = toHeightPct(m.g12Pln);
                    const p12w = toHeightPct(m.g12wPln);
                    const winCost = Math.round(
                      m.bestTariff === "G12w" ? m.g12wPln : m.bestTariff === "G12" ? m.g12Pln : m.g11Pln,
                    );
                    const detail = `${formatFullYm(m.ym)}: ${m.bestTariff} ${winCost} zł (G11 ${Math.round(m.g11Pln)}, G12 ${Math.round(m.g12Pln)}, G12w ${Math.round(m.g12wPln)} · ${t("energy.tariffOffPeak")} ${m.g12wOffPeakPct}%)`;
                    return (
                      <button
                        key={m.ym}
                        type="button"
                        title={detail}
                        onMouseEnter={() => setActiveYm(m.ym)}
                        onMouseLeave={() => setActiveYm((prev) => (prev === m.ym ? null : prev))}
                        onClick={() => setActiveYm((prev) => (prev === m.ym ? null : m.ym))}
                        className="group relative flex h-full flex-1 items-end gap-[2px] focus:outline-none"
                      >
                        {isActive && (
                          <span
                            className={`pointer-events-none absolute -top-6 z-30 whitespace-nowrap rounded-md bg-[var(--ink)] px-2 py-0.5 text-[10px] font-medium text-[var(--surface)] shadow-sm tabular-nums ${alignClass}`}
                          >
                            {detail}
                          </span>
                        )}
                        <div className="relative h-full flex-1">
                          <div
                            className={`absolute inset-x-0 bottom-0 rounded-t bg-amber-500 transition-all ${
                              m.bestTariff === "G11" ? "opacity-100 ring-1 ring-amber-200/70" : "opacity-65 group-hover:opacity-90"
                            }`}
                            style={{ height: `${p11}%` }}
                          />
                        </div>
                        <div className="relative h-full flex-1">
                          <div
                            className={`absolute inset-x-0 bottom-0 rounded-t bg-sky-400 transition-all ${
                              m.bestTariff === "G12" ? "opacity-100 ring-1 ring-sky-200/70" : "opacity-65 group-hover:opacity-90"
                            }`}
                            style={{ height: `${p12}%` }}
                          />
                        </div>
                        <div className="relative h-full flex-1">
                          <div
                            className={`absolute inset-x-0 bottom-0 rounded-t bg-emerald-400 transition-all ${
                              m.bestTariff === "G12w" ? "opacity-100 ring-1 ring-emerald-200/70" : "opacity-65 group-hover:opacity-90"
                            }`}
                            style={{ height: `${p12w}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Месяцы */}
            <div className="mt-1.5 flex items-center pl-10">
              <div className="flex flex-1 gap-1.5">
                {monthly.map((m, idx) => (
                  <span
                    key={`${m.ym}-lbl`}
                    className="flex-1 text-center text-[10px] leading-none text-[var(--ink-muted)] tabular-nums"
                  >
                    {formatCompactYm(m.ym, m.isPartialMonth, idx, monthly.length)}
                  </span>
                ))}
              </div>
            </div>

            {/* Победитель в каждом месяце */}
            <div className="mt-1 flex items-center">
              <span className="w-10 shrink-0 pr-2 text-right text-[9px] leading-none text-[var(--ink-muted)] opacity-80">
                {t("energy.tariffBestRow")}
              </span>
              <div className="flex flex-1 gap-1.5">
                {monthly.map((m) => (
                  <span key={`${m.ym}-win`} className="flex flex-1 justify-center">
                    <span
                      className={`rounded px-1 py-0.5 text-[9px] font-semibold leading-none ${TARIFF_BADGE_STYLES[m.bestTariff]}`}
                    >
                      {m.bestTariff}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            {/* Экономия в zł относительно G11 */}
            <div className="mt-1 flex items-center">
              <span className="w-10 shrink-0 pr-2 text-right text-[9px] leading-none text-[var(--ink-muted)] opacity-80">
                {t("energy.tariffSaveRow")}
              </span>
              <div className="flex flex-1 gap-1.5">
                {monthly.map((m) => (
                  <span
                    key={`${m.ym}-save`}
                    className={`flex-1 text-center text-[9px] font-medium leading-none tabular-nums ${
                      m.bestSavingsVsG11Pln >= 1
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {m.bestSavingsVsG11Pln >= 1 ? `−${Math.round(m.bestSavingsVsG11Pln)}` : "0"}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <p className="mt-1.5 text-[11px] text-[var(--ink-muted)] opacity-85 tabular-nums">
          {t("energy.tariffRatesNote", {
            g11: ratesUsed.g11VarPln.toFixed(2),
            g12p: ratesUsed.g12PeakPln.toFixed(2),
            g12o: ratesUsed.g12OffPeakPln.toFixed(2),
            g12wp: ratesUsed.g12wPeakPln.toFixed(2),
            g12wo: ratesUsed.g12wOffPeakPln.toFixed(2),
            fix: ratesUsed.fixedMonthlyPln.toFixed(0),
          })}
        </p>
      </div>
    </div>
  );
}
