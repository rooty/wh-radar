import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bell, CloudRain, Loader2, RefreshCw } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLang } from "../shared/i18n";
import { CurrentWeatherCard } from "./components/CurrentWeatherCard";
import { DailyForecast } from "./components/DailyForecast";
import { HourlyForecast } from "./components/HourlyForecast";
import { TopBar } from "./components/TopBar";
import { usePreferences } from "./hooks/usePreferences";
import { useForecastQuery } from "./hooks/useWeatherQueries";

const RadarMap = lazy(() => import("./components/RadarMap").then((m) => ({ default: m.RadarMap })));
const AlertsPanel = lazy(() =>
  import("./components/AlertsPanel").then((m) => ({ default: m.AlertsPanel })),
);

type ActiveTab = "forecast" | "radar" | "alerts";

export default function App() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ActiveTab>("forecast");

  const {
    prefs,
    setUnits,
    setTheme,
    setTimeFormat,
    selectLocation,
    toggleSavedLocation,
    isLocationSaved,
  } = usePreferences();

  const { activeLocation, savedLocations, units, theme, timeFormat } = prefs;
  const lang = normalizeLang(i18n.resolvedLanguage);
  const forecastQuery = useForecastQuery(activeLocation.lat, activeLocation.lon);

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
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Навигация разделов */}
        <div className="mb-5 flex items-center gap-2">
          <TabButton
            active={tab === "forecast"}
            onClick={() => setTab("forecast")}
            label={t("nav.forecast")}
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
                  <HourlyForecast
                    hourly={forecastQuery.data.hourly}
                    units={units}
                    timeFormat={timeFormat}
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
