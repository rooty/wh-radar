import type { Lang } from "./i18n";

export type WeatherIconName =
  | "clear-day"
  | "clear-night"
  | "partly-cloudy-day"
  | "partly-cloudy-night"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "freezing-rain"
  | "snow"
  | "showers"
  | "storm";

export type WeatherSeverity = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm";

export interface WmoEntry {
  icon: WeatherIconName;
  nightIcon?: WeatherIconName;
  emoji: string;
  severity: WeatherSeverity;
  labels: Record<Lang, string>;
}

export const WMO_CODES: Record<number, WmoEntry> = {
  0: {
    icon: "clear-day",
    nightIcon: "clear-night",
    emoji: "☀️",
    severity: "clear",
    labels: { ru: "Ясно", en: "Clear sky", uk: "Ясно", pl: "Bezchmurnie" },
  },
  1: {
    icon: "partly-cloudy-day",
    nightIcon: "partly-cloudy-night",
    emoji: "🌤️",
    severity: "clear",
    labels: { ru: "Преимущественно ясно", en: "Mainly clear", uk: "Переважно ясно", pl: "Przeważnie pogodnie" },
  },
  2: {
    icon: "partly-cloudy-day",
    nightIcon: "partly-cloudy-night",
    emoji: "⛅",
    severity: "cloudy",
    labels: { ru: "Переменная облачность", en: "Partly cloudy", uk: "Мінлива хмарність", pl: "Częściowe zachmurzenie" },
  },
  3: {
    icon: "cloudy",
    emoji: "☁️",
    severity: "cloudy",
    labels: { ru: "Пасмурно", en: "Overcast", uk: "Похмуро", pl: "Pochmurno" },
  },
  45: {
    icon: "fog",
    emoji: "🌫️",
    severity: "fog",
    labels: { ru: "Туман", en: "Fog", uk: "Туман", pl: "Mgła" },
  },
  48: {
    icon: "fog",
    emoji: "🌫️",
    severity: "fog",
    labels: { ru: "Изморозь", en: "Depositing rime fog", uk: "Паморозь", pl: "Mgła osadzająca szadź" },
  },
  51: {
    icon: "drizzle",
    emoji: "🌦️",
    severity: "rain",
    labels: { ru: "Слабая морось", en: "Light drizzle", uk: "Слабка мряка", pl: "Słaba mżawka" },
  },
  53: {
    icon: "drizzle",
    emoji: "🌦️",
    severity: "rain",
    labels: { ru: "Морось", en: "Moderate drizzle", uk: "Помірна мряка", pl: "Umiarkowana mżawka" },
  },
  55: {
    icon: "drizzle",
    emoji: "🌧️",
    severity: "rain",
    labels: { ru: "Сильная морось", en: "Dense drizzle", uk: "Сильна мряка", pl: "Gęsta mżawka" },
  },
  56: {
    icon: "freezing-rain",
    emoji: "🌧️",
    severity: "rain",
    labels: { ru: "Слабая ледяная морось", en: "Light freezing drizzle", uk: "Слабка крижана мряка", pl: "Słaba marznąca mżawka" },
  },
  57: {
    icon: "freezing-rain",
    emoji: "🌧️",
    severity: "rain",
    labels: { ru: "Ледяная морось", en: "Dense freezing drizzle", uk: "Сильна крижана мряка", pl: "Gęsta marznąca mżawka" },
  },
  61: {
    icon: "rain",
    emoji: "🌧️",
    severity: "rain",
    labels: { ru: "Небольшой дождь", en: "Slight rain", uk: "Невеликий дощ", pl: "Słaby deszcz" },
  },
  63: {
    icon: "rain",
    emoji: "🌧️",
    severity: "rain",
    labels: { ru: "Дождь", en: "Moderate rain", uk: "Дощ", pl: "Umiarkowany deszcz" },
  },
  65: {
    icon: "rain",
    emoji: "🌧️",
    severity: "rain",
    labels: { ru: "Сильный дождь", en: "Heavy rain", uk: "Сильний дощ", pl: "Silny deszcz" },
  },
  66: {
    icon: "freezing-rain",
    emoji: "🧊",
    severity: "rain",
    labels: { ru: "Слабый ледяной дождь", en: "Light freezing rain", uk: "Слабкий крижаний дощ", pl: "Słaby marznący deszcz" },
  },
  67: {
    icon: "freezing-rain",
    emoji: "🧊",
    severity: "rain",
    labels: { ru: "Сильный ледяной дождь", en: "Heavy freezing rain", uk: "Сильний крижаний дощ", pl: "Silny marznący deszcz" },
  },
  71: {
    icon: "snow",
    emoji: "🌨️",
    severity: "snow",
    labels: { ru: "Небольшой снег", en: "Slight snow fall", uk: "Невеликий сніг", pl: "Słabe opady śniegu" },
  },
  73: {
    icon: "snow",
    emoji: "❄️",
    severity: "snow",
    labels: { ru: "Снег", en: "Moderate snow fall", uk: "Сніг", pl: "Opady śniegu" },
  },
  75: {
    icon: "snow",
    emoji: "❄️",
    severity: "snow",
    labels: { ru: "Сильный снег", en: "Heavy snow fall", uk: "Сильний сніг", pl: "Intensywne opady śniegu" },
  },
  77: {
    icon: "snow",
    emoji: "🌨️",
    severity: "snow",
    labels: { ru: "Снежные зёрна", en: "Snow grains", uk: "Снігова крупа", pl: "Ziarna śniegu" },
  },
  80: {
    icon: "showers",
    emoji: "🌦️",
    severity: "rain",
    labels: { ru: "Небольшой ливень", en: "Slight rain showers", uk: "Невелика злива", pl: "Słabe przelotne opady" },
  },
  81: {
    icon: "showers",
    emoji: "🌧️",
    severity: "rain",
    labels: { ru: "Ливень", en: "Moderate rain showers", uk: "Злива", pl: "Przelotne opady deszczu" },
  },
  82: {
    icon: "showers",
    emoji: "⛈️",
    severity: "rain",
    labels: { ru: "Сильный ливень", en: "Violent rain showers", uk: "Сильна злива", pl: "Gwałtowne opady deszczu" },
  },
  85: {
    icon: "snow",
    emoji: "🌨️",
    severity: "snow",
    labels: { ru: "Снегопад", en: "Slight snow showers", uk: "Невеликий снігопад", pl: "Przelotny śnieg" },
  },
  86: {
    icon: "snow",
    emoji: "❄️",
    severity: "snow",
    labels: { ru: "Сильный снегопад", en: "Heavy snow showers", uk: "Сильний снігопад", pl: "Silny przelotny śnieg" },
  },
  95: {
    icon: "storm",
    emoji: "⛈️",
    severity: "storm",
    labels: { ru: "Гроза", en: "Thunderstorm", uk: "Гроза", pl: "Burza" },
  },
  96: {
    icon: "storm",
    emoji: "⛈️",
    severity: "storm",
    labels: { ru: "Гроза с небольшим градом", en: "Thunderstorm with slight hail", uk: "Гроза з невеликим градом", pl: "Burza z drobnym gradem" },
  },
  99: {
    icon: "storm",
    emoji: "⛈️",
    severity: "storm",
    labels: { ru: "Гроза с сильным градом", en: "Thunderstorm with heavy hail", uk: "Гроза з сильним градом", pl: "Burza z silnym gradem" },
  },
};

const UNKNOWN_ENTRY: WmoEntry = {
  icon: "cloudy",
  emoji: "🌡️",
  severity: "cloudy",
  labels: { ru: "Неизвестно", en: "Unknown", uk: "Невідомо", pl: "Nieznane" },
};

export interface WmoDescription {
  code: number;
  icon: WeatherIconName;
  emoji: string;
  severity: WeatherSeverity;
  label: string;
}

export function describeWmoCode(code: number, lang: Lang, isDay = true): WmoDescription {
  const entry = WMO_CODES[code] ?? UNKNOWN_ENTRY;
  const icon = !isDay && entry.nightIcon ? entry.nightIcon : entry.icon;
  return {
    code,
    icon,
    emoji: !isDay && code === 0 ? "🌙" : entry.emoji,
    severity: entry.severity,
    label: entry.labels[lang],
  };
}

export function isStormCode(code: number): boolean {
  return code === 95 || code === 96 || code === 99;
}

export function isPrecipCode(code: number): boolean {
  const entry = WMO_CODES[code];
  return entry ? entry.severity === "rain" || entry.severity === "snow" || entry.severity === "storm" : false;
}
