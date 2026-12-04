import { useQuery } from "@tanstack/react-query";
import { Flower2, Home, Shirt, Sparkles, Sprout } from "lucide-react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import type { Units } from "../../shared/weather";
import type { SavedLocation } from "../types/preferences";

interface DailySummaryCardProps {
  location: SavedLocation;
  units: Units;
}

interface SummaryResponse {
  summary: string;
  sections?: {
    dayClothing: string;
    weekGarden: string;
    airAllergens: string;
    homeEnergy?: string;
  };
  source: "workers-ai" | "openai-compat" | "template";
}

export function DailySummaryCard({ location, units }: DailySummaryCardProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);

  const query = useQuery<SummaryResponse>({
    queryKey: [
      "summary-v5",
      Math.round(location.lat * 100) / 100,
      Math.round(location.lon * 100) / 100,
      lang,
      units,
    ],
    staleTime: 15 * 60 * 1000,
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: String(location.lat),
        lon: String(location.lon),
        name: location.name,
        lang,
        units,
        v: "6",
      });
      const res = await fetch(`/api/summary?${params.toString()}`);
      if (!res.ok) throw new Error("Summary fetch failed");
      return (await res.json()) as SummaryResponse;
    },
  });

  if (query.isLoading) {
    return (
      <section className="h-28 animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--surface)]" />
    );
  }

  if (query.isError || !query.data) return null;

  const isLlm = query.data.source !== "template";
  const sections = query.data.sections;

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/14 text-[var(--accent)]">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2 className="text-sm font-semibold">{t("summary.title")}</h2>
        <span className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
          {isLlm ? t("summary.aiBadge") : t("summary.autoBadge")}
        </span>
      </div>

      {sections ? (
        <div
          className={`mt-4 grid grid-cols-1 gap-3 ${
            sections.homeEnergy ? "md:grid-cols-2 lg:grid-cols-4" : "md:grid-cols-3"
          }`}
        >
          <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
              <Shirt className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
              <span>{t("summary.clothingTitle")}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink)]">
              {sections.dayClothing}
            </p>
          </div>

          <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
              <Sprout className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <span>{t("summary.gardenWeekTitle")}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink)]">
              {sections.weekGarden}
            </p>
          </div>

          <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
              <Flower2 className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>{t("summary.allergensTitle")}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink)]">
              {sections.airAllergens}
            </p>
          </div>

          {sections.homeEnergy && (
            <div className="rounded-2xl bg-[var(--surface-muted)] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
                <Home className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>{t("summary.homeEnergyTitle")}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink)]">
                {sections.homeEnergy}
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-[var(--ink)]">{query.data.summary}</p>
      )}
    </section>
  );
}
