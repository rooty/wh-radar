import type { Lang } from "../../shared/i18n";
import { formatTemp, formatWind } from "../../shared/units";
import type { ForecastData, Units } from "../../shared/weather";
import { describeWmoCode, isPrecipCode } from "../../shared/wmo";
import type { Env } from "../env";
import { getDefaultCache, readJsonCache, writeJsonCache, type CacheAdapter } from "./cache";
import { roundCoord } from "./weather";

export interface DailySummaryResult {
  summary: string;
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
    intro: (city: string, cond: string, curTemp: string, min: string, max: string) => string;
    rainAt: (time: string, prob: number) => string;
    dryNext: string;
    windy: (gust: string) => string;
    frostGarden: string;
  }
> = {
  ru: {
    intro: (city, cond, cur, min, max) =>
      `${city}: сейчас ${cond.toLowerCase()}, ${cur} (днём от ${min} до ${max}).`,
    rainAt: (time, prob) => `Ожидаются осадки около ${time} (вероятность ${prob}%) — захватите зонт.`,
    dryNext: "В ближайшие 12 часов существенных осадков не ожидается.",
    windy: (gust) => `Порывы ветра до ${gust}.`,
    frostGarden: "Ночью возможны заморозки на почве.",
  },
  en: {
    intro: (city, cond, cur, min, max) =>
      `${city}: currently ${cond.toLowerCase()}, ${cur} (today ${min} to ${max}).`,
    rainAt: (time, prob) => `Precipitation expected around ${time} (${prob}% chance) — bring an umbrella.`,
    dryNext: "No significant precipitation expected over the next 12 hours.",
    windy: (gust) => `Wind gusts up to ${gust}.`,
    frostGarden: "Ground frost is possible overnight.",
  },
  uk: {
    intro: (city, cond, cur, min, max) =>
      `${city}: зараз ${cond.toLowerCase()}, ${cur} (протягом дня від ${min} до ${max}).`,
    rainAt: (time, prob) => `Очікуються опади близько ${time} (імовірність ${prob}%) — візьміть парасольку.`,
    dryNext: "Протягом найближчих 12 годин суттєвих опадів не очікується.",
    windy: (gust) => `Пориви вітру до ${gust}.`,
    frostGarden: "Уночі можливі заморозки на ґрунті.",
  },
  pl: {
    intro: (city, cond, cur, min, max) =>
      `${city}: obecnie ${cond.toLowerCase()}, ${cur} (w ciągu dnia od ${min} do ${max}).`,
    rainAt: (time, prob) => `Opady spodziewane około ${time} (szansa ${prob}%) — zabierz parasol.`,
    dryNext: "W ciągu najbliższych 12 godzin bez większych opadów.",
    windy: (gust) => `Porywy wiatru do ${gust}.`,
    frostGarden: "W nocy możliwe przygruntowe przymrozki.",
  },
};

export function buildDeterministicSummary(
  forecast: ForecastData,
  cityName: string,
  lang: Lang,
  units: Units,
): string {
  const c = TEMPLATE_COPY[lang];
  const today = forecast.daily[0];
  const wmo = describeWmoCode(forecast.current.weatherCode, lang, forecast.current.isDay);
  const curTemp = formatTemp(forecast.current.temperature, units);
  const minT = formatTemp(today?.tempMin ?? forecast.current.temperature, units, false);
  const maxT = formatTemp(today?.tempMax ?? forecast.current.temperature, units);

  const parts: string[] = [c.intro(cityName, wmo.label, curTemp, minT, maxT)];
  const next12 = forecast.hourly.slice(0, 12);
  const rainHour = next12.find(
    (h) => h.precipitationProbability >= 50 || h.precipitation >= 0.3 || isPrecipCode(h.weatherCode),
  );

  if (rainHour) {
    const time = rainHour.time.split("T")[1]?.slice(0, 5) ?? rainHour.time;
    parts.push(c.rainAt(time, Math.round(rainHour.precipitationProbability)));
  } else {
    parts.push(c.dryNext);
  }

  const maxGust = Math.max(forecast.current.windGusts, ...next12.map((h) => h.windGusts));
  if (maxGust >= 11) {
    parts.push(c.windy(formatWind(maxGust, units, lang)));
  } else if (forecast.garden?.frostRisk) {
    parts.push(c.frostGarden);
  }

  return parts.join(" ");
}

function buildPrompt(forecast: ForecastData, cityName: string, lang: Lang, units: Units): string {
  const today = forecast.daily[0];
  const wmo = describeWmoCode(forecast.current.weatherCode, lang, forecast.current.isDay);
  const next12 = forecast.hourly.slice(0, 12).map((h) => ({
    t: h.time.split("T")[1]?.slice(0, 5),
    temp: formatTemp(h.temperature, units),
    precipProb: `${Math.round(h.precipitationProbability)}%`,
    precipMm: h.precipitation,
    gust: formatWind(h.windGusts, units, lang),
  }));

  return [
    `Write a concise 2-sentence weather briefing ONLY in ${LANG_NAME[lang]} for ${cityName}.`,
    `Output ONLY the 2 sentences, no intro phrase, no markdown, no emojis.`,
    `Rules: mention rain/umbrella ONLY if precipProb >= 40% or precipMm > 0; mention strong wind ONLY if gust >= 10 m/s (or 22 mph); if frostRisk is true, mention frost risk; mention air quality ONLY if AQI > 60.`,
    `Data: now=${formatTemp(forecast.current.temperature, units)} (feels ${formatTemp(forecast.current.apparentTemperature, units)}), ${wmo.label}, today=${today ? `${formatTemp(today.tempMin, units)}..${formatTemp(today.tempMax, units)}` : "n/a"}, AQI=${forecast.airQuality?.europeanAqi ?? "n/a"}, frostRisk=${Boolean(forecast.garden?.frostRisk)}.`,
    `Next12h=${JSON.stringify(next12)}`,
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
  const choice = obj.choices?.[0]?.message?.content;
  if (typeof choice === "string" && choice.trim()) {
    return choice.trim();
  }
  return undefined;
}

export async function generateDailySummary(
  forecast: ForecastData,
  cityName: string,
  lang: Lang,
  units: Units,
  env: Env,
  opts: { fetchImpl?: typeof fetch; cache?: CacheAdapter } = {},
): Promise<DailySummaryResult> {
  const { fetchImpl = fetch, cache = getDefaultCache() } = opts;
  const rLat = roundCoord(forecast.location.lat, 2);
  const rLon = roundCoord(forecast.location.lon, 2);
  const hourBucket = forecast.current.time.slice(0, 13);
  const providerTag = env.AI ? `cf:${env.AI_MODEL || "fast"}` : env.AI_API_BASE_URL ? "oai" : "tpl";
  const cacheKey = `https://cache.wh-radar.internal/v2/summary?lat=${rLat}&lon=${rLon}&lang=${lang}&u=${units}&h=${encodeURIComponent(hourBucket)}&p=${encodeURIComponent(providerTag)}`;

  const cached = await readJsonCache<DailySummaryResult>(cache, cacheKey);
  if (cached) return cached;

  let result: DailySummaryResult | null = null;
  const prompt = buildPrompt(forecast, cityName, lang, units);

  if (env.AI) {
    try {
      const model = env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast";
      const aiRes = await env.AI.run(model, {
        messages: [
          {
            role: "system",
            content:
              "You are a concise, practical meteorologist. Respond directly in the requested language without preambles.",
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 180,
        temperature: 0.3,
      });
      const text = extractAiText(aiRes);
      if (text) {
        result = { summary: text, source: "workers-ai" };
      } else {
        console.warn("workers-ai empty response", JSON.stringify(aiRes));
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
            { role: "system", content: "You are a concise, practical meteorologist." },
            { role: "user", content: prompt },
          ],
          max_tokens: 180,
          temperature: 0.4,
        }),
      });
      if (res.ok) {
        const body = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = body.choices?.[0]?.message?.content?.trim();
        if (text) {
          result = { summary: text, source: "openai-compat" };
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (!result) {
    return {
      summary: buildDeterministicSummary(forecast, cityName, lang, units),
      source: "template",
    };
  }

  await writeJsonCache(cache, cacheKey, result, 1800);
  return result;
}
