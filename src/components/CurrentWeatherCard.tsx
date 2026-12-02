import {
  Cloud,
  Droplets,
  Gauge,
  Info,
  RefreshCw,
  Star,
  Sun,
  Sunrise,
  Sunset,
  Wind,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { buildWeatherAdvice } from "../../shared/advice";
import { normalizeLang } from "../../shared/i18n";
import {
  aqiLevel,
  formatPrecip,
  formatPressure,
  formatTemp,
  formatWind,
  formatWindDirection,
} from "../../shared/units";
import type { ForecastData, Units } from "../../shared/weather";
import { describeWmoCode, type WeatherSeverity } from "../../shared/wmo";
import type { SavedLocation, TimeFormat } from "../types/preferences";
import { formatLocalClock } from "../utils/formatTime";
import { WeatherIcon } from "./WeatherIcon";

interface CurrentWeatherCardProps {
  location: SavedLocation;
  forecast: ForecastData;
  units: Units;
  timeFormat: TimeFormat;
  isSaved: boolean;
  isRefreshing: boolean;
  onToggleSave: () => void;
  onRefresh: () => void;
}

function getHeroBackdrop(severity: WeatherSeverity, isDay: boolean): string {
  if (!isDay) {
    return "bg-gradient-to-br from-[#0f1f38] via-[#13294b] to-[#1a3358] text-slate-100 border-[#243d63]";
  }
  switch (severity) {
    case "clear":
      return "bg-gradient-to-br from-[#0f5cb8] via-[#1b74d8] to-[#3494ea] text-white border-[#2e85de]";
    case "cloudy":
    case "fog":
      return "bg-gradient-to-br from-[#354c66] via-[#455e7a] to-[#56718f] text-white border-[#526d8a]";
    case "rain":
    case "storm":
      return "bg-gradient-to-br from-[#1b3554] via-[#26466b] to-[#2e557d] text-white border-[#345c85]";
    case "snow":
      return "bg-gradient-to-br from-[#2b4c70] via-[#3d6289] to-[#577ea3] text-white border-[#557ca1]";
  }
}

export function CurrentWeatherCard({
  location,
  forecast,
  units,
  timeFormat,
  isSaved,
  isRefreshing,
  onToggleSave,
  onRefresh,
}: CurrentWeatherCardProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);
  const { current, daily, airQuality } = forecast;
  const today = daily[0];
  const wmo = describeWmoCode(current.weatherCode, lang, current.isDay);
  const heroClasses = getHeroBackdrop(wmo.severity, current.isDay);

  const aqi = airQuality?.europeanAqi;
  const aqiKey = aqi !== null && aqi !== undefined ? aqiLevel(aqi) : null;
  const advice = buildWeatherAdvice(forecast, lang);

  return (
    <section
      className={`wh-hero-card rounded-3xl border p-6 shadow-sm transition-colors sm:p-7 ${heroClasses}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{location.name}</h1>
            <button
              type="button"
              onClick={onToggleSave}
              title={isSaved ? t("locations.remove") : t("locations.save")}
              aria-label={isSaved ? t("locations.remove") : t("locations.save")}
              className="rounded-lg p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
            >
              <Star className={`h-4 w-4 ${isSaved ? "fill-amber-300 text-amber-300" : ""}`} />
            </button>
          </div>
          {(location.admin1 || location.country) && (
            <p className="mt-0.5 text-sm text-white/75">
              {[location.admin1, location.country].filter(Boolean).join(", ")}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-white/80">
          <span className="tabular-nums">
            {t("weather.updated", { time: formatLocalClock(current.time, timeFormat) })}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            title={t("controls.refresh")}
            aria-label={t("controls.refresh")}
            className="rounded-lg bg-white/12 p-1.5 text-white transition-colors hover:bg-white/22 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <WeatherIcon name={wmo.icon} className="h-16 w-16 shrink-0 drop-shadow-sm sm:h-20 sm:w-20" />
          <div>
            <div className="text-5xl font-bold leading-none tracking-tight tabular-nums sm:text-6xl">
              {formatTemp(current.temperature, units, false)}
              <span className="text-2xl font-semibold text-white/75 sm:text-3xl">
                {units === "metric" ? "C" : "F"}
              </span>
            </div>
            <p className="mt-2 text-base font-medium text-white/95 sm:text-lg">{wmo.label}</p>
            <p className="mt-0.5 text-sm text-white/80 tabular-nums">
              {t("weather.feelsLike", {
                temp: formatTemp(current.apparentTemperature, units),
              })}
              {today && (
                <>
                  {" · "}
                  {t("weather.highLow", {
                    max: formatTemp(today.tempMax, units, false),
                    min: formatTemp(today.tempMin, units, false),
                  })}
                </>
              )}
            </p>
          </div>
        </div>

        {today && (
          <div className="flex items-center gap-5 rounded-2xl bg-black/15 px-4 py-3 text-sm tabular-nums backdrop-blur-xs">
            <div className="flex items-center gap-2">
              <Sunrise className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <div>
                <div className="text-xs text-white/70">{t("weather.sunrise")}</div>
                <div className="font-semibold">{formatLocalClock(today.sunrise, timeFormat)}</div>
              </div>
            </div>
            <div className="h-7 w-px bg-white/15" />
            <div className="flex items-center gap-2">
              <Sunset className="h-4 w-4 text-orange-300" aria-hidden="true" />
              <div>
                <div className="text-xs text-white/70">{t("weather.sunset")}</div>
                <div className="font-semibold">{formatLocalClock(today.sunset, timeFormat)}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      <dl className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MetricTile
          icon={<Wind className="h-4 w-4 text-sky-200" />}
          label={t("weather.wind")}
          value={`${formatWind(current.windSpeed, units, lang)} ${formatWindDirection(current.windDirection, lang)}`}
          sub={t("weather.gusts", { val: formatWind(current.windGusts, units, lang) })}
        />
        <MetricTile
          icon={<Droplets className="h-4 w-4 text-sky-200" />}
          label={t("weather.humidity")}
          value={`${Math.round(current.humidity)}%`}
          sub={
            current.precipitation > 0
              ? `${t("weather.precipitation")}: ${formatPrecip(current.precipitation, units, lang)}`
              : undefined
          }
        />
        <MetricTile
          icon={<Gauge className="h-4 w-4 text-sky-200" />}
          label={t("weather.pressure")}
          value={formatPressure(current.pressure, units, lang)}
        />
        <MetricTile
          icon={<Sun className="h-4 w-4 text-amber-200" />}
          label={t("weather.uv")}
          value={current.uvIndex !== null ? current.uvIndex.toFixed(1) : "—"}
        />
        <MetricTile
          icon={<Cloud className="h-4 w-4 text-sky-200" />}
          label={t("weather.cloudCover")}
          value={`${Math.round(current.cloudCover)}%`}
        />
        <MetricTile
          icon={<Wind className="h-4 w-4 text-emerald-200" />}
          label={t("weather.airQuality")}
          value={aqi !== null && aqi !== undefined && aqiKey ? `${Math.round(aqi)} · ${t(`aqi.${aqiKey}`)}` : "—"}
          sub={
            airQuality?.pm25 !== null && airQuality?.pm25 !== undefined
              ? t("weather.pm25", { val: airQuality.pm25.toFixed(1) })
              : undefined
          }
        />
      </dl>

      {advice.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {advice.map((item) => (
            <li
              key={item.id}
              className="inline-flex items-center gap-1.5 rounded-xl bg-black/15 px-3 py-1.5 text-xs text-white/90 backdrop-blur-xs"
            >
              <Info className="h-3.5 w-3.5 shrink-0 text-sky-200" aria-hidden="true" />
              <span>{item.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MetricTile({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-2xl bg-white/12 px-3.5 py-3 backdrop-blur-xs">
      <dt className="flex items-center gap-1.5 text-xs text-white/75">
        {icon}
        <span>{label}</span>
      </dt>
      <dd className="mt-1 text-sm font-semibold tabular-nums">{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-white/70 tabular-nums">{sub}</dd>}
    </div>
  );
}
