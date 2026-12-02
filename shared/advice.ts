import type { Lang } from "./i18n";
import type { ForecastData } from "./weather";
import { isPrecipCode } from "./wmo";

export interface AdviceItem {
  id: string;
  kind: "umbrella" | "warm" | "heat" | "wind" | "uv" | "aqi";
  text: string;
}

const ADVICE_TEXT: Record<Lang, Record<AdviceItem["kind"], string>> = {
  ru: {
    umbrella: "В ближайшие 6 часов ожидаются осадки — возьмите зонт",
    warm: "Ниже нуля — пригодятся тёплая куртка и перчатки",
    heat: "Жаркая погода — пейте больше воды и держитесь тени",
    wind: "Сильные порывы ветра — наденьте ветровку",
    uv: "Высокий УФ-индекс — используйте солнцезащитный крем",
    aqi: "Качество воздуха снижено — ограничьте интенсивные нагрузки на улице",
  },
  en: {
    umbrella: "Precipitation expected in the next 6 hours — bring an umbrella",
    warm: "Below freezing — wear a warm coat and gloves",
    heat: "Hot weather — stay hydrated and seek shade",
    wind: "Strong wind gusts — wear a windproof layer",
    uv: "High UV index — wear sunscreen and sunglasses",
    aqi: "Air quality is poor — limit intense outdoor activity",
  },
  uk: {
    umbrella: "У найближчі 6 годин очікуються опади — візьміть парасольку",
    warm: "Нижче нуля — стануть у пригоді тепла куртка та рукавички",
    heat: "Спекотна погода — пийте більше води й тримайтеся тіні",
    wind: "Сильні пориви вітру — одягніть вітровку",
    uv: "Високий УФ-індекс — використовуйте сонцезахисний крем",
    aqi: "Якість повітря знижена — обмежте інтенсивні навантаження надворі",
  },
  pl: {
    umbrella: "W ciągu najbliższych 6 godzin możliwe opady — zabierz parasol",
    warm: "Poniżej zera — przyda się ciepła kurtka i rękawiczki",
    heat: "Upał — pij dużo wody i unikaj pełnego słońca",
    wind: "Silne porywy wiatru — załóż kurtkę przeciwwiatrową",
    uv: "Wysoki indeks UV — użyj kremu z filtrem",
    aqi: "Słaba jakość powietrza — ogranicz intensywny wysiłek na zewnątrz",
  },
};

export function buildWeatherAdvice(forecast: ForecastData, lang: Lang): AdviceItem[] {
  const items: AdviceItem[] = [];
  const copy = ADVICE_TEXT[lang];
  const next6h = forecast.hourly.slice(0, 6);

  const rainSoon =
    forecast.current.precipitation > 0.2 ||
    next6h.some(
      (h) =>
        h.precipitationProbability >= 55 ||
        h.precipitation >= 0.3 ||
        isPrecipCode(h.weatherCode),
    );
  if (rainSoon) {
    items.push({ id: "umbrella", kind: "umbrella", text: copy.umbrella });
  }

  if (forecast.current.apparentTemperature <= 0) {
    items.push({ id: "warm", kind: "warm", text: copy.warm });
  } else if (forecast.current.apparentTemperature >= 29) {
    items.push({ id: "heat", kind: "heat", text: copy.heat });
  }

  const maxGusts = Math.max(
    forecast.current.windGusts,
    ...next6h.map((h) => h.windGusts),
  );
  if (maxGusts >= 11) {
    items.push({ id: "wind", kind: "wind", text: copy.wind });
  }

  const maxUv = Math.max(forecast.current.uvIndex ?? 0, ...next6h.map((h) => h.uvIndex));
  if (maxUv >= 3) {
    items.push({ id: "uv", kind: "uv", text: copy.uv });
  }

  if ((forecast.airQuality?.europeanAqi ?? 0) > 60) {
    items.push({ id: "aqi", kind: "aqi", text: copy.aqi });
  }

  return items.slice(0, 3);
}
