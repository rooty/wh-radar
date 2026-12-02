import type { Lang } from "./i18n";
import { formatPrecip, formatPressure, formatTemp, formatWind, formatWindDirection } from "./units";
import type { ForecastData, Units } from "./weather";
import { describeWmoCode } from "./wmo";

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

interface BotCopy {
  welcome: string;
  linkedOk: string;
  linkExpired: string;
  noLocation: string;
  cityNotFound: (query: string) => string;
  locationSaved: (name: string) => string;
  nowTitle: (city: string) => string;
  todayTitle: (city: string) => string;
  weekTitle: (city: string) => string;
  feelsLike: string;
  wind: string;
  humidity: string;
  pressure: string;
  precip: string;
  savePlaceBtn: string;
  settingsTitle: string;
  unitsLabel: string;
  langLabel: string;
  alertsEmpty: string;
  alertsTitle: string;
  stoppedAll: string;
  helpText: string;
}

export const BOT_COPY: Record<Lang, BotCopy> = {
  ru: {
    welcome:
      "Привет! Я бот <b>wh-radar</b>.\nОтправьте название города или геопозицию, чтобы узнать погоду.\n\nКоманды:\n/now — погода сейчас\n/today — прогноз на сегодня\n/week — на 7 дней\n/alerts — правила оповещений\n/settings — язык и единицы\n/stop — отключить все оповещения",
    linkedOk: "✅ Telegram подключён к вашему профилю wh-radar!",
    linkExpired: "⚠️ Ссылка для подключения устарела или уже использована. Создайте новую на сайте.",
    noLocation: "Сначала отправьте название города (например, <code>Варшава</code>) или свою геопозицию 📍.",
    cityNotFound: (q) => `Город «${escapeHtml(q)}» не найден. Попробуйте уточнить название.`,
    locationSaved: (name) => `⭐ Место «${escapeHtml(name)}» сохранено для быстрых команд.`,
    nowTitle: (city) => `<b>${escapeHtml(city)}</b> — сейчас`,
    todayTitle: (city) => `<b>${escapeHtml(city)}</b> — по часам`,
    weekTitle: (city) => `<b>${escapeHtml(city)}</b> — на 7 дней`,
    feelsLike: "Ощущается",
    wind: "Ветер",
    humidity: "Влажность",
    pressure: "Давление",
    precip: "Осадки",
    savePlaceBtn: "⭐ Сохранить как основное место",
    settingsTitle: "⚙️ <b>Настройки бота</b>",
    unitsLabel: "Единицы",
    langLabel: "Язык",
    alertsEmpty: "У вас пока нет правил оповещений. Настройте их на сайте wh-radar.",
    alertsTitle: "🔔 <b>Ваши оповещения</b> (нажмите для вкл/выкл):",
    stoppedAll: "🔕 Все оповещения отключены. Включить их можно командой /alerts или на сайте.",
    helpText:
      "Отправьте название города или геолокацию.\nКоманды: /now, /today, /week, /alerts, /settings, /stop",
  },
  en: {
    welcome:
      "Hi! I am the <b>wh-radar</b> bot.\nSend a city name or share your location to get the forecast.\n\nCommands:\n/now — current weather\n/today — today's hourly forecast\n/week — 7-day forecast\n/alerts — alert rules\n/settings — language & units\n/stop — pause all alerts",
    linkedOk: "✅ Telegram has been linked to your wh-radar profile!",
    linkExpired: "⚠️ This link has expired or was already used. Generate a new one on the website.",
    noLocation: "Send a city name (e.g. <code>Warsaw</code>) or share your location 📍 first.",
    cityNotFound: (q) => `City “${escapeHtml(q)}” was not found. Try a different spelling.`,
    locationSaved: (name) => `⭐ Saved “${escapeHtml(name)}” as your default place.`,
    nowTitle: (city) => `<b>${escapeHtml(city)}</b> — now`,
    todayTitle: (city) => `<b>${escapeHtml(city)}</b> — hourly`,
    weekTitle: (city) => `<b>${escapeHtml(city)}</b> — 7-day forecast`,
    feelsLike: "Feels like",
    wind: "Wind",
    humidity: "Humidity",
    pressure: "Pressure",
    precip: "Precip",
    savePlaceBtn: "⭐ Save as default place",
    settingsTitle: "⚙️ <b>Bot settings</b>",
    unitsLabel: "Units",
    langLabel: "Language",
    alertsEmpty: "You have no alert rules yet. Configure them on the wh-radar website.",
    alertsTitle: "🔔 <b>Your alerts</b> (tap to toggle):",
    stoppedAll: "🔕 All alerts have been paused. Re-enable them via /alerts or on the website.",
    helpText: "Send a city name or location.\nCommands: /now, /today, /week, /alerts, /settings, /stop",
  },
  uk: {
    welcome:
      "Привіт! Я бот <b>wh-radar</b>.\nНадішліть назву міста або геолокацію, щоб дізнатися погоду.\n\nКоманди:\n/now — погода зараз\n/today — прогноз на сьогодні\n/week — на 7 днів\n/alerts — правила сповіщень\n/settings — мова та одиниці\n/stop — вимкнути всі сповіщення",
    linkedOk: "✅ Telegram підключено до вашого профілю wh-radar!",
    linkExpired: "⚠️ Посилання застаріло або вже використане. Створіть нове на сайті.",
    noLocation: "Спочатку надішліть назву міста (наприклад, <code>Київ</code>) або свою геолокацію 📍.",
    cityNotFound: (q) => `Місто «${escapeHtml(q)}» не знайдено. Спробуйте уточнити назву.`,
    locationSaved: (name) => `⭐ Місце «${escapeHtml(name)}» збережено як основне.`,
    nowTitle: (city) => `<b>${escapeHtml(city)}</b> — зараз`,
    todayTitle: (city) => `<b>${escapeHtml(city)}</b> — погодинно`,
    weekTitle: (city) => `<b>${escapeHtml(city)}</b> — на 7 днів`,
    feelsLike: "Відчувається",
    wind: "Вітер",
    humidity: "Вологість",
    pressure: "Тиск",
    precip: "Опади",
    savePlaceBtn: "⭐ Зберегти як основне місце",
    settingsTitle: "⚙️ <b>Налаштування бота</b>",
    unitsLabel: "Одиниці",
    langLabel: "Мова",
    alertsEmpty: "У вас ще немає правил сповіщень. Налаштуйте їх на сайті wh-radar.",
    alertsTitle: "🔔 <b>Ваші сповіщення</b> (натисніть, щоб увімк/вимк):",
    stoppedAll: "🔕 Усі сповіщення вимкнено. Увімкнути можна командою /alerts або на сайті.",
    helpText:
      "Надішліть назву міста або геолокацію.\nКоманди: /now, /today, /week, /alerts, /settings, /stop",
  },
  pl: {
    welcome:
      "Cześć! Jestem botem <b>wh-radar</b>.\nWyślij nazwę miasta lub lokalizację, aby sprawdzić pogodę.\n\nKomendy:\n/now — pogoda teraz\n/today — prognoza godzinowa\n/week — na 7 dni\n/alerts — reguły alertów\n/settings — język i jednostki\n/stop — wyłącz wszystkie alerty",
    linkedOk: "✅ Telegram został połączony z Twoim profilem wh-radar!",
    linkExpired: "⚠️ Link wygasł lub został już użyty. Wygeneruj nowy na stronie.",
    noLocation: "Najpierw wyślij nazwę miasta (np. <code>Warszawa</code>) lub lokalizację 📍.",
    cityNotFound: (q) => `Nie znaleziono miasta „${escapeHtml(q)}”. Spróbuj innej pisowni.`,
    locationSaved: (name) => `⭐ Zapisano „${escapeHtml(name)}” jako domyślne miejsce.`,
    nowTitle: (city) => `<b>${escapeHtml(city)}</b> — teraz`,
    todayTitle: (city) => `<b>${escapeHtml(city)}</b> — godzinowo`,
    weekTitle: (city) => `<b>${escapeHtml(city)}</b> — na 7 dni`,
    feelsLike: "Odczuwalna",
    wind: "Wiatr",
    humidity: "Wilgotność",
    pressure: "Ciśnienie",
    precip: "Opady",
    savePlaceBtn: "⭐ Zapisz jako domyślne miejsce",
    settingsTitle: "⚙️ <b>Ustawienia bota</b>",
    unitsLabel: "Jednostki",
    langLabel: "Język",
    alertsEmpty: "Nie masz jeszcze reguł alertów. Skonfiguruj je na stronie wh-radar.",
    alertsTitle: "🔔 <b>Twoje alerty</b> (kliknij, aby przełączyć):",
    stoppedAll: "🔕 Wszystkie alerty wyłączone. Włącz je ponownie przez /alerts lub na stronie.",
    helpText:
      "Wyślij nazwę miasta lub lokalizację.\nKomendy: /now, /today, /week, /alerts, /settings, /stop",
  },
};

export function formatBotNow(
  city: string,
  forecast: ForecastData,
  lang: Lang,
  units: Units,
): string {
  const c = BOT_COPY[lang];
  const cur = forecast.current;
  const wmo = describeWmoCode(cur.weatherCode, lang, cur.isDay);
  const lines = [
    c.nowTitle(city),
    `${wmo.emoji} <b>${formatTemp(cur.temperature, units)}</b> · ${escapeHtml(wmo.label)}`,
    `${c.feelsLike}: ${formatTemp(cur.apparentTemperature, units)}`,
    `${c.wind}: ${formatWind(cur.windSpeed, units, lang)} ${formatWindDirection(cur.windDirection, lang)}`,
    `${c.humidity}: ${Math.round(cur.humidity)}% · ${c.pressure}: ${formatPressure(cur.pressure, units, lang)}`,
  ];
  if (cur.precipitation > 0) {
    lines.push(`${c.precip}: ${formatPrecip(cur.precipitation, units, lang)}`);
  }
  return lines.join("\n");
}

export function formatBotToday(
  city: string,
  forecast: ForecastData,
  lang: Lang,
  units: Units,
): string {
  const c = BOT_COPY[lang];
  // Показываем шаг каждые 3 часа на ближайшие 24 часа
  const slices = forecast.hourly.slice(0, 24).filter((_, idx) => idx % 3 === 0);
  const rows = slices.map((h) => {
    const time = h.time.split("T")[1]?.slice(0, 5) ?? h.time;
    const wmo = describeWmoCode(h.weatherCode, lang, h.isDay);
    const prob = h.precipitationProbability >= 15 ? ` 💧${Math.round(h.precipitationProbability)}%` : "";
    return `<code>${time}</code> ${wmo.emoji} <b>${formatTemp(h.temperature, units)}</b> · ${formatWind(h.windSpeed, units, lang)}${prob}`;
  });
  return [c.todayTitle(city), ...rows].join("\n");
}

export function formatBotWeek(
  city: string,
  forecast: ForecastData,
  lang: Lang,
  units: Units,
): string {
  const c = BOT_COPY[lang];
  const rows = forecast.daily.slice(0, 7).map((d) => {
    const wmo = describeWmoCode(d.weatherCode, lang, true);
    const shortDate = d.date.slice(5).split("-").reverse().join(".");
    const prob = d.precipitationProbabilityMax >= 20 ? ` 💧${Math.round(d.precipitationProbabilityMax)}%` : "";
    return `<code>${shortDate}</code> ${wmo.emoji} ${formatTemp(d.tempMin, units, false)}..<b>${formatTemp(d.tempMax, units, false)}</b> · ${escapeHtml(wmo.label)}${prob}`;
  });
  return [c.weekTitle(city), ...rows].join("\n");
}
