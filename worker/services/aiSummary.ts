import type { Lang } from "../../shared/i18n";
import { computeVentilationAdvice } from "../../shared/indoor";
import { aqiLevel, formatPrecip, formatTemp, formatWind } from "../../shared/units";
import type { ForecastData, Units } from "../../shared/weather";
import { describeWmoCode, isPrecipCode } from "../../shared/wmo";
import type { Env } from "../env";
import { getDefaultCache, readJsonCache, writeJsonCache, type CacheAdapter } from "./cache";
import { roundCoord } from "./weather";

export interface HomeBriefingContext {
  roomName: string;
  tempC: number | null;
  humidity: number | null;
  pm25: number | null;
  tempMin24h?: number | null;
  tempMax24h?: number | null;
  humidityMin24h?: number | null;
  humidityMax24h?: number | null;
  stale: boolean;
  tauronLatestDate: string | null;
  tauronLatestKwh: number | null;
  tauronAvg7dKwh?: number | null;
  tauronMonthKwh: number | null;
  tauronMonthForecastKwh?: number | null;
}

export interface SummarySections {
  dayClothing: string;
  weekGarden: string;
  airAllergens: string;
  homeEnergy?: string;
}

export interface DailySummaryResult {
  summary: string;
  sections: SummarySections;
  source: "workers-ai" | "openai-compat" | "template";
}

const LANG_NAME: Record<Lang, string> = {
  ru: "Russian",
  en: "English",
  uk: "Ukrainian",
  pl: "Polish",
};

const TEMPLATE_COPY: Record<
  Lang,
  {
    clothingCold: (cur: string, feels: string, min: string, max: string) => string;
    clothingCool: (cur: string, feels: string, min: string, max: string) => string;
    clothingMild: (cur: string, feels: string, min: string, max: string) => string;
    clothingWarm: (cur: string, feels: string, min: string, max: string) => string;
    bringUmbrella: (time: string, prob: number) => string;
    windproof: (gust: string) => string;
    gardenFrost: (days: number, minT: string, precip7d: string) => string;
    gardenMild: (minT: string, maxT: string, precip7d: string) => string;
    gardenWater: string;
    gardenNoWater: string;
    airLine: (aqi: number | null, aqiText: string, pm25: number | null, pm10: number | null) => string;
    pollenLow: string;
    pollenElevated: (max: number) => string;
    aqiLabels: Record<ReturnType<typeof aqiLevel>, string>;
  }
> = {
  ru: {
    clothingCold: (cur, feels, min, max) =>
      `Сегодня ${cur} (ощущается ${feels}, днём ${min}..${max}): тёплая зимняя куртка, шапка и перчатки.`,
    clothingCool: (cur, feels, min, max) =>
      `Сегодня ${cur} (ощущается ${feels}, днём ${min}..${max}): демисезонная куртка или свитер с ветровкой.`,
    clothingMild: (cur, feels, min, max) =>
      `Сегодня ${cur} (ощущается ${feels}, днём ${min}..${max}): лёгкая куртка или толстовка.`,
    clothingWarm: (cur, feels, min, max) =>
      `Сегодня ${cur} (ощущается ${feels}, днём ${min}..${max}): лёгкая дышащая одежда и вода с собой.`,
    bringUmbrella: (t, p) => `Около ${t} вероятны осадки (${p}%) — захватите зонт.`,
    windproof: (g) => `Порывы ветра до ${g}, лучше непродуваемый верх.`,
    gardenFrost: (days, minT, p7) =>
      `На неделе заморозки (${days} дн., до ${minT}), осадков за 7 дней ~${p7}: теплолюбивые культуры стоит укрыть.`,
    gardenMild: (minT, maxT, p7) =>
      `Неделя без заморозков (${minT}..${maxT}), осадков за 7 дней ~${p7}.`,
    gardenWater: "Почва подсыхает — запланируйте полив.",
    gardenNoWater: "Дополнительный полив пока не требуется.",
    airLine: (aqi, lbl, pm25, pm10) =>
      aqi !== null
        ? `Воздух: ${lbl} (AQI ${aqi}${pm25 !== null ? `, PM2.5 ${pm25.toFixed(0)}` : ""}${pm10 !== null ? `, PM10 ${pm10.toFixed(0)} мкг/м³` : ""}).`
        : "Данных по пыли и качеству воздуха сейчас нет.",
    pollenLow: "Уровень пыльцы и аллергенов низкий.",
    pollenElevated: (m) => `Повышенный уровень пыльцы (${m} зёр/м³) — аллергикам стоит быть осторожнее.`,
    aqiLabels: {
      good: "отличный",
      fair: "хороший",
      moderate: "умеренный",
      poor: "плохой",
      very_poor: "очень плохой",
      extremely_poor: "опасный",
    },
  },
  en: {
    clothingCold: (cur, feels, min, max) =>
      `Today ${cur} (feels ${feels}, range ${min}..${max}): wear a heavy winter coat, hat, and gloves.`,
    clothingCool: (cur, feels, min, max) =>
      `Today ${cur} (feels ${feels}, range ${min}..${max}): a mid-weight jacket or layered sweater works best.`,
    clothingMild: (cur, feels, min, max) =>
      `Today ${cur} (feels ${feels}, range ${min}..${max}): a light jacket or hoodie is enough.`,
    clothingWarm: (cur, feels, min, max) =>
      `Today ${cur} (feels ${feels}, range ${min}..${max}): light breathable clothes and sunglasses.`,
    bringUmbrella: (t, p) => `Precipitation likely around ${t} (${p}%) — bring an umbrella.`,
    windproof: (g) => `Gusts up to ${g}, wear a windproof layer.`,
    gardenFrost: (days, minT, p7) =>
      `Frost risk on ${days} day(s) this week (down to ${minT}), ~${p7} rain over 7 days — protect sensitive plants.`,
    gardenMild: (minT, maxT, p7) =>
      `Frost-free week ahead (${minT}..${maxT}), ~${p7} total rain over 7 days.`,
    gardenWater: "Soil is drying — plan watering.",
    gardenNoWater: "No extra watering needed right now.",
    airLine: (aqi, lbl, pm25, pm10) =>
      aqi !== null
        ? `Air: ${lbl} (AQI ${aqi}${pm25 !== null ? `, PM2.5 ${pm25.toFixed(0)}` : ""}${pm10 !== null ? `, PM10 ${pm10.toFixed(0)} µg/m³` : ""}).`
        : "Dust and air quality readings are currently unavailable.",
    pollenLow: "Pollen and allergen levels are low.",
    pollenElevated: (m) => `Elevated pollen (${m} gr/m³) — take allergy precautions.`,
    aqiLabels: {
      good: "good",
      fair: "fair",
      moderate: "moderate",
      poor: "poor",
      very_poor: "very poor",
      extremely_poor: "hazardous",
    },
  },
  uk: {
    clothingCold: (cur, feels, min, max) =>
      `Сьогодні ${cur} (відчувається ${feels}, вдень ${min}..${max}): тепла зимова куртка, шапка та рукавички.`,
    clothingCool: (cur, feels, min, max) =>
      `Сьогодні ${cur} (відчувається ${feels}, вдень ${min}..${max}): демісезонна куртка або светр із вітровкою.`,
    clothingMild: (cur, feels, min, max) =>
      `Сьогодні ${cur} (відчувається ${feels}, вдень ${min}..${max}): легка куртка або худі.`,
    clothingWarm: (cur, feels, min, max) =>
      `Сьогодні ${cur} (відчувається ${feels}, вдень ${min}..${max}): легкий дихаючий одяг і вода з собою.`,
    bringUmbrella: (t, p) => `Близько ${t} імовірні опади (${p}%) — візьміть парасольку.`,
    windproof: (g) => `Пориви вітру до ${g}, краще непродувний верх.`,
    gardenFrost: (days, minT, p7) =>
      `На тижні заморозки (${days} дн., до ${minT}), опадів за 7 днів ~${p7}: теплолюбні рослини варто укрити.`,
    gardenMild: (minT, maxT, p7) =>
      `Тиждень без заморозків (${minT}..${maxT}), опадів за 7 днів ~${p7}.`,
    gardenWater: "Ґрунт підсихає — заплануйте полив.",
    gardenNoWater: "Додатковий полив поки не потрібен.",
    airLine: (aqi, lbl, pm25, pm10) =>
      aqi !== null
        ? `Повітря: ${lbl} (AQI ${aqi}${pm25 !== null ? `, PM2.5 ${pm25.toFixed(0)}` : ""}${pm10 !== null ? `, PM10 ${pm10.toFixed(0)} мкг/м³` : ""}).`
        : "Даних щодо пилу та якості повітря зараз немає.",
    pollenLow: "Рівень пилку та алергенів низький.",
    pollenElevated: (m) => `Підвищений рівень пилку (${m} зер/м³) — алергікам варто бути обережнішими.`,
    aqiLabels: {
      good: "відмінний",
      fair: "добрий",
      moderate: "помірний",
      poor: "поганий",
      very_poor: "дуже поганий",
      extremely_poor: "небезпечний",
    },
  },
  pl: {
    clothingCold: (cur, feels, min, max) =>
      `Dziś ${cur} (odczuwalna ${feels}, dzień ${min}..${max}): ciepła kurtka zimowa, czapka i rękawiczki.`,
    clothingCool: (cur, feels, min, max) =>
      `Dziś ${cur} (odczuwalna ${feels}, dzień ${min}..${max}): kurtka przejściowa lub sweter i wiatrówka.`,
    clothingMild: (cur, feels, min, max) =>
      `Dziś ${cur} (odczuwalna ${feels}, dzień ${min}..${max}): lekka kurtka lub bluza.`,
    clothingWarm: (cur, feels, min, max) =>
      `Dziś ${cur} (odczuwalna ${feels}, dzień ${min}..${max}): lekkie, przewiewne ubranie i okulary.`,
    bringUmbrella: (t, p) => `Około ${t} możliwe opady (${p}%) — zabierz parasol.`,
    windproof: (g) => `Porywy wiatru do ${g}, przyda się warstwa przeciwwiatrowa.`,
    gardenFrost: (days, minT, p7) =>
      `W tym tygodniu przymrozki (${days} dni, do ${minT}), opady za 7 dni ~${p7}: zabezpiecz wrażliwe rośliny.`,
    gardenMild: (minT, maxT, p7) =>
      `Tydzień bez przymrozków (${minT}..${maxT}), opady za 7 dni ~${p7}.`,
    gardenWater: "Gleba przesycha — zaplanuj podlewanie.",
    gardenNoWater: "Dodatkowe podlewanie nie jest teraz potrzebne.",
    airLine: (aqi, lbl, pm25, pm10) =>
      aqi !== null
        ? `Powietrze: ${lbl} (AQI ${aqi}${pm25 !== null ? `, PM2.5 ${pm25.toFixed(0)}` : ""}${pm10 !== null ? `, PM10 ${pm10.toFixed(0)} µg/m³` : ""}).`
        : "Brak danych o pyle i jakości powietrza.",
    pollenLow: "Poziom pyłków i alergenów jest niski.",
    pollenElevated: (m) => `Podwyższone pyłki (${m} ziar/m³) — alergicy powinni uważać.`,
    aqiLabels: {
      good: "bardzo dobre",
      fair: "dobre",
      moderate: "umiarkowane",
      poor: "złe",
      very_poor: "bardzo złe",
      extremely_poor: "niebezpieczne",
    },
  },
};

export function buildDeterministicSections(
  forecast: ForecastData,
  lang: Lang,
  units: Units,
): SummarySections {
  const c = TEMPLATE_COPY[lang];
  const today = forecast.daily[0];
  const curTemp = formatTemp(forecast.current.temperature, units);
  const feels = formatTemp(forecast.current.apparentTemperature, units);
  const minT = formatTemp(today?.tempMin ?? forecast.current.temperature, units, false);
  const maxT = formatTemp(today?.tempMax ?? forecast.current.temperature, units);
  const appT = forecast.current.apparentTemperature;

  const clothingParts: string[] = [
    appT <= 1
      ? c.clothingCold(curTemp, feels, minT, maxT)
      : appT <= 11
        ? c.clothingCool(curTemp, feels, minT, maxT)
        : appT <= 21
          ? c.clothingMild(curTemp, feels, minT, maxT)
          : c.clothingWarm(curTemp, feels, minT, maxT),
  ];

  const next12 = forecast.hourly.slice(0, 12);
  const rainHour = next12.find(
    (h) => h.precipitationProbability >= 50 || h.precipitation >= 0.3 || isPrecipCode(h.weatherCode),
  );
  if (rainHour) {
    const time = rainHour.time.split("T")[1]?.slice(0, 5) ?? rainHour.time;
    clothingParts.push(c.bringUmbrella(time, Math.round(rainHour.precipitationProbability)));
  }
  const maxGust = Math.max(forecast.current.windGusts, ...next12.map((h) => h.windGusts));
  if (maxGust >= 11) {
    clothingParts.push(c.windproof(formatWind(maxGust, units, lang)));
  }

  // Прогноз на неделю для огорода
  const week = forecast.daily.slice(0, 7);
  const weekMinVal = week.length > 0 ? Math.min(...week.map((d) => d.tempMin)) : forecast.current.temperature;
  const weekMaxVal = week.length > 0 ? Math.max(...week.map((d) => d.tempMax)) : forecast.current.temperature;
  const frostDays = week.filter((d) => d.tempMin <= 2).length;
  const weekPrecipMm = week.reduce((sum, d) => sum + d.precipitationSum, 0);
  const weekPrecipStr = formatPrecip(weekPrecipMm, units, lang);

  const gardenBase =
    frostDays > 0 || forecast.garden?.frostRisk
      ? c.gardenFrost(Math.max(1, frostDays), formatTemp(weekMinVal, units), weekPrecipStr)
      : c.gardenMild(formatTemp(weekMinVal, units, false), formatTemp(weekMaxVal, units), weekPrecipStr);
  const drySoil =
    (forecast.garden?.soilMoisturePct ?? 50) < 24 && weekPrecipMm < 3;
  const weekGarden = `${gardenBase} ${drySoil ? c.gardenWater : c.gardenNoWater}`;

  // Воздух, пыль и аллергены
  const aqi = forecast.airQuality?.europeanAqi ?? null;
  const aqiTxt = aqi !== null ? c.aqiLabels[aqiLevel(aqi)] : "";
  const pm25 = forecast.airQuality?.pm25 ?? null;
  const pm10 = forecast.airQuality?.pm10 ?? null;
  const maxPollen = forecast.airQuality?.pollen?.maxPollen ?? 0;
  const pollenTxt =
    maxPollen >= 20 ? c.pollenElevated(Math.round(maxPollen)) : c.pollenLow;
  const airAllergens = `${c.airLine(aqi, aqiTxt, pm25, pm10)} ${pollenTxt}`;

  return {
    dayClothing: clothingParts.join(" "),
    weekGarden,
    airAllergens,
  };
}

function formatTauronTrendSentence(
  homeContext: HomeBriefingContext,
  lang: Lang,
): string | null {
  if (homeContext.tauronLatestKwh === null || !homeContext.tauronLatestDate) return null;
  const dShort = `${homeContext.tauronLatestDate.slice(8, 10)}.${homeContext.tauronLatestDate.slice(5, 7)}`;
  const unitLbl = lang === "ru" ? "кВт·ч" : lang === "uk" ? "кВт·год" : "kWh";
  const dayStr = `${homeContext.tauronLatestKwh.toFixed(1)} ${unitLbl}`;
  const trendStr =
    homeContext.tauronAvg7dKwh !== null &&
    homeContext.tauronAvg7dKwh !== undefined &&
    homeContext.tauronAvg7dKwh > 0
      ? ` (${lang === "ru" ? "ср. 7д" : lang === "uk" ? "сер. 7д" : lang === "pl" ? "śr. 7d" : "7d avg"} ${homeContext.tauronAvg7dKwh.toFixed(1)})`
      : "";
  const monStr =
    homeContext.tauronMonthKwh !== null
      ? `, ${lang === "ru" ? "месяц" : lang === "uk" ? "місяць" : lang === "pl" ? "miesiąc" : "month"} ${homeContext.tauronMonthKwh.toFixed(0)} ${unitLbl}`
      : "";
  return {
    ru: `Tauron за ${dShort}: ${dayStr}${trendStr}${monStr}.`,
    en: `Tauron (${dShort}): ${dayStr}${trendStr}${monStr}.`,
    uk: `Tauron за ${dShort}: ${dayStr}${trendStr}${monStr}.`,
    pl: `Tauron (${dShort}): ${dayStr}${trendStr}${monStr}.`,
  }[lang];
}

function formatHomeEnergyFallback(
  homeContext: HomeBriefingContext | null | undefined,
  outdoorPm25: number | null,
  lang: Lang,
  units: Units,
): string | undefined {
  if (!homeContext) return undefined;
  const parts: string[] = [];
  if (homeContext.tempC !== null && !homeContext.stale) {
    const tStr = formatTemp(homeContext.tempC, units);
    const range24 =
      homeContext.tempMin24h !== null &&
      homeContext.tempMin24h !== undefined &&
      homeContext.tempMax24h !== null &&
      homeContext.tempMax24h !== undefined
        ? ` (24h ${formatTemp(homeContext.tempMin24h, units, false)}..${formatTemp(homeContext.tempMax24h, units)})`
        : "";
    const hStr = homeContext.humidity !== null ? `, ${Math.round(homeContext.humidity)}%` : "";
    const pmStr = homeContext.pm25 !== null ? `, PM2.5 ${homeContext.pm25} µg/m³` : "";
    const advice = computeVentilationAdvice(
      { pm25: homeContext.pm25, humidity: homeContext.humidity, gasLevel: null },
      outdoorPm25,
    );
    const adviceNote =
      advice === "keep_closed"
        ? ({
            ru: " — окна держите закрытыми из-за уличного PM2.5",
            en: " — keep windows closed due to outdoor PM2.5",
            uk: " — тримайте вікна зачиненими через PM2.5 надворі",
            pl: " — nie otwieraj okien przez PM2.5 na zewnątrz",
          })[lang]
        : advice === "humidify"
          ? ({
              ru: " — воздух суховат",
              en: " — air feels dry",
              uk: " — повітря сухувате",
              pl: " — powietrze jest suche",
            })[lang]
          : "";
    parts.push(
      ({
        ru: `Дома (${homeContext.roomName}): ${tStr}${range24}${hStr}${pmStr}${adviceNote}.`,
        en: `Indoor (${homeContext.roomName}): ${tStr}${range24}${hStr}${pmStr}${adviceNote}.`,
        uk: `Вдома (${homeContext.roomName}): ${tStr}${range24}${hStr}${pmStr}${adviceNote}.`,
        pl: `W domu (${homeContext.roomName}): ${tStr}${range24}${hStr}${pmStr}${adviceNote}.`,
      })[lang],
    );
  }
  const tauronLine = formatTauronTrendSentence(homeContext, lang);
  if (tauronLine) parts.push(tauronLine);
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function buildPrompt(
  forecast: ForecastData,
  cityName: string,
  lang: Lang,
  units: Units,
  homeContext?: HomeBriefingContext | null,
): string {
  const today = forecast.daily[0];
  const week = forecast.daily.slice(0, 7);
  const wmo = describeWmoCode(forecast.current.weatherCode, lang, forecast.current.isDay);
  const next12 = forecast.hourly.slice(0, 12);
  const maxPrecipProb = next12.length > 0 ? Math.max(...next12.map((h) => h.precipitationProbability)) : 0;
  const maxGust = Math.max(forecast.current.windGusts, ...next12.map((h) => h.windGusts));
  const weekMin = week.length > 0 ? Math.min(...week.map((d) => d.tempMin)) : forecast.current.temperature;
  const weekMax = week.length > 0 ? Math.max(...week.map((d) => d.tempMax)) : forecast.current.temperature;
  const frostDays = week.filter((d) => d.tempMin <= 2).length;
  const weekPrecip = week.reduce((s, d) => s + d.precipitationSum, 0);

  const facts = {
    city: cityName,
    now: formatTemp(forecast.current.temperature, units),
    feelsLike: formatTemp(forecast.current.apparentTemperature, units),
    condition: wmo.label,
    todayRange: today ? `${formatTemp(today.tempMin, units)}..${formatTemp(today.tempMax, units)}` : "n/a",
    next12hMaxPrecipProbPct: Math.round(maxPrecipProb),
    next12hMaxGust: formatWind(maxGust, units, lang),
    week7d: {
      tempRange: `${formatTemp(weekMin, units)}..${formatTemp(weekMax, units)}`,
      frostDaysCount: frostDays,
      precipSum: formatPrecip(weekPrecip, units, lang),
      soilTemp0cm: forecast.garden?.soilTemp0cm !== null && forecast.garden?.soilTemp0cm !== undefined
        ? formatTemp(forecast.garden.soilTemp0cm, units)
        : null,
      soilMoisturePct: forecast.garden?.soilMoisturePct ?? null,
    },
    air: {
      europeanAqi: forecast.airQuality?.europeanAqi ?? null,
      pm25: forecast.airQuality?.pm25 ?? null,
      pm10: forecast.airQuality?.pm10 ?? null,
      pollen: forecast.airQuality?.pollen ?? null,
    },
    ...(homeContext
      ? {
          homeAndEnergy: {
            room: homeContext.roomName,
            indoorTemp: homeContext.tempC !== null ? formatTemp(homeContext.tempC, units) : null,
            indoorRange24h:
              homeContext.tempMin24h !== null &&
              homeContext.tempMin24h !== undefined &&
              homeContext.tempMax24h !== null &&
              homeContext.tempMax24h !== undefined
                ? `${formatTemp(homeContext.tempMin24h, units, false)}..${formatTemp(homeContext.tempMax24h, units)}`
                : null,
            indoorHumidityPct: homeContext.humidity,
            indoorPm25: homeContext.pm25,
            outdoorPm25: forecast.airQuality?.pm25 ?? null,
            ventilationAdvice: computeVentilationAdvice(
              { pm25: homeContext.pm25, humidity: homeContext.humidity, gasLevel: null },
              forecast.airQuality?.pm25 ?? null,
            ),
            tauronLastDayKwh: homeContext.tauronLatestKwh,
            tauron7dAvgDailyKwh: homeContext.tauronAvg7dKwh ?? null,
            tauronMonthKwh: homeContext.tauronMonthKwh,
            tauronMonthForecastKwh: homeContext.tauronMonthForecastKwh ?? null,
          },
        }
      : {}),
  };

  const fields = [
    `1. "dayClothing": 1-2 sentences on today's weather and how to dress. Mention umbrella ONLY if next12hMaxPrecipProbPct >= 40.`,
    `2. "weekGarden": 1-2 sentences for gardening/farming over the next 7 days (frost risk, soil temp/moisture, rain/watering).`,
    `3. "airAllergens": 1-2 sentences on dust (PM2.5/PM10), air quality (AQI), and pollen/allergens today.`,
  ];
  if (homeContext) {
    fields.push(
      `4. "homeEnergy": 1-2 concise sentences summarizing bedroom 24h range, humidity, ventilation (MUST strictly obey facts.homeAndEnergy.ventilationAdvice — if "keep_closed", explicitly advise NOT to open windows), and Tauron consumption vs 7d average.`,
    );
  }

  return [
    `Return ONLY a valid JSON object (no markdown, no code fences) with ${homeContext ? 4 : 3} concise string fields in ${LANG_NAME[lang]}:`,
    ...fields,
    `Facts=${JSON.stringify(facts)}`,
  ].join("\n");
}

function extractAiText(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as {
    response?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  if (typeof obj.response === "string" && obj.response.trim()) {
    return obj.response.trim();
  }
  if (obj.response && typeof obj.response === "object") {
    return JSON.stringify(obj.response);
  }
  const choice = obj.choices?.[0]?.message?.content;
  if (typeof choice === "string" && choice.trim()) {
    return choice.trim();
  }
  return undefined;
}

function parseSections(
  rawText: string,
  fallback: SummarySections,
  tauronAppend: string | null = null,
  adviceKind: ReturnType<typeof computeVentilationAdvice> | null = null,
): SummarySections | null {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd <= jsonStart) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as Partial<SummarySections>;
    const dayClothing = typeof parsed.dayClothing === "string" && parsed.dayClothing.trim() ? parsed.dayClothing.trim() : null;
    const weekGarden = typeof parsed.weekGarden === "string" && parsed.weekGarden.trim() ? parsed.weekGarden.trim() : null;
    const airAllergens = typeof parsed.airAllergens === "string" && parsed.airAllergens.trim() ? parsed.airAllergens.trim() : null;
    let homeEnergy =
      typeof parsed.homeEnergy === "string" && parsed.homeEnergy.trim()
        ? parsed.homeEnergy.trim()
        : fallback.homeEnergy;
    // Защита от галлюцинации 8B-модели ("открыть окна" при высоком уличном PM2.5)
    if (
      homeEnergy &&
      adviceKind === "keep_closed" &&
      /(?:открыт|проветри|відкри|провітр|open\s+the?\s*window|air\s+out|otw[oó]rz|wietrz)/i.test(
        homeEnergy,
      ) &&
      !/(?:не\s+откры|не\s+проветри|не\s+відкри|don['’]t\s+open|keep.*closed|nie\s+otwier|не\s+варто)/i.test(
        homeEnergy,
      )
    ) {
      homeEnergy = fallback.homeEnergy;
    }
    if (homeEnergy && tauronAppend && !/tauron|квт|kwh/i.test(homeEnergy)) {
      homeEnergy = `${homeEnergy.replace(/[.\s]+$/, "")}. ${tauronAppend}`;
    }

    if (!dayClothing && !weekGarden && !airAllergens) return null;

    return {
      dayClothing: dayClothing ?? fallback.dayClothing,
      weekGarden: weekGarden ?? fallback.weekGarden,
      airAllergens: airAllergens ?? fallback.airAllergens,
      ...(homeEnergy ? { homeEnergy } : {}),
    };
  } catch {
    return null;
  }
}

export async function generateDailySummary(
  forecast: ForecastData,
  cityName: string,
  lang: Lang,
  units: Units,
  env: Env,
  opts: {
    fetchImpl?: typeof fetch;
    cache?: CacheAdapter;
    homeContext?: HomeBriefingContext | null;
  } = {},
): Promise<DailySummaryResult> {
  const { fetchImpl = fetch, cache = getDefaultCache(), homeContext = null } = opts;
  const rLat = roundCoord(forecast.location.lat, 2);
  const rLon = roundCoord(forecast.location.lon, 2);
  const hourBucket = forecast.current.time.slice(0, 13);
  const providerTag = env.AI ? `cf:${env.AI_MODEL || "fast"}` : env.AI_API_BASE_URL ? "oai" : "tpl";
  const homeTag = homeContext ? `:${Math.round(homeContext.tempC ?? 0)}:${Math.round(homeContext.tauronLatestKwh ?? 0)}` : "";
  const cacheKey = `https://cache.wh-radar.internal/v7/summary?lat=${rLat}&lon=${rLon}&lang=${lang}&u=${units}&h=${encodeURIComponent(hourBucket)}&p=${encodeURIComponent(providerTag + homeTag)}`;

  const cached = await readJsonCache<DailySummaryResult>(cache, cacheKey);
  if (cached) return cached;

  const baseFallback = buildDeterministicSections(forecast, lang, units);
  const tauronLine = homeContext ? formatTauronTrendSentence(homeContext, lang) : null;
  const adviceKind = homeContext
    ? computeVentilationAdvice(
        { pm25: homeContext.pm25, humidity: homeContext.humidity, gasLevel: null },
        forecast.airQuality?.pm25 ?? null,
      )
    : null;
  const homeFallback = formatHomeEnergyFallback(
    homeContext,
    forecast.airQuality?.pm25 ?? null,
    lang,
    units,
  );
  const fallbackSections: SummarySections = {
    ...baseFallback,
    ...(homeFallback ? { homeEnergy: homeFallback } : {}),
  };
  const prompt = buildPrompt(forecast, cityName, lang, units, homeContext);
  let result: DailySummaryResult | null = null;

  if (env.AI) {
    try {
      const model = env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast";
      const aiRes = await env.AI.run(model, {
        messages: [
          {
            role: "system",
            content:
              "You are a concise, practical meteorologist. Return ONLY valid JSON matching the requested keys.",
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 420,
        temperature: 0.25,
      });
      const text = extractAiText(aiRes);
      const parsed = text ? parseSections(text, fallbackSections, tauronLine, adviceKind) : null;
      if (parsed) {
        result = {
          summary: parsed.dayClothing,
          sections: parsed,
          source: "workers-ai",
        };
      }
    } catch (err) {
      console.error("workers-ai error", err);
    }
  } else if (env.AI_API_BASE_URL) {
    try {
      const base = env.AI_API_BASE_URL.replace(/\/$/, "");
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(env.AI_API_KEY ? { Authorization: `Bearer ${env.AI_API_KEY}` } : {}),
        },
        body: JSON.stringify({
          model: env.AI_MODEL || "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content:
                "You are a concise, practical meteorologist. Return ONLY valid JSON matching the requested keys.",
            },
            { role: "user", content: prompt },
          ],
          max_tokens: 340,
          temperature: 0.25,
        }),
      });
      if (res.ok) {
        const body = (await res.json()) as unknown;
        const text = extractAiText(body);
        const parsed = text ? parseSections(text, fallbackSections, tauronLine, adviceKind) : null;
        if (parsed) {
          result = {
            summary: parsed.dayClothing,
            sections: parsed,
            source: "openai-compat",
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (!result) {
    return {
      summary: fallbackSections.dayClothing,
      sections: fallbackSections,
      source: "template",
    };
  }

  await writeJsonCache(cache, cacheKey, result, 1800);
  return result;
}
