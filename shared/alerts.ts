import type { Lang } from "./i18n";

export const ALERT_TYPES = [
  "precip",
  "temp_low",
  "temp_high",
  "wind",
  "storm",
  "pollen",
  "daily_summary",
] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

export interface AlertRuleDTO {
  id: number;
  locationId: number;
  locationName: string;
  lat: number;
  lon: number;
  type: AlertType;
  threshold: number | null;
  leadHours: number;
  sendAt: string | null;
  quietFrom: string | null;
  quietTo: string | null;
  enabled: boolean;
  isShared: boolean;
  isOwner: boolean;
}

export const DEFAULT_ALERT_THRESHOLDS: Record<AlertType, number | null> = {
  precip: 60, // %
  temp_low: 0, // °C
  temp_high: 30, // °C
  wind: 15, // m/s
  storm: null,
  pollen: 50, // grains/m³
  daily_summary: null,
};

export function isValidAlertType(value: unknown): value is AlertType {
  return typeof value === "string" && (ALERT_TYPES as readonly string[]).includes(value);
}

export function isValidClockHHMM(value: unknown): value is string {
  if (typeof value !== "string") return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export const ALERT_TYPE_LABELS: Record<AlertType, Record<Lang, string>> = {
  precip: {
    ru: "Дождь / снег",
    en: "Rain / snow",
    uk: "Дощ / сніг",
    pl: "Deszcz / śnieg",
  },
  temp_low: {
    ru: "Мороз / холод",
    en: "Low temperature",
    uk: "Мороз / холод",
    pl: "Niska temperatura",
  },
  temp_high: {
    ru: "Жара",
    en: "High temperature",
    uk: "Спека",
    pl: "Wysoka temperatura",
  },
  wind: {
    ru: "Сильный ветер",
    en: "Strong wind",
    uk: "Сильний вітер",
    pl: "Silny wiatr",
  },
  storm: {
    ru: "Гроза",
    en: "Thunderstorm",
    uk: "Гроза",
    pl: "Burza",
  },
  pollen: {
    ru: "Пыльца (аллергия)",
    en: "Pollen (allergy)",
    uk: "Пилок (алергія)",
    pl: "Pyłki (alergia)",
  },
  daily_summary: {
    ru: "Ежедневная сводка",
    en: "Daily summary",
    uk: "Щоденне зведення",
    pl: "Codzienne podsumowanie",
  },
};
