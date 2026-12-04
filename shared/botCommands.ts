import type { Lang } from "./i18n";

export interface BotCommandDef {
  command: string;
  usage?: string;
  descriptions: Record<Lang, string>;
}

export const BOT_COMMANDS: readonly BotCommandDef[] = [
  {
    command: "now",
    usage: "/now [город]",
    descriptions: {
      ru: "погода сейчас (для сохранённого места или указанного города)",
      en: "current weather (saved place or specified city)",
      uk: "погода зараз (для збереженого місця або вказаного міста)",
      pl: "pogoda teraz (zapisane miejsce lub podane miasto)",
    },
  },
  {
    command: "today",
    usage: "/today [город]",
    descriptions: {
      ru: "почасовой прогноз на ближайшие 24 часа",
      en: "hourly forecast for the next 24 hours",
      uk: "погодинний прогноз на найближчі 24 години",
      pl: "prognoza godzinowa na najbliższe 24 godziny",
    },
  },
  {
    command: "week",
    usage: "/week [город]",
    descriptions: {
      ru: "прогноз на 7 дней",
      en: "7-day forecast",
      uk: "прогноз на 7 днів",
      pl: "prognoza na 7 dni",
    },
  },
  {
    command: "home",
    descriptions: {
      ru: "воздух и температура дома (Philips Air Performer)",
      en: "indoor air quality and temperature (Philips Air Performer)",
      uk: "повітря і температура вдома (Philips Air Performer)",
      pl: "powietrze i temperatura w domu (Philips Air Performer)",
    },
  },
  {
    command: "energy",
    descriptions: {
      ru: "расход электроэнергии Tauron (день, 7 дней, месяц)",
      en: "Tauron electricity usage (day, 7 days, month)",
      uk: "споживання електроенергії Tauron (день, 7 днів, місяць)",
      pl: "zużycie energii Tauron (dzień, 7 dni, miesiąc)",
    },
  },
  {
    command: "alerts",
    descriptions: {
      ru: "список правил оповещений с кнопками вкл/выкл",
      en: "list alert rules with toggle buttons",
      uk: "список правил сповіщень із кнопками увімк/вимк",
      pl: "lista reguł alertów z przyciskami włącz/wyłącz",
    },
  },
  {
    command: "settings",
    descriptions: {
      ru: "выбор языка и единиц измерения (°C/°F, м/с/mph)",
      en: "choose language and units (°C/°F, m/s/mph)",
      uk: "вибір мови та одиниць вимірювання (°C/°F, м/с/mph)",
      pl: "wybór języka i jednostek (°C/°F, m/s/mph)",
    },
  },
  {
    command: "site",
    descriptions: {
      ru: "одноразовая ссылка для входа в ваш профиль на сайте",
      en: "one-time link to restore your profile on the website",
      uk: "одноразове посилання для входу у ваш профіль на сайті",
      pl: "jednorazowy link do przywrócenia profilu na stronie",
    },
  },
  {
    command: "stop",
    descriptions: {
      ru: "отключить все оповещения",
      en: "pause all alerts",
      uk: "вимкнути всі сповіщення",
      pl: "wyłączyć wszystkie alerty",
    },
  },
  {
    command: "help",
    descriptions: {
      ru: "показать список команд и подсказки",
      en: "show commands and usage tips",
      uk: "показати список команд і підказки",
      pl: "pokazać listę komend i wskazówki",
    },
  },
];

export function formatBotCommandLines(lang: Lang): string {
  return BOT_COMMANDS.map((c) => `/${c.command} — ${c.descriptions[lang]}`).join("\n");
}
