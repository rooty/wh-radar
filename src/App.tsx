import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bell, CloudRain, Home, Loader2, RefreshCw, WifiOff } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../shared/i18n";
import { CompareModal } from "./components/CompareModal";
import { CurrentWeatherCard } from "./components/CurrentWeatherCard";
import { DailyForecast } from "./components/DailyForecast";
import { DailySummaryCard } from "./components/DailySummaryCard";
import { EnvironmentAndGarden } from "./components/EnvironmentAndGarden";
import { HomeEnergySummaryStrip } from "./components/HomeEnergySummaryStrip";
import { HourlyForecast } from "./components/HourlyForecast";
import { IndoorAirCard } from "./components/IndoorAirCard";
import { NowcastStrip } from "./components/NowcastStrip";
import { TauronEnergyCard } from "./components/TauronEnergyCard";
import { TopBar } from "./components/TopBar";
import { usePreferences } from "./hooks/usePreferences";
import { usePwa } from "./hooks/usePwa";
import { useForecastQuery } from "./hooks/useWeatherQueries";

const RadarMap = lazy(() => import("./components/RadarMap").then((m) => ({ default: m.RadarMap })));
const AlertsPanel = lazy(() =>
  import("./components/AlertsPanel").then((m) => ({ default: m.AlertsPanel })),
);

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        colorScheme?: "light" | "dark";
        ready: () => void;
        expand: () => void;
      };
    };
  }
}

type ActiveTab = "forecast" | "home" | "radar" | "alerts";

function resolveInitialTab(): ActiveTab {
  if (typeof window === "undefined") return "forecast";
  const raw = new URLSearchParams(window.location.search).get("tab");
  if (raw === "home" || raw === "radar" || raw === "alerts" || raw === "forecast") {
    return raw;
  }
  return "forecast";
}

export default function App() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ActiveTab>(resolveInitialTab);
  const [compareOpen, setCompareOpen] = useState(false);
  const pwa = usePwa();

  const {
    prefs,
    setUnits,
    setTheme,
    setTimeFormat,
    selectLocation,
    toggleSavedLocation,
    mergeRemoteLocations,
    isLocationSaved,
  } = usePreferences();

  const { activeLocation, savedLocations, units, theme, timeFormat } = prefs;
  const lang = normalizeLang(i18n.resolvedLanguage);
  const forecastQuery = useForecastQuery(activeLocation.lat, activeLocation.lon);

  // Инициализация Telegram Mini App и авто-вход по initData
  useEffect(() => {
    const wa = window.Telegram?.WebApp;
    if (!wa) return;
    wa.ready();
    wa.expand();
    if (wa.colorScheme && prefs.theme === "auto") {
      document.documentElement.classList.toggle("dark", wa.colorScheme === "dark");
    }
    if (wa.initData) {
      void fetch("/api/auth/telegram-webapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: wa.initData }),
      })
        .then((res) => {
          if (res.ok) {
            void queryClient.invalidateQueries({ queryKey: ["me"] });
            void queryClient.invalidateQueries({ queryKey: ["alerts"] });
          }
        })
        .catch(() => {});
    }
  }, [prefs.theme, queryClient]);

  // Загрузка сохранённых мест с сервера (D1)
  useEffect(() => {
    void fetch("/api/me")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            locations?: Array<{ id: number; name: string; lat: number; lon: number }>;
          } | null,
        ) => {
          if (data?.locations) {
            mergeRemoteLocations(data.locations);
          }
        },
      )
      .catch(() => {});
  }, [mergeRemoteLocations]);

  // Восстановление сессии по одноразовой ссылке из Telegram (/site)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const restoreToken = params.get("restore");
    if (!restoreToken) return;

    params.delete("restore");
    const nextSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", cleanUrl);

    void fetch("/api/auth/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: restoreToken }),
    })
      .then((res) => {
        if (res.ok) {
          void queryClient.invalidateQueries({ queryKey: ["me"] });
          void queryClient.invalidateQueries({ queryKey: ["alerts"] });
          setTab("alerts");
        }
      })
      .catch(() => {});
  }, [queryClient]);

  // Синхронизируем язык и единицы измерения с сервером для корректных Telegram-уведомлений
  useEffect(() => {
    void fetch("/api/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lang, units }),
    }).catch(() => {});
  }, [lang, units]);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <TopBar
        activeLocation={activeLocation}
        savedLocations={savedLocations}
        units={units}
        theme={theme}
        timeFormat={timeFormat}
        onSelectLocation={(loc) => {
          selectLocation(loc);
        }}
        onRemoveLocation={toggleSavedLocation}
        onChangeUnits={setUnits}
        onChangeTheme={setTheme}
        onChangeTimeFormat={setTimeFormat}
        onOpenCompare={() => setCompareOpen(true)}
        canInstallPwa={pwa.canInstall}
        onInstallPwa={() => void pwa.promptInstall()}
        isOnline={pwa.isOnline}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {!pwa.isOnline && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-600 dark:text-amber-300">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t("pwa.offlineBanner")}</span>
          </div>
        )}

        {pwa.hasUpdate && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-3.5 py-2 text-xs">
            <span className="font-medium text-[var(--ink)]">{t("pwa.updateBanner")}</span>
            <button
              type="button"
              onClick={pwa.applyUpdate}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 font-semibold text-white transition-opacity hover:opacity-90"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {t("pwa.updateBtn")}
            </button>
          </div>
        )}

        <div className="mb-5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <TabButton
            active={tab === "forecast"}
            onClick={() => setTab("forecast")}
            label={t("nav.forecast")}
          />
          <TabButton
            active={tab === "home"}
            onClick={() => setTab("home")}
            icon={<Home className="h-4 w-4" aria-hidden="true" />}
            label={t("nav.home")}
          />
          <TabButton
            active={tab === "radar"}
            onClick={() => setTab("radar")}
            icon={<CloudRain className="h-4 w-4" aria-hidden="true" />}
            label={t("nav.radar")}
          />
          <TabButton
            active={tab === "alerts"}
            onClick={() => setTab("alerts")}
            icon={<Bell className="h-4 w-4" aria-hidden="true" />}
            label={t("nav.alerts")}
          />
        </div>

        {tab === "forecast" && (
          <>
            {forecastQuery.isLoading ? (
              <ForecastSkeleton label={t("weather.loading")} />
            ) : forecastQuery.isError || !forecastQuery.data ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
                <AlertTriangle className="h-8 w-8 text-amber-500" aria-hidden="true" />
                <p className="text-sm font-medium">{t("weather.error")}</p>
                <button
                  type="button"
                  onClick={() => void forecastQuery.refetch()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  <RefreshCw className="h-4 w-4" />
                  {t("weather.retry")}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="flex flex-col gap-6 lg:col-span-8">
                  <DailySummaryCard location={activeLocation} units={units} />
                  <CurrentWeatherCard
                    location={activeLocation}
                    forecast={forecastQuery.data}
                    units={units}
                    timeFormat={timeFormat}
                    isSaved={isLocationSaved(activeLocation)}
                    isRefreshing={forecastQuery.isFetching}
                    onToggleSave={() => toggleSavedLocation(activeLocation)}
                    onRefresh={() => void forecastQuery.refetch()}
                  />
                  <HomeEnergySummaryStrip
                    units={units}
                    outdoorPm25={forecastQuery.data.airQuality?.pm25 ?? null}
                    lat={activeLocation.lat}
                    lon={activeLocation.lon}
                    onOpenHome={() => setTab("home")}
                  />
                  <NowcastStrip
                    minutely15={forecastQuery.data.minutely15}
                    units={units}
                    timeFormat={timeFormat}
                  />
                  <HourlyForecast
                    hourly={forecastQuery.data.hourly}
                    units={units}
                    timeFormat={timeFormat}
                  />
                  <EnvironmentAndGarden
                    airQuality={forecastQuery.data.airQuality}
                    garden={forecastQuery.data.garden}
                    units={units}
                  />
                </div>

                <div className="lg:col-span-4">
                  <DailyForecast
                    daily={forecastQuery.data.daily}
                    units={units}
                    timeFormat={timeFormat}
                  />
                </div>
              </div>
            )}
          </>
        )}

        {tab === "home" && (
          <div className="flex flex-col gap-6">
            <IndoorAirCard
              units={units}
              timeFormat={timeFormat}
              lat={activeLocation.lat}
              lon={activeLocation.lon}
              outdoorTemp={forecastQuery.data?.current.temperature ?? null}
              outdoorPm25={forecastQuery.data?.airQuality?.pm25 ?? null}
              onOpenAlerts={() => setTab("alerts")}
            />
            <TauronEnergyCard
              lat={activeLocation.lat}
              lon={activeLocation.lon}
              units={units}
            />
          </div>
        )}

        {tab === "radar" && (
          <Suspense fallback={<TabFallback />}>
            <RadarMap activeLocation={activeLocation} theme={theme} timeFormat={timeFormat} />
          </Suspense>
        )}

        {tab === "alerts" && (
          <Suspense fallback={<TabFallback />}>
            <AlertsPanel activeLocation={activeLocation} units={units} />
          </Suspense>
        )}
      </main>

      <CompareModal
        open={compareOpen}
        locations={savedLocations}
        units={units}
        onSelectLocation={selectLocation}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-[var(--ink)] text-[var(--surface)]"
          : "bg-[var(--surface)] text-[var(--ink-muted)] border border-[var(--border)] hover:text-[var(--ink)]"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function TabFallback() {
  return (
    <div className="flex h-64 items-center justify-center rounded-3xl border border-[var(--border)] bg-[var(--surface)]">
      <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
    </div>
  );
}

function ForecastSkeleton({ label }: { label: string }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12" aria-busy="true">
      <div className="flex flex-col gap-6 lg:col-span-8">
        <div className="flex h-64 items-center justify-center rounded-3xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center gap-2 text-sm text-[var(--ink-muted)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
            <span>{label}</span>
          </div>
        </div>
        <div className="h-60 animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--surface)]" />
      </div>
      <div className="h-[32rem] animate-pulse rounded-3xl border border-[var(--border)] bg-[var(--surface)] lg:col-span-4" />
    </div>
  );
}
