import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Lang } from "../../shared/i18n";
import type { IndoorApiResponse, IndoorControlInput } from "../../shared/indoor";
import type { TauronSummaryDTO } from "../../shared/tauron";
import type { ForecastData, GeoLocationResult } from "../../shared/weather";
import type { SavedLocation } from "../types/preferences";

export function useEnergyQuery(lat?: number, lon?: number) {
  const hasCoords =
    typeof lat === "number" && Number.isFinite(lat) && typeof lon === "number" && Number.isFinite(lon);
  const roundedLat = hasCoords ? Math.round(lat * 100) / 100 : null;
  const roundedLon = hasCoords ? Math.round(lon * 100) / 100 : null;

  return useQuery<TauronSummaryDTO>({
    queryKey: ["energy", roundedLat, roundedLon],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const qs = hasCoords ? `?lat=${lat}&lon=${lon}` : "";
      const res = await fetch(`/api/energy${qs}`);
      if (!res.ok) {
        throw new Error(`Energy error: ${res.status}`);
      }
      return (await res.json()) as TauronSummaryDTO;
    },
  });
}

export function useIndoorQuery(lat?: number, lon?: number) {
  const hasCoords =
    typeof lat === "number" && Number.isFinite(lat) && typeof lon === "number" && Number.isFinite(lon);
  const roundedLat = hasCoords ? Math.round(lat * 100) / 100 : null;
  const roundedLon = hasCoords ? Math.round(lon * 100) / 100 : null;

  return useQuery<IndoorApiResponse>({
    queryKey: ["indoor", roundedLat, roundedLon],
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
    queryFn: async () => {
      const qs = hasCoords ? `?lat=${lat}&lon=${lon}` : "";
      const res = await fetch(`/api/indoor${qs}`);
      if (!res.ok) {
        throw new Error(`Indoor error: ${res.status}`);
      }
      return (await res.json()) as IndoorApiResponse;
    },
  });
}

export class IndoorControlError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function useIndoorControlMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: { deviceId: string; input: IndoorControlInput }) => {
      const res = await fetch("/api/indoor/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: params.deviceId, ...params.input }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new IndoorControlError(body.error || `Error ${res.status}`, res.status);
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["indoor"] });
      for (const delay of [4000, 10000, 18000]) {
        window.setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: ["indoor"] });
        }, delay);
      }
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
