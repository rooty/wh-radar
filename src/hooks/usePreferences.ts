import { useCallback, useEffect, useState } from "react";
import type { Units } from "../../shared/weather";
import type { SavedLocation, ThemeMode, TimeFormat, UserPreferences } from "../types/preferences";

const STORAGE_KEY = "wh_radar_prefs_v1";

export const DEFAULT_LOCATION: SavedLocation = {
  id: "om:3086752",
  name: "Rudniki",
  admin1: "gmina Rędziny",
  country: "Poland",
  lat: 50.87851,
  lon: 19.24616,
};

const DEFAULT_PREFS: UserPreferences = {
  units: "metric",
  theme: "auto",
  timeFormat: "24",
  savedLocations: [DEFAULT_LOCATION],
  activeLocation: DEFAULT_LOCATION,
};

function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      units: parsed.units === "imperial" ? "imperial" : "metric",
      theme:
        parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "amber"
          ? parsed.theme
          : "auto",
      timeFormat: parsed.timeFormat === "12" ? "12" : "24",
      savedLocations:
        Array.isArray(parsed.savedLocations) && parsed.savedLocations.length > 0
          ? parsed.savedLocations
          : [DEFAULT_LOCATION],
      activeLocation:
        parsed.activeLocation &&
        typeof parsed.activeLocation.lat === "number" &&
        typeof parsed.activeLocation.lon === "number"
          ? parsed.activeLocation
          : DEFAULT_LOCATION,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function sameLocation(a: SavedLocation, b: SavedLocation): boolean {
  if (a.id === b.id) return true;
  return Math.abs(a.lat - b.lat) < 0.02 && Math.abs(a.lon - b.lon) < 0.02;
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<UserPreferences>(loadPreferences);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota issues
    }
  }, [prefs]);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const applyTheme = () => {
      const isAmber = prefs.theme === "amber";
      const isDark = isAmber || prefs.theme === "dark" || (prefs.theme === "auto" && media.matches);
      root.classList.toggle("dark", isDark);
      root.classList.toggle("theme-amber", isAmber);
    };

    applyTheme();
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [prefs.theme]);

  const setUnits = useCallback((units: Units) => {
    setPrefs((prev) => ({ ...prev, units }));
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    setPrefs((prev) => ({ ...prev, theme }));
  }, []);

  const setTimeFormat = useCallback((timeFormat: TimeFormat) => {
    setPrefs((prev) => ({ ...prev, timeFormat }));
  }, []);

  const selectLocation = useCallback((loc: SavedLocation) => {
    setPrefs((prev) => ({ ...prev, activeLocation: loc }));
  }, []);

  const toggleSavedLocation = useCallback((loc: SavedLocation) => {
    setPrefs((prev) => {
      const existing = prev.savedLocations.find((item) => sameLocation(item, loc));
      if (existing) {
        const nextSaved = prev.savedLocations.filter((item) => !sameLocation(item, loc));
        if (existing.dbId) {
          void fetch(`/api/locations/${existing.dbId}`, { method: "DELETE" }).catch(() => {});
        }
        return { ...prev, savedLocations: nextSaved };
      }

      void fetch("/api/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: loc.name, lat: loc.lat, lon: loc.lon }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { location?: { id: number } } | null) => {
          const dbId = data?.location?.id;
          if (!dbId) return;
          setPrefs((curr) => ({
            ...curr,
            savedLocations: curr.savedLocations.map((item) =>
              sameLocation(item, loc) ? { ...item, dbId } : item,
            ),
          }));
        })
        .catch(() => {});

      const nextSaved = [loc, ...prev.savedLocations.slice(0, 9)];
      return { ...prev, savedLocations: nextSaved };
    });
  }, []);

  const mergeRemoteLocations = useCallback(
    (remote: Array<{ id: number; name: string; lat: number; lon: number }>) => {
      if (remote.length === 0) return;
      setPrefs((prev) => {
        const merged = [...prev.savedLocations];
        for (const r of remote) {
          const candidate: SavedLocation = {
            id: `db:${r.id}`,
            dbId: r.id,
            name: r.name,
            lat: r.lat,
            lon: r.lon,
          };
          const matchIdx = merged.findIndex((item) => sameLocation(item, candidate));
          if (matchIdx >= 0) {
            merged[matchIdx] = { ...merged[matchIdx]!, dbId: r.id };
          } else {
            merged.push(candidate);
          }
        }
        return { ...prev, savedLocations: merged.slice(0, 10) };
      });
    },
    [],
  );

  const isLocationSaved = useCallback(
    (loc: SavedLocation) => prefs.savedLocations.some((item) => sameLocation(item, loc)),
    [prefs.savedLocations],
  );

  return {
    prefs,
    setUnits,
    setTheme,
    setTimeFormat,
    selectLocation,
    toggleSavedLocation,
    mergeRemoteLocations,
    isLocationSaved,
  };
}
