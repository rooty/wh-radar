import { DEFAULT_ALERT_THRESHOLDS, type AlertType } from "../../shared/alerts";
import { escapeHtml, formatBotIndoorLine, formatBotTauronLine } from "../../shared/botI18n";
import type { Lang } from "../../shared/i18n";
import { formatPrecip, formatTemp, formatWind } from "../../shared/units";
import type { ForecastData, Units } from "../../shared/weather";
import { describeWmoCode, isPrecipCode, isStormCode } from "../../shared/wmo";
import type { Env } from "../env";
import { generateDailySummary } from "./aiSummary";
import { markTelegramBlocked } from "./db";
import { getFreshIndoorForBot } from "./indoor";
import { getTauronMorningReportForBot, getTauronTariffAnalysis } from "./tauron";
import { sendTelegramMessage } from "./telegram";
import { fetchForecast, roundCoord } from "./weather";

export interface AlertEvalInput {
  id: number;
  userId: string;
  chatId: number;
  lang: Lang;
  units: Units;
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
}

export interface TriggeredAlert {
  ruleId: number;
  type: AlertType;
  eventKey: string;
  line: string;
}

function toMinutes(hhmm: string): number {
  const [hh, mm] = hhmm.split(":").map(Number);
  return (hh ?? 0) * 60 + (mm ?? 0);
}

/** Возвращает локальную дату (YYYY-MM-DD), час и минуты в часовом поясе локации. */
export function getLocalDateTimeParts(utcMs: number, utcOffsetSeconds: number): {
  date: string;
  hour: number;
  minute: number;
  hhmm: string;
} {
  const local = new Date(utcMs + utcOffsetSeconds * 1000);
  const year = local.getUTCFullYear();
  const month = String(local.getUTCMonth() + 1).padStart(2, "0");
  const day = String(local.getUTCDate()).padStart(2, "0");
  const hour = local.getUTCHours();
  const minute = local.getUTCMinutes();
  return {
    date: `${year}-${month}-${day}`,
    hour,
    minute,
    hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

export function isInQuietHours(
  localHHMM: string,
  quietFrom: string | null,
  quietTo: string | null,
): boolean {
  if (!quietFrom || !quietTo) return false;
  const nowMin = toMinutes(localHHMM);
  const fromMin = toMinutes(quietFrom);
  const toMin = toMinutes(quietTo);
  if (fromMin === toMin) return false;
  if (fromMin < toMin) {
    return nowMin >= fromMin && nowMin < toMin;
  }
  // Ночное окно, например 22:00 .. 07:00
  return nowMin >= fromMin || nowMin < toMin;
}

const ALERT_TEMPLATES: Record<
  Lang,
  {
    header: (city: string) => string;
    precip: (prob: number, mm: number, time: string) => string;
    precipNowcast: (mm: number, time: string) => string;
    tempLow: (temp: string, time: string) => string;
    tempHigh: (temp: string, time: string) => string;
    wind: (speed: string, time: string) => string;
    storm: (time: string) => string;
    pollen: (val: number) => string;
    dailySummary: (wmoEmoji: string, wmoLabel: string, min: string, max: string, precip: string) => string;
  }
> = {
  ru: {
    header: (city) => `🔔 <b>${escapeHtml(city)}</b>`,
    precip: (prob, mm, t) => `☔ Ожидаются осадки около <b>${t}</b> (вероятность ${prob}%, ${mm} мм)`,
    precipNowcast: (mm, t) => `🌧 Осадки начнутся в ближайшие минуты (около <b>${t}</b>, ${mm} мм/15м)`,
    tempLow: (temp, t) => `🥶 Похолодание до <b>${temp}</b> около <b>${t}</b>`,
    tempHigh: (temp, t) => `🥵 Жара до <b>${temp}</b> около <b>${t}</b>`,
    wind: (speed, t) => `💨 Порывы ветра до <b>${speed}</b> около <b>${t}</b>`,
    storm: (t) => `⛈ Возможна гроза около <b>${t}</b>`,
    pollen: (val) => `🌿 Повышенный уровень пыльцы: <b>${val}</b> зёрен/м³`,
    dailySummary: (e, lbl, min, max, p) =>
      `🌅 Сводка на сегодня: ${e} ${escapeHtml(lbl)}, от ${min} до <b>${max}</b>, осадки ${p}`,
  },
  en: {
    header: (city) => `🔔 <b>${escapeHtml(city)}</b>`,
    precip: (prob, mm, t) => `☔ Precipitation expected around <b>${t}</b> (${prob}%, ${mm} mm)`,
    precipNowcast: (mm, t) => `🌧 Precipitation starting soon (around <b>${t}</b>, ${mm} mm/15m)`,
    tempLow: (temp, t) => `🥶 Temperature dropping to <b>${temp}</b> around <b>${t}</b>`,
    tempHigh: (temp, t) => `🥵 Heat up to <b>${temp}</b> around <b>${t}</b>`,
    wind: (speed, t) => `💨 Wind gusts up to <b>${speed}</b> around <b>${t}</b>`,
    storm: (t) => `⛈ Thunderstorm possible around <b>${t}</b>`,
    pollen: (val) => `🌿 Elevated pollen level: <b>${val}</b> grains/m³`,
    dailySummary: (e, lbl, min, max, p) =>
      `🌅 Today's forecast: ${e} ${escapeHtml(lbl)}, ${min} to <b>${max}</b>, precip ${p}`,
  },
  uk: {
    header: (city) => `🔔 <b>${escapeHtml(city)}</b>`,
    precip: (prob, mm, t) => `☔ Очікуються опади близько <b>${t}</b> (імовірність ${prob}%, ${mm} мм)`,
    precipNowcast: (mm, t) => `🌧 Опади почнуться найближчим часом (близько <b>${t}</b>, ${mm} мм/15хв)`,
    tempLow: (temp, t) => `🥶 Похолодання до <b>${temp}</b> близько <b>${t}</b>`,
    tempHigh: (temp, t) => `🥵 Спека до <b>${temp}</b> близько <b>${t}</b>`,
    wind: (speed, t) => `💨 Пориви вітру до <b>${speed}</b> близько <b>${t}</b>`,
    storm: (t) => `⛈ Можлива гроза близько <b>${t}</b>`,
    pollen: (val) => `🌿 Підвищений рівень пилку: <b>${val}</b> зерен/м³`,
    dailySummary: (e, lbl, min, max, p) =>
      `🌅 Зведення на сьогодні: ${e} ${escapeHtml(lbl)}, від ${min} до <b>${max}</b>, опади ${p}`,
  },
  pl: {
    header: (city) => `🔔 <b>${escapeHtml(city)}</b>`,
    precip: (prob, mm, t) => `☔ Oczekiwane opady około <b>${t}</b> (szansa ${prob}%, ${mm} mm)`,
    precipNowcast: (mm, t) => `🌧 Opady wkrótce (około <b>${t}</b>, ${mm} mm/15m)`,
    tempLow: (temp, t) => `🥶 Ochłodzenie do <b>${temp}</b> około <b>${t}</b>`,
    tempHigh: (temp, t) => `🥵 Upał do <b>${temp}</b> około <b>${t}</b>`,
    wind: (speed, t) => `💨 Porywy wiatru do <b>${speed}</b> około <b>${t}</b>`,
    storm: (t) => `⛈ Możliwa burza około <b>${t}</b>`,
    pollen: (val) => `🌿 Podwyższony poziom pyłków: <b>${val}</b> ziaren/m³`,
    dailySummary: (e, lbl, min, max, p) =>
      `🌅 Prognoza na dziś: ${e} ${escapeHtml(lbl)}, od ${min} do <b>${max}</b>, opady ${p}`,
  },
};

const CLOTHING_LABEL: Record<Lang, string> = {
  ru: "Одежда на день",
  en: "What to wear today",
  uk: "Як одягатися на день",
  pl: "Jak się ubrać na dzień",
};

const ALLERGENS_LABEL: Record<Lang, string> = {
  ru: "Пыль и аллергены",
  en: "Dust & allergens",
  uk: "Пил та алергени",
  pl: "Pył i alergeny",
};

export function evaluateAlertRule(
  rule: AlertEvalInput,
  forecast: ForecastData,
  nowMs = Date.now(),
): TriggeredAlert | null {
  const localNow = getLocalDateTimeParts(nowMs, forecast.location.utcOffsetSeconds);
  const tmpl = ALERT_TEMPLATES[rule.lang];
  const threshold = rule.threshold ?? DEFAULT_ALERT_THRESHOLDS[rule.type] ?? 0;

  if (rule.type === "daily_summary") {
    const targetHHMM = rule.sendAt ?? "08:00";
    const diff = toMinutes(localNow.hhmm) - toMinutes(targetHHMM);
    // Срабатываем в пределах 30-минутного окна после выбранного времени (дедупликация 1/день)
    if (diff < 0 || diff >= 30) return null;
    const today = forecast.daily[0];
    if (!today) return null;
    const wmo = describeWmoCode(today.weatherCode, rule.lang, true);
    return {
      ruleId: rule.id,
      type: rule.type,
      eventKey: `daily:${localNow.date}`,
      line: tmpl.dailySummary(
        wmo.emoji,
        wmo.label,
        formatTemp(today.tempMin, rule.units, false),
        formatTemp(today.tempMax, rule.units),
        formatPrecip(today.precipitationSum, rule.units, rule.lang),
      ),
    };
  }

  if (isInQuietHours(localNow.hhmm, rule.quietFrom, rule.quietTo)) {
    return null;
  }

  // Если прошло >= 30 минут текущего часа (например, 21:45), отсчитываем окно от следующего часа (22:00),
  // чтобы не показывать время из прошлого
  const effectiveMs = nowMs + (localNow.minute >= 30 ? (60 - localNow.minute) * 60_000 : 0);
  const windowStart = getLocalDateTimeParts(effectiveMs, forecast.location.utcOffsetSeconds);
  const nowLocalKey = `${windowStart.date}T${String(windowStart.hour).padStart(2, "0")}:00`;
  const startIdx = Math.max(
    0,
    forecast.hourly.findIndex((h) => h.time >= nowLocalKey),
  );
  const windowHours = forecast.hourly.slice(startIdx, startIdx + Math.max(1, rule.leadHours));
  if (windowHours.length === 0) return null;

  const windowBucket = Math.floor(localNow.hour / 6);
  const eventKey = `${rule.type}:${localNow.date}:b${windowBucket}`;

  if (rule.type === "precip") {
    const nowcastHit = (forecast.minutely15 ?? []).find(
      (m) => m.time >= nowLocalKey && (m.precipitation >= 0.15 || isPrecipCode(m.weatherCode)),
    );
    if (nowcastHit && nowcastHit.precipitation >= 0.15) {
      const time = nowcastHit.time.split("T")[1]?.slice(0, 5) ?? nowcastHit.time;
      return {
        ruleId: rule.id,
        type: rule.type,
        eventKey,
        line: tmpl.precipNowcast(Math.round(nowcastHit.precipitation * 10) / 10, time),
      };
    }

    const hit = windowHours.find(
      (h) =>
        h.precipitationProbability >= threshold ||
        (h.precipitation >= 0.3 && isPrecipCode(h.weatherCode)),
    );
    if (!hit) return null;
    const time = hit.time.split("T")[1]?.slice(0, 5) ?? hit.time;
    return {
      ruleId: rule.id,
      type: rule.type,
      eventKey,
      line: tmpl.precip(Math.round(hit.precipitationProbability), Math.round(hit.precipitation * 10) / 10, time),
    };
  }

  if (rule.type === "temp_low") {
    let minPt = windowHours[0]!;
    for (const h of windowHours) {
      if (h.temperature < minPt.temperature) minPt = h;
    }
    if (minPt.temperature > threshold) return null;
    const time = minPt.time.split("T")[1]?.slice(0, 5) ?? minPt.time;
    return {
      ruleId: rule.id,
      type: rule.type,
      eventKey,
      line: tmpl.tempLow(formatTemp(minPt.temperature, rule.units), time),
    };
  }

  if (rule.type === "temp_high") {
    let maxPt = windowHours[0]!;
    for (const h of windowHours) {
      if (h.temperature > maxPt.temperature) maxPt = h;
    }
    if (maxPt.temperature < threshold) return null;
    const time = maxPt.time.split("T")[1]?.slice(0, 5) ?? maxPt.time;
    return {
      ruleId: rule.id,
      type: rule.type,
      eventKey,
      line: tmpl.tempHigh(formatTemp(maxPt.temperature, rule.units), time),
    };
  }

  if (rule.type === "wind") {
    let maxWindPt = windowHours[0]!;
    for (const h of windowHours) {
      if (h.windGusts > maxWindPt.windGusts) maxWindPt = h;
    }
    if (maxWindPt.windGusts < threshold) return null;
    const time = maxWindPt.time.split("T")[1]?.slice(0, 5) ?? maxWindPt.time;
    return {
      ruleId: rule.id,
      type: rule.type,
      eventKey,
      line: tmpl.wind(formatWind(maxWindPt.windGusts, rule.units, rule.lang), time),
    };
  }

  if (rule.type === "storm") {
    const hit = windowHours.find((h) => isStormCode(h.weatherCode));
    if (!hit) return null;
    const time = hit.time.split("T")[1]?.slice(0, 5) ?? hit.time;
    return {
      ruleId: rule.id,
      type: rule.type,
      eventKey,
      line: tmpl.storm(time),
    };
  }

  if (rule.type === "pollen") {
    const maxPollen = forecast.airQuality?.pollen?.maxPollen;
    if (maxPollen === null || maxPollen === undefined || maxPollen < threshold) return null;
    return {
      ruleId: rule.id,
      type: rule.type,
      eventKey: `pollen:${localNow.date}`,
      line: tmpl.pollen(Math.round(maxPollen)),
    };
  }

  return null;
}

interface HomeAlertCandidate {
  key: string;
  format: (lang: Lang) => string;
}

async function runHomeAndSyncAlerts(
  env: Env,
  token: string,
  nowMs: number,
  fetchImpl: typeof fetch,
): Promise<number> {
  const nowSec = Math.floor(nowMs / 1000);
  const utcParts = getLocalDateTimeParts(nowMs, 3600);
  const bucket6h = Math.floor(utcParts.hour / 6);
  const candidates: HomeAlertCandidate[] = [];

  try {
    const indoor = await env.DB.prepare(
      `SELECT device_id, room_name, humidity, pm25, pre_filter_pct, recorded_at
       FROM indoor_latest
       WHERE recorded_at >= ?
       ORDER BY recorded_at DESC
       LIMIT 1`,
    )
      .bind(nowSec - 1800)
      .first<{
        device_id: string;
        room_name: string;
        humidity: number | null;
        pm25: number | null;
        pre_filter_pct: number | null;
        recorded_at: number;
      }>();

    if (indoor) {
      const room = escapeHtml(indoor.room_name);
      if (indoor.pm25 !== null && indoor.pm25 >= 25) {
        const pmVal = indoor.pm25;
        candidates.push({
          key: `home:pm25:${indoor.device_id}:${utcParts.date}:b${bucket6h}`,
          format: (lang) =>
            ({
              ru: `🏠 <b>${room}:</b> повышен PM2.5 — <b>${pmVal} µg/m³</b>. Включите очиститель посильнее.`,
              en: `🏠 <b>${room}:</b> elevated PM2.5 — <b>${pmVal} µg/m³</b>. Increase purifier speed.`,
              uk: `🏠 <b>${room}:</b> підвищений PM2.5 — <b>${pmVal} µg/m³</b>. Збільште режим очищувача.`,
              pl: `🏠 <b>${room}:</b> podwyższone PM2.5 — <b>${pmVal} µg/m³</b>. Zwiększ moc oczyszczacza.`,
            })[lang],
        });
      }
      if (indoor.humidity !== null && indoor.humidity < 35) {
        const humVal = Math.round(indoor.humidity);
        candidates.push({
          key: `home:dry:${indoor.device_id}:${utcParts.date}:b${bucket6h}`,
          format: (lang) =>
            ({
              ru: `💧 <b>${room}:</b> сухой воздух (<b>${humVal}%</b>). Стоит увлажнить помещение.`,
              en: `💧 <b>${room}:</b> dry indoor air (<b>${humVal}%</b>). Consider humidifying.`,
              uk: `💧 <b>${room}:</b> сухе повітря (<b>${humVal}%</b>). Варто зволожити кімнату.`,
              pl: `💧 <b>${room}:</b> suche powietrze (<b>${humVal}%</b>). Warto nawilżyć pokój.`,
            })[lang],
        });
      }
      if (indoor.pre_filter_pct !== null && indoor.pre_filter_pct <= 10) {
        const pct = indoor.pre_filter_pct;
        candidates.push({
          key: `home:prefilter:${indoor.device_id}:${Math.floor(nowSec / (3 * 86400))}`,
          format: (lang) =>
            ({
              ru: `🛡 <b>${room}:</b> ресурс префильтра на исходе (<b>${pct}%</b>) — пора пропылесосить сетку.`,
              en: `🛡 <b>${room}:</b> pre-filter life is low (<b>${pct}%</b>) — time to clean it.`,
              uk: `🛡 <b>${room}:</b> ресурс префільтра завершується (<b>${pct}%</b>) — час очистити сітку.`,
              pl: `🛡 <b>${room}:</b> niski stan filtra wstępnego (<b>${pct}%</b>) — czas na czyszczenie.`,
            })[lang],
        });
      }
    }

    const latestAny = await env.DB.prepare(
      `SELECT device_id, room_name, recorded_at
       FROM indoor_latest
       ORDER BY recorded_at DESC
       LIMIT 1`,
    ).first<{ device_id: string; room_name: string; recorded_at: number }>();

    if (latestAny && nowSec - latestAny.recorded_at > 35 * 60) {
      const room = escapeHtml(latestAny.room_name);
      const offlineMin = Math.round((nowSec - latestAny.recorded_at) / 60);
      candidates.push({
        key: `home:offline:${latestAny.device_id}`,
        format: (lang) =>
          ({
            ru: `⚠️ <b>${room}:</b> дом офлайн ${offlineMin} мин — возможно, пропал свет или интернет.`,
            en: `⚠️ <b>${room}:</b> home sensor offline for ${offlineMin} min — power or internet may be down.`,
            uk: `⚠️ <b>${room}:</b> дім офлайн ${offlineMin} хв — можливо, зникло світло або інтернет.`,
            pl: `⚠️ <b>${room}:</b> czujnik offline od ${offlineMin} min — możliwy brak prądu lub internetu.`,
          })[lang],
      });
    }

    const tauronMax = await env.DB.prepare("SELECT MAX(ts) as last_ts FROM tauron_readings").first<{
      last_ts: string | null;
    }>();
    if (tauronMax?.last_ts) {
      const lastMs = Date.parse(`${tauronMax.last_ts.slice(0, 10)}T12:00:00Z`);
      if (!Number.isNaN(lastMs) && nowMs - lastMs > 3 * 24 * 3600 * 1000) {
        const lastDate = tauronMax.last_ts.slice(0, 10);
        candidates.push({
          key: `sync:tauron:stale:${utcParts.date}`,
          format: (lang) =>
            ({
              ru: `⚠️ <b>Tauron eLicznik:</b> нет новых данных с <b>${lastDate}</b>. Проверьте sync на Raspberry Pi.`,
              en: `⚠️ <b>Tauron eLicznik:</b> no new readings since <b>${lastDate}</b>. Check Raspberry Pi sync.`,
              uk: `⚠️ <b>Tauron eLicznik:</b> немає нових даних із <b>${lastDate}</b>. Перевірте sync на Raspberry Pi.`,
              pl: `⚠️ <b>Tauron eLicznik:</b> brak nowych danych od <b>${lastDate}</b>. Sprawdź sync na Raspberry Pi.`,
            })[lang],
        });
      }

      // Детектор аномальных пиков Tauron по суточному и часовому расходу последнего дня
      const [recentDaysRes, maxHourRow] = await Promise.all([
        env.DB.prepare(
          `SELECT substr(ts, 1, 10) as day, SUM(COALESCE(consumed, 0)) as consumed
           FROM tauron_readings
           WHERE site = 'default'
           GROUP BY day
           ORDER BY day DESC
           LIMIT 15`,
        ).all<{ day: string; consumed: number }>(),
        env.DB.prepare(
          `SELECT substr(ts, 12, 5) as hh, consumed
           FROM tauron_readings
           WHERE site = 'default' AND substr(ts, 1, 10) = ?
           ORDER BY consumed DESC
           LIMIT 1`,
        )
          .bind(tauronMax.last_ts.slice(0, 10))
          .first<{ hh: string; consumed: number }>(),
      ]);

      const recentDays = recentDaysRes.results ?? [];
      const latestDayRow = recentDays[0];
      const baselineDays = recentDays.slice(1);
      if (latestDayRow && baselineDays.length >= 5) {
        const baselineAvg =
          baselineDays.reduce((s, d) => s + (d.consumed ?? 0), 0) / baselineDays.length;
        const latestMs = Date.parse(`${latestDayRow.day}T12:00:00Z`);
        const isRecent = !Number.isNaN(latestMs) && nowMs - latestMs <= 3 * 24 * 3600 * 1000;
        if (
          isRecent &&
          baselineAvg >= 5 &&
          latestDayRow.consumed >= 15 &&
          latestDayRow.consumed >= baselineAvg * 1.4
        ) {
          const pct = Math.round(((latestDayRow.consumed - baselineAvg) / baselineAvg) * 100);
          const dayShort = `${latestDayRow.day.slice(8, 10)}.${latestDayRow.day.slice(5, 7)}`;
          const dayVal = latestDayRow.consumed.toFixed(1);
          const avgVal = baselineAvg.toFixed(1);
          candidates.push({
            key: `tauron:spike:day:${latestDayRow.day}`,
            format: (lang) =>
              ({
                ru: `⚡ <b>Tauron (пик):</b> за ${dayShort} израсходовано <b>${dayVal} кВт·ч</b> (+${pct}% к среднему ${avgVal}).`,
                en: `⚡ <b>Tauron (spike):</b> ${dayShort} reached <b>${dayVal} kWh</b> (+${pct}% vs avg ${avgVal}).`,
                uk: `⚡ <b>Tauron (пік):</b> за ${dayShort} використано <b>${dayVal} кВт·год</b> (+${pct}% до середнього ${avgVal}).`,
                pl: `⚡ <b>Tauron (skok):</b> ${dayShort} zużyto <b>${dayVal} kWh</b> (+${pct}% vs śr. ${avgVal}).`,
              })[lang],
          });
        }
      }

      if (maxHourRow && maxHourRow.consumed >= 4.5) {
        const latestDayIso = tauronMax.last_ts.slice(0, 10);
        const latestMs = Date.parse(`${latestDayIso}T12:00:00Z`);
        if (!Number.isNaN(latestMs) && nowMs - latestMs <= 3 * 24 * 3600 * 1000) {
          const dayShort = `${latestDayIso.slice(8, 10)}.${latestDayIso.slice(5, 7)}`;
          const peakVal = maxHourRow.consumed.toFixed(1);
          const hh = maxHourRow.hh;
          candidates.push({
            key: `tauron:spike:hour:${latestDayIso}`,
            format: (lang) =>
              ({
                ru: `⚡ <b>Tauron (нагрузка):</b> пик ${dayShort} в <b>${hh}</b> — <b>${peakVal} кВт·ч/ч</b>.`,
                en: `⚡ <b>Tauron (peak load):</b> ${dayShort} at <b>${hh}</b> reached <b>${peakVal} kWh/h</b>.`,
                uk: `⚡ <b>Tauron (навантаження):</b> пік ${dayShort} о <b>${hh}</b> — <b>${peakVal} кВт·год/год</b>.`,
                pl: `⚡ <b>Tauron (obciążenie):</b> szczyt ${dayShort} o <b>${hh}</b> — <b>${peakVal} kWh/h</b>.`,
              })[lang],
          });
        }
      }
      // Проверка пересечения граничных условий смены тарифа (G11 -> G12 / G12w) раз в закрытый месяц
      const tariff = await getTauronTariffAnalysis(env.DB, "default");
      const fullMonths = tariff?.monthly.filter((m) => !m.isPartialMonth) ?? [];
      const latestClosed = fullMonths[fullMonths.length - 1];
      if (tariff && tariff.switchSuggested && fullMonths.length >= 2 && latestClosed) {
        const closedEndMs = Date.parse(`${latestClosed.ym}-28T12:00:00Z`);
        const daysSinceClose = !Number.isNaN(closedEndMs)
          ? (nowMs - closedEndMs) / 86_400_000
          : 999;
        if (daysSinceClose >= 0 && daysSinceClose <= 12) {
          const rec = tariff.recommendedTariff;
          const share =
            rec === "G12" ? tariff.recentSummary.g12OffPeakPct : tariff.recentSummary.g12wOffPeakPct;
          const thr =
            rec === "G12"
              ? tariff.thresholds.g12BreakevenPct
              : tariff.thresholds.g12wBreakevenPct;
          const saveMo = Math.round(tariff.recentSummary.monthlyAvgSavingsPln);
          const saveYr = Math.round(tariff.recentSummary.annualizedSavingsPln);
          candidates.push({
            key: `tauron:tariff:${latestClosed.ym}:${rec}`,
            format: (lang) =>
              ({
                ru: `💡 <b>Tauron (смена тарифа):</b> пересечён порог для <b>${rec}</b> — льготная доля <b>${share}%</b> (порог ${thr}%). Экономия ~<b>${saveMo} zł/мес</b> (~${saveYr} zł/год).`,
                en: `💡 <b>Tauron (tariff boundary):</b> <b>${rec}</b> threshold crossed — off-peak share <b>${share}%</b> (breakeven ${thr}%). Est. savings ~<b>${saveMo} zł/mo</b> (~${saveYr} zł/yr).`,
                uk: `💡 <b>Tauron (зміна тарифу):</b> перетнуто поріг для <b>${rec}</b> — пільгова частка <b>${share}%</b> (поріг ${thr}%). Економія ~<b>${saveMo} zł/міс</b> (~${saveYr} zł/рік).`,
                pl: `💡 <b>Tauron (zmiana taryfy):</b> przekroczono próg dla <b>${rec}</b> — poza szczytem <b>${share}%</b> (próg ${thr}%). Oszczędność ~<b>${saveMo} zł/mies.</b> (~${saveYr} zł/rok).`,
              })[lang],
          });
        }
      }
    }

    if (candidates.length === 0) return 0;

    const pending: HomeAlertCandidate[] = [];
    for (const c of candidates) {
      const exists = await env.DB.prepare("SELECT 1 FROM system_alert_log WHERE alert_key = ?")
        .bind(c.key)
        .first();
      if (!exists) pending.push(c);
    }
    if (pending.length === 0) return 0;

    const recipients = await env.DB.prepare(
      `SELECT t.chat_id, u.lang
       FROM telegram_links t
       JOIN users u ON u.id = t.user_id
       WHERE t.blocked = 0`,
    ).all<{ chat_id: number; lang: Lang }>();

    let sent = 0;
    for (const r of recipients.results) {
      const text = pending.map((p) => p.format(r.lang)).join("\n");
      const res = await sendTelegramMessage(token, r.chat_id, text, { fetchImpl });
      if (res.blocked) {
        await markTelegramBlocked(env.DB, r.chat_id);
      } else if (res.ok) {
        sent += 1;
      }
    }

    if (sent > 0) {
      await env.DB.batch(
        pending.map((p) =>
          env.DB.prepare("INSERT OR IGNORE INTO system_alert_log (alert_key) VALUES (?)").bind(p.key),
        ),
      );
    }
    await env.DB.prepare("DELETE FROM system_alert_log WHERE sent_at < unixepoch() - 1209600").run();
    return sent;
  } catch (err) {
    console.error("home/sync alert check failed", err);
    return 0;
  }
}

export async function runScheduledAlerts(
  env: Env,
  nowMs = Date.now(),
  opts: { fetchImpl?: typeof fetch } = {},
): Promise<{ checked: number; sent: number }> {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return { checked: 0, sent: 0 };
  const fetchImpl = opts.fetchImpl ?? fetch;

  const rows = await env.DB.prepare(
    `SELECT
       a.id, t.user_id, a.location_id, a.type, a.threshold, a.lead_hours,
       a.send_at, a.quiet_from, a.quiet_to, a.is_shared,
       l.name as loc_name, l.lat, l.lon,
       u.lang, u.units,
       t.chat_id
     FROM alert_rules a
     JOIN locations l ON l.id = a.location_id
     JOIN telegram_links t ON (
       (a.is_shared = 0 AND t.user_id = a.user_id)
       OR (a.is_shared = 1)
     )
     JOIN users u ON u.id = t.user_id
     LEFT JOIN shared_alert_mutes m ON m.rule_id = a.id AND m.user_id = t.user_id
     WHERE a.enabled = 1 AND t.blocked = 0 AND m.rule_id IS NULL`,
  ).all<{
    id: number;
    user_id: string;
    location_id: number;
    type: AlertType;
    threshold: number | null;
    lead_hours: number;
    send_at: string | null;
    quiet_from: string | null;
    quiet_to: string | null;
    is_shared: number;
    loc_name: string;
    lat: number;
    lon: number;
    lang: Lang;
    units: Units;
    chat_id: number;
  }>();

  let sent = 0;

  if (rows.results.length > 0) {
    // Группируем запросы к Open-Meteo по ячейке ~0.1° (~11 км)
    const cellNeedsAq = new Map<string, boolean>();
    for (const r of rows.results) {
      const key = `${roundCoord(r.lat, 1)},${roundCoord(r.lon, 1)}`;
      if (r.type === "pollen" || r.type === "daily_summary") cellNeedsAq.set(key, true);
      else if (!cellNeedsAq.has(key)) cellNeedsAq.set(key, false);
    }

    const cellForecasts = new Map<string, ForecastData>();
    for (const r of rows.results) {
      const key = `${roundCoord(r.lat, 1)},${roundCoord(r.lon, 1)}`;
      if (!cellForecasts.has(key)) {
        try {
          const { data } = await fetchForecast(r.lat, r.lon, {
            includeAirQuality: cellNeedsAq.get(key) ?? false,
            cacheCoordDecimals: 1,
            fetchImpl,
          });
          cellForecasts.set(key, data);
        } catch (err) {
          console.error("cron forecast fetch failed", key, err);
        }
      }
    }

    // Объединяем сработавшие события по (chat_id, location_id)
    const grouped = new Map<
      string,
      {
        chatId: number;
        lang: Lang;
        units: Units;
        locationName: string;
        forecast: ForecastData;
        items: TriggeredAlert[];
      }
    >();

    for (const r of rows.results) {
      const cellKey = `${roundCoord(r.lat, 1)},${roundCoord(r.lon, 1)}`;
      const forecast = cellForecasts.get(cellKey);
      if (!forecast) continue;

      const triggered = evaluateAlertRule(
        {
          id: r.id,
          userId: r.user_id,
          chatId: r.chat_id,
          lang: r.lang,
          units: r.units,
          locationId: r.location_id,
          locationName: r.loc_name,
          lat: r.lat,
          lon: r.lon,
          type: r.type,
          threshold: r.threshold,
          leadHours: r.lead_hours,
          sendAt: r.send_at,
          quietFrom: r.quiet_from,
          quietTo: r.quiet_to,
        },
        forecast,
        nowMs,
      );
      if (!triggered) continue;

      const dedupKey = r.is_shared === 1 ? `${triggered.eventKey}:c${r.chat_id}` : triggered.eventKey;

      // Проверяем дедупликацию в alert_log
      const alreadySent = await env.DB.prepare(
        "SELECT 1 FROM alert_log WHERE rule_id = ? AND event_key = ?",
      )
        .bind(triggered.ruleId, dedupKey)
        .first();
      if (alreadySent) continue;

      const groupKey = `${r.chat_id}:${r.location_id}`;
      const existing = grouped.get(groupKey) ?? {
        chatId: r.chat_id,
        lang: r.lang,
        units: r.units,
        locationName: r.loc_name,
        forecast,
        items: [],
      };
      existing.items.push({ ...triggered, eventKey: dedupKey });
      grouped.set(groupKey, existing);
    }

    const dailyGroup = Array.from(grouped.values()).find((g) =>
      g.items.some((item) => item.type === "daily_summary"),
    );
    const localTodayIso = dailyGroup
      ? getLocalDateTimeParts(nowMs, dailyGroup.forecast.location.utcOffsetSeconds).date
      : "";
    const [freshIndoor, recentTauron] = dailyGroup
      ? await Promise.all([
          getFreshIndoorForBot(env.DB, Math.floor(nowMs / 1000)),
          getTauronMorningReportForBot(env.DB, localTodayIso),
        ])
      : [null, null];

    for (const group of grouped.values()) {
      const header = ALERT_TEMPLATES[group.lang].header(group.locationName);
      const lines = await Promise.all(
        group.items.map(async (item) => {
          if (item.type !== "daily_summary") return item.line;
          const summaryRes = await generateDailySummary(
            group.forecast,
            group.locationName,
            group.lang,
            group.units,
            env,
            { fetchImpl },
          );
          const parts = [
            item.line,
            `🧥 <b>${CLOTHING_LABEL[group.lang]}:</b> ${escapeHtml(summaryRes.sections.dayClothing)}`,
            `🌿 <b>${ALLERGENS_LABEL[group.lang]}:</b> ${escapeHtml(summaryRes.sections.airAllergens)}`,
          ];
          if (freshIndoor) {
            parts.push(formatBotIndoorLine(freshIndoor, group.lang, group.units));
          }
          if (recentTauron) {
            parts.push(formatBotTauronLine(recentTauron, group.lang));
          }
          return parts.join("\n");
        }),
      );
      const text = [header, ...lines].join("\n");
      const res = await sendTelegramMessage(token, group.chatId, text, { fetchImpl });

      if (res.blocked) {
        await markTelegramBlocked(env.DB, group.chatId);
        continue;
      }

      if (res.ok) {
        sent += 1;
        await env.DB.batch(
          group.items.map((item) =>
            env.DB.prepare("INSERT OR IGNORE INTO alert_log (rule_id, event_key) VALUES (?, ?)").bind(
              item.ruleId,
              item.eventKey,
            ),
          ),
        );
      }
    }

    // Чистим старый журнал оповещений (> 7 дней)
    await env.DB.prepare("DELETE FROM alert_log WHERE sent_at < unixepoch() - 604800").run();
  }

  sent += await runHomeAndSyncAlerts(env, token, nowMs, fetchImpl);

  return { checked: rows.results.length, sent };
}
