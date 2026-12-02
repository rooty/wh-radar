import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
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
  source: "workers-ai" | "openai-compat" | "template";
}

export function DailySummaryCard({ location, units }: DailySummaryCardProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);

  const query = useQuery<SummaryResponse>({
    queryKey: [
      "summary",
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
      });
      const res = await fetch(`/api/summary?${params.toString()}`);
      if (!res.ok) throw new Error("Summary fetch failed");
      return (await res.json()) as SummaryResponse;
    },
  });

  if (query.isError || !query.data) return null;

  const isLlm = query.data.source !== "template";

  return (
    <section className="flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 shadow-xs sm:px-5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-[var(--accent)]">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-[var(--ink-muted)]">{t("summary.title")}</h2>
          <span className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
            {isLlm ? t("summary.aiBadge") : t("summary.autoBadge")}
          </span>
        </div>
        <p className="mt-1 text-sm leading-relaxed text-[var(--ink)]">{query.data.summary}</p>
      </div>
    </section>
  );
}
