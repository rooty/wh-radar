import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../../shared/i18n";
import type { RadarMetadata } from "../../shared/radar";
import type { SavedLocation, ThemeMode, TimeFormat } from "../types/preferences";

interface RadarMapProps {
  activeLocation: SavedLocation;
  theme: ThemeMode;
  timeFormat: TimeFormat;
}

const LOCALE_MAP = {
  ru: "ru-RU",
  en: "en-US",
  uk: "uk-UA",
  pl: "pl-PL",
} as const;

function useIsDark(theme: ThemeMode): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const update = () => setDark(document.documentElement.classList.contains("dark"));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [theme]);
  return dark;
}

export function RadarMap({ activeLocation, theme, timeFormat }: RadarMapProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);
  const isDark = useIsDark(theme);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const radarLayersRef = useRef<Map<string, L.TileLayer>>(new Map());

  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const radarQuery = useQuery<RadarMetadata>({
    queryKey: ["radar"],
    staleTime: 2 * 60 * 1000,
    queryFn: async () => {
      const res = await fetch("/api/radar");
      if (!res.ok) throw new Error("Radar fetch failed");
      return (await res.json()) as RadarMetadata;
    },
  });

  const frames = useMemo(() => radarQuery.data?.frames ?? [], [radarQuery.data]);
  const host = radarQuery.data?.host ?? "https://tilecache.rainviewer.com";

  // По умолчанию показываем последний наблюдаемый кадр
  useEffect(() => {
    if (frames.length === 0) return;
    let lastPastIdx = frames.length - 1;
    for (let i = frames.length - 1; i >= 0; i--) {
      if (frames[i]?.kind === "past") {
        lastPastIdx = i;
        break;
      }
    }
    setFrameIndex(lastPastIdx);
  }, [frames]);

  // Инициализация Leaflet-карты
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [activeLocation.lat, activeLocation.lon],
      zoom: 7,
      minZoom: 3,
      maxZoom: 12,
      attributionControl: true,
    });
    mapRef.current = map;

    const marker = L.circleMarker([activeLocation.lat, activeLocation.lon], {
      radius: 7,
      color: "#ffffff",
      weight: 2,
      fillColor: theme === "amber" ? "#f97316" : "#0b6ef6",
      fillOpacity: 1,
    }).addTo(map);
    markerRef.current = marker;

    return () => {
      radarLayersRef.current.clear();
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Обновление центра карты при смене города
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    map.setView([activeLocation.lat, activeLocation.lon], map.getZoom(), { animate: true });
    marker.setLatLng([activeLocation.lat, activeLocation.lon]);
    marker.setStyle({ fillColor: theme === "amber" ? "#f97316" : "#0b6ef6" });
  }, [activeLocation.lat, activeLocation.lon, theme]);

  // Смена подложки при переключении светлой/тёмной темы
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }
    const layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      className: isDark ? "wh-dark-basemap" : "",
    }).addTo(map);
    layer.bringToBack();
    baseLayerRef.current = layer;
  }, [isDark]);

  // Управление слоями радара (предсоздаём слои и меняем opacity без мигания)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || frames.length === 0) return;

    const existing = radarLayersRef.current;
    const activePaths = new Set(frames.map((f) => f.path));

    for (const [path, layer] of existing.entries()) {
      if (!activePaths.has(path)) {
        map.removeLayer(layer);
        existing.delete(path);
      }
    }

    const currentFrame = frames[Math.min(frameIndex, frames.length - 1)];
    if (!currentFrame) return;

    // Добавляем текущий и следующий кадр для плавной анимации
    const preloadIndices = [
      frameIndex,
      (frameIndex + 1) % frames.length,
    ];
    for (const idx of preloadIndices) {
      const f = frames[idx];
      if (!f || existing.has(f.path)) continue;
      const tileUrl = `${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`;
      const layer = L.tileLayer(tileUrl, {
        tileSize: 256,
        maxNativeZoom: 7,
        maxZoom: 12,
        opacity: 0,
        zIndex: 10,
      }).addTo(map);
      existing.set(f.path, layer);
    }

    for (const [path, layer] of existing.entries()) {
      layer.setOpacity(path === currentFrame.path ? 0.72 : 0);
    }
  }, [frames, frameIndex, host]);

  // Автовоспроизведение кадров
  useEffect(() => {
    if (!playing || frames.length <= 1) return;
    const timer = window.setInterval(() => {
      setFrameIndex((i) => (i + 1) % frames.length);
    }, 650);
    return () => window.clearInterval(timer);
  }, [playing, frames.length]);

  const currentFrame = frames[Math.min(frameIndex, Math.max(0, frames.length - 1))];
  const formattedTime = currentFrame
    ? new Intl.DateTimeFormat(LOCALE_MAP[lang], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: timeFormat === "12",
      }).format(new Date(currentFrame.time * 1000))
    : "—";

  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-base font-semibold">
            {t("radar.title")} — {activeLocation.name}
          </h2>
          <p className="text-xs text-[var(--ink-muted)]">{t("radar.subtitle")}</p>
        </div>

        {/* Легенда интенсивности */}
        <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
            {t("radar.light")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
            {t("radar.moderate")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            {t("radar.heavy")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            {t("radar.storm")}
          </span>
        </div>
      </div>

      <div className="relative h-[440px] w-full sm:h-[520px]">
        <div ref={mapContainerRef} className="h-full w-full z-0" />

        {radarQuery.isLoading && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[var(--surface)]/60 backdrop-blur-xs">
            <div className="flex items-center gap-2 rounded-xl bg-[var(--surface)] px-4 py-2 text-sm shadow">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              <span>{t("radar.loading")}</span>
            </div>
          </div>
        )}

        {radarQuery.isError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--surface)]/80">
            <div className="flex items-center gap-2 rounded-xl bg-[var(--surface)] px-4 py-2 text-sm text-rose-600 shadow">
              <AlertTriangle className="h-4 w-4" />
              <span>{t("radar.error")}</span>
            </div>
          </div>
        )}
      </div>

      {/* Панель управления таймлайном */}
      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 sm:px-6">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setFrameIndex((i) => (i - 1 + frames.length) % Math.max(1, frames.length));
            }}
            disabled={frames.length === 0}
            aria-label={t("radar.prev")}
            className="rounded-xl border border-[var(--border)] p-2 text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            disabled={frames.length <= 1}
            aria-label={playing ? t("radar.pause") : t("radar.play")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{playing ? t("radar.pause") : t("radar.play")}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setFrameIndex((i) => (i + 1) % Math.max(1, frames.length));
            }}
            disabled={frames.length === 0}
            aria-label={t("radar.next")}
            className="rounded-xl border border-[var(--border)] p-2 text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={Math.min(frameIndex, Math.max(0, frames.length - 1))}
          onChange={(e) => {
            setPlaying(false);
            setFrameIndex(Number(e.target.value));
          }}
          disabled={frames.length <= 1}
          className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)]"
          aria-label={t("radar.title")}
        />

        <div className="flex items-center gap-2 text-xs tabular-nums">
          <span className="font-semibold">{formattedTime}</span>
          {currentFrame && (
            <span
              className={`rounded-md px-2 py-0.5 font-medium ${
                currentFrame.kind === "nowcast"
                  ? "bg-sky-500/15 text-[var(--accent)]"
                  : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
              }`}
            >
              {currentFrame.kind === "nowcast" ? t("radar.nowcast") : t("radar.past")}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
