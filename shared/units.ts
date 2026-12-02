import type { Lang } from "./i18n";
import type { Units } from "./weather";

export function convertTemp(celsius: number, units: Units): number {
  return units === "imperial" ? (celsius * 9) / 5 + 32 : celsius;
}

export function formatTemp(celsius: number, units: Units, includeUnit = true): string {
  const val = Math.round(convertTemp(celsius, units));
  if (!includeUnit) return `${val}°`;
  return `${val}°${units === "imperial" ? "F" : "C"}`;
}

export function convertWind(ms: number, units: Units): number {
  return units === "imperial" ? ms * 2.23694 : ms;
}

const WIND_UNITS: Record<Units, Record<Lang, string>> = {
  metric: { ru: "м/с", en: "m/s", uk: "м/с", pl: "m/s" },
  imperial: { ru: "миль/ч", en: "mph", uk: "миль/год", pl: "mph" },
};

export function formatWind(ms: number, units: Units, lang: Lang): string {
  const val = Math.round(convertWind(ms, units) * 10) / 10;
  return `${val} ${WIND_UNITS[units][lang]}`;
}

const PRESSURE_UNITS: Record<Lang, string> = {
  ru: "гПа",
  en: "hPa",
  uk: "гПа",
  pl: "hPa",
};

export function formatPressure(hpa: number, units: Units, lang: Lang): string {
  if (units === "imperial") {
    const inHg = Math.round(hpa * 0.02953 * 100) / 100;
    return `${inHg} inHg`;
  }
  return `${Math.round(hpa)} ${PRESSURE_UNITS[lang]}`;
}

const PRECIP_UNITS: Record<Units, Record<Lang, string>> = {
  metric: { ru: "мм", en: "mm", uk: "мм", pl: "mm" },
  imperial: { ru: "дюйм", en: "in", uk: "дюйм", pl: "in" },
};

export function formatPrecip(mm: number, units: Units, lang: Lang): string {
  if (units === "imperial") {
    const inches = Math.round((mm / 25.4) * 100) / 100;
    return `${inches} ${PRECIP_UNITS.imperial[lang]}`;
  }
  const rounded = Math.round(mm * 10) / 10;
  return `${rounded} ${PRECIP_UNITS.metric[lang]}`;
}

const COMPASS_LABELS: Record<Lang, readonly string[]> = {
  ru: ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"],
  en: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
  uk: ["Пн", "ПнСх", "Сх", "ПдСх", "Пд", "ПдЗх", "Зх", "ПнЗх"],
  pl: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
};

export function formatWindDirection(degrees: number, lang: Lang): string {
  const normalized = ((degrees % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return COMPASS_LABELS[lang][idx];
}

export function aqiLevel(europeanAqi: number): "good" | "fair" | "moderate" | "poor" | "very_poor" | "extremely_poor" {
  if (europeanAqi <= 20) return "good";
  if (europeanAqi <= 40) return "fair";
  if (europeanAqi <= 60) return "moderate";
  if (europeanAqi <= 80) return "poor";
  if (europeanAqi <= 100) return "very_poor";
  return "extremely_poor";
}
