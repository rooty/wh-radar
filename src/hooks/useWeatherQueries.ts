import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Lang } from "../../shared/i18n";
import type { IndoorApiResponse } from "../../shared/indoor";
import type { TauronSummaryDTO } from "../../shared/tauron";
import type { ForecastData, GeoLocationResult } from "../../shared/weather";
import type { SavedLocation } from "../types/preferences";

export function useEnergyQuery() {
  return useQuery<TauronSummaryDTO>({
    queryKey: ["energy"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const res = await fetch("/api/energy");
      if (!res.ok) {
        throw new Error(`Energy error: ${res.status}`);
      }
      return (await res.json()) as TauronSummaryDTO;
    },
  });
}

export function useIndoorQuery() {
  return useQuery<IndoorApiResponse>({
    queryKey: ["indoor"],
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
    queryFn: async () => {
      const res = await fetch("/api/indoor");
      if (!res.ok) {
        throw new Error(`Indoor error: ${res.status}`);
      }
      return (await res.json()) as IndoorApiResponse;
    },
  });
}

export function useForecastQuery(lat: number, lon: number) {
  return useQuery<ForecastData>({
    queryKey: ["forecast", Math.round(lat * 100) / 100, Math.round(lon * 100) / 100],
    queryFn: async () => {
      const res = await fetch(`/api/forecast?lat=${lat}&lon=${lon}`);
      if (!res.ok) {
        throw new Error(`Forecast error: ${res.status}`);
      }
      return (await res.json()) as ForecastData;
    },
  });
}

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function useCitySearchQuery(query: string, lang: Lang) {
  const trimmed = query.trim();
  return useQuery<GeoLocationResult[]>({
    queryKey: ["geocode", trimmed.toLowerCase(), lang],
    enabled: trimmed.length >= 2,
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const res = await fetch(
        `/api/geocode?q=${encodeURIComponent(trimmed)}&lang=${encodeURIComponent(lang)}`,
      );
      if (!res.ok) {
        throw new Error(`Geocode error: ${res.status}`);
      }
      const data = (await res.json()) as { results: GeoLocationResult[] };
      return data.results;
    },
  });
}

export async function detectBrowserLocation(
  lang: Lang,
  fallbackName: string,
): Promise<SavedLocation> {
  if (!("geolocation" in navigator)) {
    throw new Error("geo_unavailable");
  }

  const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 5 * 60 * 1000,
    });
  });

  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;

  try {
    const res = await fetch(`/api/reverse-geocode?lat=${lat}&lon=${lon}&lang=${lang}`);
    if (res.ok) {
      const body = (await res.json()) as { result: GeoLocationResult | null };
      if (body.result) {
        return {
          id: body.result.id,
          name: body.result.name,
          country: body.result.country,
          admin1: body.result.admin1,
          lat,
          lon,
          isCurrent: true,
        };
      }
    }
  } catch {
    // Fallback below
  }

  return {
    id: `geo:${lat.toFixed(3)},${lon.toFixed(3)}`,
    name: `${fallbackName} (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
    lat,
    lon,
    isCurrent: true,
  };
}
