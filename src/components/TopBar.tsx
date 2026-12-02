import { Monitor, Moon, Radio, Sun, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SUPPORTED_LANGS, normalizeLang } from "../../shared/i18n";
import type { Units } from "../../shared/weather";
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
}: TopBarProps) {
  const { t, i18n } = useTranslation();

  const cycleTheme = () => {
    const order: ThemeMode[] = ["auto", "light", "dark"];
    const next = order[(order.indexOf(theme) + 1) % order.length] ?? "auto";
    onChangeTheme(next);
  };

  const ThemeIcon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const themeTitle =
    theme === "light"
      ? t("controls.themeLight")
      : theme === "dark"
        ? t("controls.themeDark")
        : t("controls.themeAuto");

  return (
    <header className="border-b border-[var(--border)] bg-[var(--surface)]/85 backdrop-blur-md sticky top-0 z-30">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-[var(--accent)]">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <span className="text-base font-bold tracking-tight">{t("app.title")}</span>
              <p className="hidden text-xs text-[var(--ink-muted)] sm:block">{t("app.tagline")}</p>
            </div>
          </div>

          <SearchBar onSelect={onSelectLocation} />

          <div className="flex items-center gap-1.5">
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
            {savedLocations.map((loc) => {
              const active =
                loc.id === activeLocation.id ||
                (Math.abs(loc.lat - activeLocation.lat) < 0.02 &&
                  Math.abs(loc.lon - activeLocation.lon) < 0.02);
              return (
                <div
                  key={loc.id}
                  className={`group inline-flex shrink-0 items-center rounded-lg border text-xs transition-colors ${
                    active
                      ? "border-[var(--accent)] bg-sky-500/12 font-semibold text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectLocation(loc)}
                    className="px-2.5 py-1 text-left"
                  >
                    {loc.name}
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
          </nav>
        )}
      </div>
    </header>
  );
}
