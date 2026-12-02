import { Loader2, LocateFixed, MapPin, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import type { GeoLocationResult } from "../../shared/weather";
import {
  detectBrowserLocation,
  useCitySearchQuery,
  useDebouncedValue,
} from "../hooks/useWeatherQueries";
import type { SavedLocation } from "../types/preferences";

interface SearchBarProps {
  onSelect: (location: SavedLocation) => void;
}

export function SearchBar({ onSelect }: SearchBarProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const debouncedQuery = useDebouncedValue(query, 260);
  const searchQuery = useCitySearchQuery(debouncedQuery, lang);
  const results = searchQuery.data ?? [];

  useEffect(() => {
    setHighlightIndex(0);
  }, [results]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const chooseResult = (item: GeoLocationResult) => {
    onSelect({
      id: item.id,
      name: item.name,
      country: item.country,
      admin1: item.admin1,
      lat: item.lat,
      lon: item.lon,
    });
    setQuery("");
    setOpen(false);
    setGeoError(null);
  };

  const handleGeolocate = async () => {
    setLocating(true);
    setGeoError(null);
    try {
      const loc = await detectBrowserLocation(lang, t("locations.myLocation"));
      onSelect(loc);
      setOpen(false);
    } catch (err) {
      const code = (err as { code?: number } | undefined)?.code;
      setGeoError(code === 1 ? t("search.geoDenied") : t("search.geoUnavailable"));
    } finally {
      setLocating(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = results[highlightIndex];
      if (target) chooseResult(target);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showDropdown = open && query.trim().length >= 2;

  return (
    <div ref={containerRef} className="relative flex-1 max-w-md">
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={t("search.placeholder")}
            aria-label={t("search.placeholder")}
            aria-expanded={showDropdown}
            aria-autocomplete="list"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-8 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setOpen(false);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink)]"
              aria-label="Clear"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleGeolocate()}
          disabled={locating}
          title={t("search.useLocation")}
          aria-label={t("search.useLocation")}
          className="inline-flex h-9.5 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <LocateFixed className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">
            {locating ? t("search.locating") : t("search.useLocation")}
          </span>
        </button>
      </div>

      {geoError && (
        <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400" role="status">
          {geoError}
        </p>
      )}

      {showDropdown && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-11 z-40 max-h-72 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg"
        >
          {searchQuery.isLoading ? (
            <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-[var(--ink-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t("search.searching")}</span>
            </div>
          ) : results.length === 0 ? (
            <div className="px-3 py-2.5 text-sm text-[var(--ink-muted)]">
              {t("search.noResults")}
            </div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === highlightIndex}
                onClick={() => chooseResult(item)}
                onMouseEnter={() => setHighlightIndex(idx)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  idx === highlightIndex
                    ? "bg-[var(--surface-muted)] text-[var(--ink)]"
                    : "text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                  <span className="truncate font-medium">{item.name}</span>
                  {(item.admin1 || item.country) && (
                    <span className="truncate text-xs text-[var(--ink-muted)]">
                      {[item.admin1, item.country].filter(Boolean).join(", ")}
                    </span>
                  )}
                </span>
                <span className="ml-2 shrink-0 text-xs tabular-nums text-[var(--ink-muted)]">
                  {item.lat.toFixed(2)}, {item.lon.toFixed(2)}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
