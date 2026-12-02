import type { Lang } from "../../shared/i18n";
import type { TimeFormat } from "../types/preferences";

const LOCALE_MAP: Record<Lang, string> = {
  ru: "ru-RU",
  en: "en-US",
  uk: "uk-UA",
  pl: "pl-PL",
};

/** Форматирует локальную строку Open-Meteo ("YYYY-MM-DDTHH:MM") без сдвига в часовой пояс браузера. */
export function formatLocalClock(isoLocal: string, timeFormat: TimeFormat): string {
  const timePart = isoLocal.split("T")[1] ?? "00:00";
  const [hhRaw, mmRaw] = timePart.split(":");
  const hour = Number(hhRaw ?? 0);
  const minute = Number(mmRaw ?? 0);

  if (timeFormat === "24") {
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0
    ? `${hour12} ${period}`
    : `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function formatDayDate(
  dateStr: string,
  index: number,
  lang: Lang,
  labels: { today: string; tomorrow: string },
): { primary: string; secondary: string } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcDate = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  const locale = LOCALE_MAP[lang];

  const shortDate = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(utcDate);

  if (index === 0) return { primary: labels.today, secondary: shortDate };
  if (index === 1) return { primary: labels.tomorrow, secondary: shortDate };

  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  }).format(utcDate);

  return {
    primary: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    secondary: shortDate,
  };
}
