import { Droplets, Flower2, Sprout, ThermometerSnowflake } from "lucide-react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import { formatPrecip, formatTemp } from "../../shared/units";
import type { AirQuality, GardenMetrics, Units } from "../../shared/weather";

interface EnvironmentAndGardenProps {
  airQuality: AirQuality | null;
  garden?: GardenMetrics | null;
  units: Units;
}

function pollenSeverity(val: number): "low" | "moderate" | "high" {
  if (val >= 50) return "high";
  if (val >= 15) return "moderate";
  return "low";
}

export function EnvironmentAndGarden({ airQuality, garden, units }: EnvironmentAndGardenProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);
  const pollen = airQuality?.pollen;

  if (!pollen && !garden) return null;

  const pollenItems = pollen
    ? ([
        { key: "birch", val: pollen.birch },
        { key: "alder", val: pollen.alder },
        { key: "grass", val: pollen.grass },
        { key: "mugwort", val: pollen.mugwort },
        { key: "ragweed", val: pollen.ragweed },
      ].filter((item) => item.val !== null) as Array<{ key: string; val: number }>)
    : [];

  const maxPollen = pollen?.maxPollen ?? 0;
  const pollenLevel = pollenSeverity(maxPollen);

  const needsWater =
    garden &&
    (garden.soilMoisturePct !== null && garden.soilMoisturePct < 24) &&
    garden.precipNext48h < 2 &&
    (garden.evapotranspiration24h ?? 0) >= 1.5;

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {pollen && (
        <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flower2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              <h2 className="text-base font-semibold">{t("pollen.title")}</h2>
            </div>
            <span
              className={`rounded-lg px-2 py-0.5 text-xs font-medium ${
                pollenLevel === "high"
                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                  : pollenLevel === "moderate"
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {t(`pollen.${pollenLevel}`)}
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {pollenItems.map((item) => (
              <div key={item.key} className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
                <dt className="text-xs text-[var(--ink-muted)]">{t(`pollen.${item.key}`)}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                  {Math.round(item.val)}{" "}
                  <span className="text-xs font-normal text-[var(--ink-muted)]">
                    {t("pollen.unit")}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {garden && (
        <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sprout className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              <h2 className="text-base font-semibold">{t("garden.title")}</h2>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium ${
                garden.frostRisk
                  ? "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                  : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {garden.frostRisk && <ThermometerSnowflake className="h-3.5 w-3.5" />}
              {garden.frostRisk ? t("garden.frostAlert") : t("garden.frostOk")}
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
              <dt className="text-xs text-[var(--ink-muted)]">{t("garden.soil0")}</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                {garden.soilTemp0cm !== null ? formatTemp(garden.soilTemp0cm, units) : "—"}
              </dd>
            </div>
            <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
              <dt className="text-xs text-[var(--ink-muted)]">{t("garden.soil6")}</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                {garden.soilTemp6cm !== null ? formatTemp(garden.soilTemp6cm, units) : "—"}
              </dd>
            </div>
            <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
              <dt className="text-xs text-[var(--ink-muted)]">{t("garden.moisture")}</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                {garden.soilMoisturePct !== null ? `${garden.soilMoisturePct}%` : "—"}
              </dd>
            </div>
            <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5">
              <dt className="text-xs text-[var(--ink-muted)]">{t("garden.evap")}</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                {garden.evapotranspiration24h !== null
                  ? formatPrecip(garden.evapotranspiration24h, units, lang)
                  : "—"}
              </dd>
            </div>
            <div className="rounded-2xl bg-[var(--surface-muted)] px-3 py-2.5 col-span-2 sm:col-span-2">
              <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
                <Droplets className="h-3 w-3 text-sky-500" />
                {t("garden.precip48")}
              </dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums">
                {formatPrecip(garden.precipNext48h, units, lang)} ·{" "}
                <span className="text-xs font-normal text-[var(--ink-muted)]">
                  {needsWater ? t("garden.waterTip") : t("garden.noWaterTip")}
                </span>
              </dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}
