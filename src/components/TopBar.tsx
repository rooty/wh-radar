import { useQueries } from "@tanstack/react-query";
import { Columns2, Download, Flame, Monitor, Moon, Radio, Sun, WifiOff, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SUPPORTED_LANGS, normalizeLang } from "../../shared/i18n";
import { formatTemp } from "../../shared/units";
import type { ForecastData, Units } from "../../shared/weather";
import type { SavedLocation, ThemeMode, TimeFormat } from "../types/preferences";
import { SearchBar } from "./SearchBar";

const LANG_SHORT: Record<string, string> = {
  ru: "RU",
  en: "EN",
  uk: "UK",
  pl: "PL",
};

interface TopBarProps {
  activeLocation: SavedLocation;
  savedLocations: SavedLocation[];
  units: Units;
  theme: ThemeMode;
  timeFormat: TimeFormat;
  onSelectLocation: (loc: SavedLocation) => void;
  onRemoveLocation: (loc: SavedLocation) => void;
  onChangeUnits: (units: Units) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeTimeFormat: (fmt: TimeFormat) => void;
  onOpenCompare: () => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
  isOnline?: boolean;
}

export function TopBar({
  activeLocation,
  savedLocations,
  units,
  theme,
  timeFormat,
  onSelectLocation,
  onRemoveLocation,
  onChangeUnits,
  onChangeTheme,
  onChangeTimeFormat,
  onOpenCompare,
  canInstallPwa = false,
  onInstallPwa,
  isOnline = true,
}: TopBarProps) {
  const { t, i18n } = useTranslation();

  const previewQueries = useQueries({
    queries: savedLocations.map((loc) => ({
      queryKey: ["forecast", Math.round(loc.lat * 100) / 100, Math.round(loc.lon * 100) / 100],
      staleTime: 10 * 60 * 1000,
      queryFn: async () => {
        const res = await fetch(`/api/forecast?lat=${loc.lat}&lon=${loc.lon}`);
        if (!res.ok) throw new Error("Forecast error");
        return (await res.json()) as ForecastData;
      },
    })),
  });

  const cycleTheme = () => {
    const order: ThemeMode[] = ["auto", "light", "dark", "amber"];
    const next = order[(order.indexOf(theme) + 1) % order.length] ?? "auto";
    onChangeTheme(next);
  };

  const ThemeIcon =
    theme === "light" ? Sun : theme === "dark" ? Moon : theme === "amber" ? Flame : Monitor;
  const themeTitle =
    theme === "light"
      ? t("controls.themeLight")
      : theme === "dark"
        ? t("controls.themeDark")
        : theme === "amber"
          ? t("controls.themeAmber")
          : t("controls.themeAuto");

  return (
    <header className="border-b border-[var(--border)] bg-[var(--surface)]/85 backdrop-blur-md sticky top-0 z-30">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight">{t("app.title")}</span>
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500">
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    {t("pwa.offline")}
                  </span>
                )}
              </div>
              <p className="hidden text-xs text-[var(--ink-muted)] sm:block">{t("app.tagline")}</p>
            </div>
          </div>

          <SearchBar onSelect={onSelectLocation} />

          <div className="flex items-center gap-1.5">
            {canInstallPwa && onInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                title={t("pwa.installTitle")}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/20"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t("pwa.install")}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onChangeUnits(units === "metric" ? "imperial" : "metric")}
              title={t("controls.units")}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              {units === "metric" ? "°C" : "°F"}
            </button>

            <button
              type="button"
              onClick={() => onChangeTimeFormat(timeFormat === "24" ? "12" : "24")}
              title={t("controls.timeFormat")}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              {timeFormat === "24" ? "24h" : "12h"}
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              title={`${t("controls.theme")}: ${themeTitle}`}
              aria-label={`${t("controls.theme")}: ${themeTitle}`}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent)]"
            >
              <ThemeIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">{themeTitle}</span>
            </button>

            <label className="sr-only" htmlFor="lang-select">
              {t("lang.label")}
            </label>
            <select
              id="lang-select"
              value={normalizeLang(i18n.resolvedLanguage)}
              onChange={(e) => void i18n.changeLanguage(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs font-semibold text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            >
              {SUPPORTED_LANGS.map((l) => (
                <option key={l} value={l}>
                  {LANG_SHORT[l]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {savedLocations.length > 0 && (
          <nav
            aria-label={t("locations.saved")}
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {savedLocations.map((loc, idx) => {
              const active =
                loc.id === activeLocation.id ||
                (Math.abs(loc.lat - activeLocation.lat) < 0.02 &&
                  Math.abs(loc.lon - activeLocation.lon) < 0.02);
              const previewTemp = previewQueries[idx]?.data?.current.temperature;
              return (
                <div
                  key={loc.id}
                  className={`group inline-flex shrink-0 items-center rounded-lg border text-xs transition-colors ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)]/14 font-semibold text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectLocation(loc)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-left"
                  >
                    <span>{loc.name}</span>
                    {previewTemp !== undefined && (
                      <span className="tabular-nums opacity-75">
                        {formatTemp(previewTemp, units, false)}
                      </span>
                    )}
                  </button>
                  {savedLocations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveLocation(loc)}
                      aria-label={`${t("locations.remove")}: ${loc.name}`}
                      className="pr-2 text-[var(--ink-muted)] opacity-60 hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {savedLocations.length >= 2 && (
              <button
                type="button"
                onClick={onOpenCompare}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink)]"
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("compare.button")}</span>
              </button>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}
