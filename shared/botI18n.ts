import { formatBotCommandLines } from "./botCommands";
import type { Lang } from "./i18n";
import type { IndoorDeviceDTO } from "./indoor";
import { daysInYearMonth, estimateTauronCostPln, type TauronMorningReport, type TauronSummaryDTO } from "./tauron";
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
      `Привет! Я бот <b>wh-radar</b>.\nОтправьте название города или геопозицию, чтобы узнать погоду.\n\nКоманды:\n${formatBotCommandLines("ru")}`,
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
      `Отправьте название города или геолокацию 📍, либо используйте inline-режим в любом чате (<code>@wh_radar_bot Варшава</code>).\n\n<b>Команды:</b>\n${formatBotCommandLines("ru")}`,
  },
  en: {
    welcome:
      `Hi! I am the <b>wh-radar</b> bot.\nSend a city name or share your location to get the forecast.\n\nCommands:\n${formatBotCommandLines("en")}`,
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
    helpText:
      `Send a city name or location 📍, or use inline mode in any chat (<code>@wh_radar_bot Warsaw</code>).\n\n<b>Commands:</b>\n${formatBotCommandLines("en")}`,
  },
  uk: {
    welcome:
      `Привіт! Я бот <b>wh-radar</b>.\nНадішліть назву міста або геолокацію, щоб дізнатися погоду.\n\nКоманди:\n${formatBotCommandLines("uk")}`,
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
      `Надішліть назву міста або геолокацію 📍, або використовуйте inline-режим у будь-якому чаті (<code>@wh_radar_bot Київ</code>).\n\n<b>Команди:</b>\n${formatBotCommandLines("uk")}`,
  },
  pl: {
    welcome:
      `Cześć! Jestem botem <b>wh-radar</b>.\nWyślij nazwę miasta lub lokalizację, aby sprawdzić pogodę.\n\nKomendy:\n${formatBotCommandLines("pl")}`,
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
      `Wyślij nazwę miasta lub lokalizację 📍, albo użyj trybu inline w dowolnym czacie (<code>@wh_radar_bot Warszawa</code>).\n\n<b>Komendy:</b>\n${formatBotCommandLines("pl")}`,
  },
};

const INDOOR_TITLE: Record<Lang, (room: string) => string> = {
  ru: (room) => `🏠 <b>Дома (${escapeHtml(room)}):</b>`,
  en: (room) => `🏠 <b>Indoor (${escapeHtml(room)}):</b>`,
  uk: (room) => `🏠 <b>Вдома (${escapeHtml(room)}):</b>`,
  pl: (room) => `🏠 <b>W domu (${escapeHtml(room)}):</b>`,
};

export function formatBotIndoorLine(
  indoor: IndoorDeviceDTO,
  lang: Lang,
  units: Units,
): string {
  const parts: string[] = [];
  if (indoor.temperature !== null) parts.push(formatTemp(indoor.temperature, units));
  if (indoor.humidity !== null) parts.push(`${Math.round(indoor.humidity)}%`);
  if (indoor.pm25 !== null) parts.push(`PM2.5 ${indoor.pm25} µg/m³`);
  if (indoor.allergenIndex !== null) parts.push(`IAI ${indoor.allergenIndex}`);
  return `${INDOOR_TITLE[lang](indoor.roomName)} ${parts.join(" · ")}`;
}

const ENERGY_LABELS: Record<
  Lang,
  { unit: string; yesterday: (d: string) => string; month: (ym: string) => string }
> = {
  ru: { unit: "кВт·ч", yesterday: (d) => `вчера (${d})`, month: (ym) => `месяц (${ym})` },
  en: { unit: "kWh", yesterday: (d) => `yesterday (${d})`, month: (ym) => `month (${ym})` },
  uk: { unit: "кВт·год", yesterday: (d) => `вчора (${d})`, month: (ym) => `місяць (${ym})` },
  pl: { unit: "kWh", yesterday: (d) => `wczoraj (${d})`, month: (ym) => `miesiąc (${ym})` },
};

export function formatBotTauronLine(report: TauronMorningReport, lang: Lang): string {
  const lbl = ENERGY_LABELS[lang];
  const parts: string[] = [];

  if (report.yesterday) {
    const [, m, d] = report.yesterday.date.split("-");
    const shortDate = d && m ? `${d}.${m}` : report.yesterday.date;
    const cost = estimateTauronCostPln(
      report.yesterday.consumed,
      1,
      daysInYearMonth(report.yesterday.date.slice(0, 7)),
    );
    const prod = report.yesterday.produced > 0 ? ` (+${report.yesterday.produced.toFixed(1)})` : "";
    parts.push(
      `${lbl.yesterday(shortDate)} — ${report.yesterday.consumed.toFixed(1)} ${lbl.unit} (~${cost.toFixed(1)} zł)${prod}`,
    );
  }
  if (report.month) {
    const [y, m] = report.month.ym.split("-");
    const shortYm = y && m ? `${m}.${y}` : report.month.ym;
    const prod = report.month.produced > 0 ? ` (+${report.month.produced.toFixed(1)})` : "";
    parts.push(`${lbl.month(shortYm)} — ${report.month.consumed.toFixed(1)} ${lbl.unit}${prod}`);
  }

  return `⚡ <b>Tauron:</b> ${parts.join(" · ")}`;
}

const HOME_REPORT_LABELS: Record<
  Lang,
  {
    empty: string;
    on: string;
    off: string;
    temp: string;
    hum: string;
    filters: string;
    stale: string;
    mode: string;
    queued: (action: string) => string;
    noDevice: string;
    btnOff: string;
    btnOn: string;
    btnAuto: string;
    btnSleep: string;
    btnTurbo: string;
    btnFan: string;
    btnCirc: string;
    btnHeat: string;
  }
> = {
  ru: {
    empty: "🏠 Данных с домашнего датчика пока нет.",
    on: "вкл",
    off: "выкл",
    temp: "Температура",
    hum: "Влажность",
    filters: "Фильтры",
    stale: "устарело",
    mode: "Режим",
    queued: (a) => `⏳ Команда (${a}) поставлена в очередь`,
    noDevice: "❌ Устройство не найдено",
    btnOff: "⏻ Выкл",
    btnOn: "⏻ Вкл",
    btnAuto: "🌿 Auto",
    btnSleep: "🌙 Sleep",
    btnTurbo: "⚡ Turbo",
    btnFan: "💨 Вент",
    btnCirc: "🌀 Цирк",
    btnHeat: "🔥 22°C",
  },
  en: {
    empty: "🏠 No indoor sensor readings yet.",
    on: "on",
    off: "off",
    temp: "Temperature",
    hum: "Humidity",
    filters: "Filters",
    stale: "stale",
    mode: "Mode",
    queued: (a) => `⏳ Command (${a}) queued`,
    noDevice: "❌ Device not found",
    btnOff: "⏻ Off",
    btnOn: "⏻ On",
    btnAuto: "🌿 Auto",
    btnSleep: "🌙 Sleep",
    btnTurbo: "⚡ Turbo",
    btnFan: "💨 Fan",
    btnCirc: "🌀 Circ",
    btnHeat: "🔥 22°C",
  },
  uk: {
    empty: "🏠 Даних із домашнього датчика поки немає.",
    on: "увімк",
    off: "вимк",
    temp: "Температура",
    hum: "Вологість",
    filters: "Фільтри",
    stale: "застаріло",
    mode: "Режим",
    queued: (a) => `⏳ Команду (${a}) поставлено в чергу`,
    noDevice: "❌ Пристрій не знайдено",
    btnOff: "⏻ Вимк",
    btnOn: "⏻ Увімк",
    btnAuto: "🌿 Auto",
    btnSleep: "🌙 Sleep",
    btnTurbo: "⚡ Turbo",
    btnFan: "💨 Вент",
    btnCirc: "🌀 Цирк",
    btnHeat: "🔥 22°C",
  },
  pl: {
    empty: "🏠 Brak jeszcze odczytów z czujnika w domu.",
    on: "wł.",
    off: "wył.",
    temp: "Temperatura",
    hum: "Wilgotność",
    filters: "Filtry",
    stale: "nieaktualne",
    mode: "Tryb",
    queued: (a) => `⏳ Polecenie (${a}) w kolejce`,
    noDevice: "❌ Nie znaleziono urządzenia",
    btnOff: "⏻ Wył.",
    btnOn: "⏻ Wł.",
    btnAuto: "🌿 Auto",
    btnSleep: "🌙 Sleep",
    btnTurbo: "⚡ Turbo",
    btnFan: "💨 Went",
    btnCirc: "🌀 Cyrk",
    btnHeat: "🔥 22°C",
  },
};

export function getHomeControlToast(lang: Lang, action: string | null): string {
  const lbl = HOME_REPORT_LABELS[lang];
  return action ? lbl.queued(action) : lbl.noDevice;
}

export function buildHomeControlKeyboard(
  device: IndoorDeviceDTO | null,
  lang: Lang,
): { text: string; callback_data: string }[][] | undefined {
  if (!device) return undefined;
  const lbl = HOME_REPORT_LABELS[lang];
  return [
    [
      {
        text: device.powerOn ? lbl.btnOff : lbl.btnOn,
        callback_data: device.powerOn ? "hc:pwr:0" : "hc:pwr:1",
      },
      { text: lbl.btnAuto, callback_data: "hc:mode:auto" },
      { text: lbl.btnSleep, callback_data: "hc:mode:sleep" },
      { text: lbl.btnTurbo, callback_data: "hc:mode:turbo" },
    ],
    [
      { text: lbl.btnFan, callback_data: "hc:fn:fan" },
      { text: lbl.btnCirc, callback_data: "hc:fn:circulation" },
      { text: lbl.btnHeat, callback_data: "hc:heat:22" },
    ],
  ];
}

export function formatBotHomeReport(
  device: IndoorDeviceDTO | null,
  lang: Lang,
  units: Units,
): string {
  const lbl = HOME_REPORT_LABELS[lang];
  if (!device) return lbl.empty;

  const lines = [
    `🏠 <b>${escapeHtml(device.roomName)}</b> (${escapeHtml(device.model)} · ${
      device.powerOn ? lbl.on : lbl.off
    }${device.stale ? ` · ${lbl.stale}` : ""})`,
  ];
  const modeParts: string[] = [];
  if (device.functionMode) modeParts.push(device.functionMode);
  if (device.fanMode) modeParts.push(device.fanMode);
  if (device.functionMode === "heating" && device.targetTemp !== null) {
    modeParts.push(`→ ${device.targetTemp}°C`);
  }
  if (modeParts.length > 0) {
    lines.push(`🎛 ${lbl.mode}: <b>${escapeHtml(modeParts.join(" · "))}</b>`);
  }
  if (device.temperature !== null) {
    lines.push(`🌡 ${lbl.temp}: <b>${formatTemp(device.temperature, units)}</b>`);
  }
  if (device.humidity !== null) {
    lines.push(`💧 ${lbl.hum}: <b>${Math.round(device.humidity)}%</b>`);
  }
  const aqParts: string[] = [];
  if (device.pm25 !== null) aqParts.push(`PM2.5: <b>${device.pm25} µg/m³</b>`);
  if (device.allergenIndex !== null) aqParts.push(`IAI: <b>${device.allergenIndex}</b>`);
  if (device.gasLevel !== null) aqParts.push(`VOC: <b>${device.gasLevel}</b>`);
  if (aqParts.length > 0) lines.push(`🌿 ${aqParts.join(" · ")}`);

  const filterParts: string[] = [];
  if (device.hepaFilterPct !== null) filterParts.push(`HEPA ${device.hepaFilterPct}%`);
  if (device.preFilterPct !== null) filterParts.push(`Pre ${device.preFilterPct}%`);
  if (filterParts.length > 0) lines.push(`🛡 ${lbl.filters}: ${filterParts.join(" · ")}`);

  return lines.join("\n");
}

const ENERGY_REPORT_LABELS: Record<
  Lang,
  {
    empty: string;
    title: string;
    unit: string;
    day: (d: string) => string;
    week: string;
    month: (ym: string) => string;
    prev: string;
    tariffSwitch: (rec: string, saveMo: number, pct: number, thr: number) => string;
    tariffStay: (pct: number, thr: number) => string;
  }
> = {
  ru: {
    empty: "⚡ Данных Tauron eLicznik пока нет.",
    title: "⚡ <b>Электроэнергия (Tauron · G11)</b>",
    unit: "кВт·ч",
    day: (d) => `День (${d})`,
    week: "За 7 дней",
    month: (ym) => `Месяц (${ym})`,
    prev: "прошлый",
    tariffSwitch: (rec, saveMo, pct, thr) =>
      `Тариф: возможна смена на <b>${rec}</b> (−~${saveMo} zł/мес, вне пика ${pct}% при пороге ${thr}%)`,
    tariffStay: (pct, thr) => `Тариф: G11 оптимален (вне пика ${pct}% < порога ${thr}%)`,
  },
  en: {
    empty: "⚡ No Tauron eLicznik data yet.",
    title: "⚡ <b>Electricity (Tauron · G11)</b>",
    unit: "kWh",
    day: (d) => `Day (${d})`,
    week: "Last 7 days",
    month: (ym) => `Month (${ym})`,
    prev: "prev",
    tariffSwitch: (rec, saveMo, pct, thr) =>
      `Tariff: switching to <b>${rec}</b> viable (−~${saveMo} zł/mo, off-peak ${pct}% > ${thr}%)`,
    tariffStay: (pct, thr) => `Tariff: G11 remains optimal (off-peak ${pct}% < ${thr}%)`,
  },
  uk: {
    empty: "⚡ Даних Tauron eLicznik поки немає.",
    title: "⚡ <b>Електроенергія (Tauron · G11)</b>",
    unit: "кВт·год",
    day: (d) => `День (${d})`,
    week: "За 7 днів",
    month: (ym) => `Місяць (${ym})`,
    prev: "минулий",
    tariffSwitch: (rec, saveMo, pct, thr) =>
      `Тариф: можлива зміна на <b>${rec}</b> (−~${saveMo} zł/міс, поза піком ${pct}% > порогу ${thr}%)`,
    tariffStay: (pct, thr) => `Тариф: G11 оптимальний (поза піком ${pct}% < ${thr}%)`,
  },
  pl: {
    empty: "⚡ Brak jeszcze danych Tauron eLicznik.",
    title: "⚡ <b>Energia (Tauron · G11)</b>",
    unit: "kWh",
    day: (d) => `Dzień (${d})`,
    week: "Ostatnie 7 dni",
    month: (ym) => `Miesiąc (${ym})`,
    prev: "poprz.",
    tariffSwitch: (rec, saveMo, pct, thr) =>
      `Taryfa: możliwa zmiana na <b>${rec}</b> (−~${saveMo} zł/mies., poza szczytem ${pct}% > ${thr}%)`,
    tariffStay: (pct, thr) => `Taryfa: G11 optymalna (poza szczytem ${pct}% < ${thr}%)`,
  },
};

export function formatBotEnergyReport(summary: TauronSummaryDTO, lang: Lang): string {
  const lbl = ENERGY_REPORT_LABELS[lang];
  if (!summary.latestDate || summary.totalRows === 0) return lbl.empty;

  const latestYm = summary.latestDate.slice(0, 7);
  const daysTotal = daysInYearMonth(latestYm);
  const daysElapsed = Math.max(1, Number(summary.latestDate.slice(8, 10)) || daysTotal);

  const dayCost = estimateTauronCostPln(summary.latestDayConsumed, 1, daysTotal);
  const weekCost = estimateTauronCostPln(summary.last7DaysConsumed, 7, daysTotal);
  const curMonthCost = estimateTauronCostPln(summary.currentMonthConsumed, daysElapsed, daysTotal);
  const prevMonthCost =
    summary.prevMonthConsumed > 0 ? estimateTauronCostPln(summary.prevMonthConsumed, 1, 1) : null;

  const [, m, d] = summary.latestDate.split("-");
  const shortDay = d && m ? `${d}.${m}` : summary.latestDate;
  const [y, ymMonth] = summary.latestDate.split("-");
  const shortYm = y && ymMonth ? `${ymMonth}.${y}` : summary.latestDate;

  const lines = [
    lbl.title,
    `• ${lbl.day(shortDay)}: <b>${summary.latestDayConsumed.toFixed(1)} ${lbl.unit}</b> (~${dayCost.toFixed(1)} zł)`,
    `• ${lbl.week}: <b>${summary.last7DaysConsumed.toFixed(1)} ${lbl.unit}</b> (~${Math.round(weekCost)} zł)`,
    `• ${lbl.month(shortYm)}: <b>${summary.currentMonthConsumed.toFixed(1)} ${lbl.unit}</b> (~${Math.round(curMonthCost)} zł)${
      summary.prevMonthConsumed > 0 && prevMonthCost !== null
        ? ` (${lbl.prev}: ${summary.prevMonthConsumed.toFixed(0)} ${lbl.unit} · ~${Math.round(prevMonthCost)} zł)`
        : ""
    }`,
  ];
  const ta = summary.tariffAnalysis;
  if (ta) {
    if (ta.switchSuggested) {
      const share =
        ta.recommendedTariff === "G12"
          ? ta.recentSummary.g12OffPeakPct
          : ta.recentSummary.g12wOffPeakPct;
      const thr =
        ta.recommendedTariff === "G12"
          ? ta.thresholds.g12BreakevenPct
          : ta.thresholds.g12wBreakevenPct;
      lines.push(
        `• ${lbl.tariffSwitch(
          ta.recommendedTariff,
          Math.round(ta.recentSummary.monthlyAvgSavingsPln),
          Math.round(share),
          Math.round(thr),
        )}`,
      );
    } else {
      lines.push(
        `• ${lbl.tariffStay(
          Math.round(ta.recentSummary.g12wOffPeakPct),
          Math.round(ta.thresholds.g12wBreakevenPct),
        )}`,
      );
    }
  }
  return lines.join("\n");
}

export function formatBotNow(
  city: string,
  forecast: ForecastData,
  lang: Lang,
  units: Units,
  indoor?: IndoorDeviceDTO | null,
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
  if (indoor) {
    lines.push(formatBotIndoorLine(indoor, lang, units));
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
