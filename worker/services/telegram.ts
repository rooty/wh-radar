import { BOT_COMMANDS } from "../../shared/botCommands";
import {
  BOT_COPY,
  buildHomeControlKeyboard,
  formatBotEnergyReport,
  formatBotHomeReport,
  formatBotNow,
  formatBotToday,
  formatBotWeek,
  getHomeControlToast,
} from "../../shared/botI18n";
import { SUPPORTED_LANGS, normalizeLang, type Lang } from "../../shared/i18n";
import { buildPhilipsCommandPayload, type IndoorControlInput } from "../../shared/indoor";
import { formatTemp, formatWind } from "../../shared/units";
import type { Units } from "../../shared/weather";
import { describeWmoCode } from "../../shared/wmo";
import type { Env } from "../env";
import {
  consumeLinkToken,
  createLinkToken,
  ensureTelegramUser,
  listLocations,
  markTelegramBlocked,
  updateUserSettings,
  upsertLocation,
  type UserRow,
} from "./db";
import { reverseGeocode, searchCities } from "./geocode";
import { enqueueDeviceCommand, getFreshIndoorForBot, getLatestIndoorAnyAge } from "./indoor";
import { getTauronSummary } from "./tauron";
import { fetchForecast } from "./weather";

export interface TelegramInlineButton {
  text: string;
  callback_data?: string;
  web_app?: { url: string };
}

export interface TelegramSendResult {
  ok: boolean;
  blocked?: boolean;
  retryAfter?: number;
  status: number;
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; username?: string; language_code?: string };
    chat: { id: number; type: string };
    text?: string;
    location?: { latitude: number; longitude: number };
  };
  callback_query?: {
    id: string;
    from: { id: number; username?: string; language_code?: string };
    message?: { message_id: number; chat: { id: number } };
    data?: string;
  };
  inline_query?: {
    id: string;
    from: { id: number; username?: string; language_code?: string };
    query: string;
  };
}

export interface TelegramDeps {
  fetchImpl?: typeof fetch;
}

async function callTelegramApi(
  token: string,
  method: string,
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<TelegramSendResult> {
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (res.ok) {
    return { ok: true, status: res.status };
  }

  let retryAfter: number | undefined;
  try {
    const body = (await res.json()) as { parameters?: { retry_after?: number } };
    retryAfter = body?.parameters?.retry_after;
  } catch {
    // ignore parse failure
  }

  return {
    ok: false,
    blocked: res.status === 403,
    retryAfter,
    status: res.status,
  };
}

export async function sendTelegramMessage(
  token: string,
  chatId: number,
  text: string,
  opts?: {
    inlineKeyboard?: TelegramInlineButton[][];
    fetchImpl?: typeof fetch;
  },
): Promise<TelegramSendResult> {
  return callTelegramApi(
    token,
    "sendMessage",
    {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(opts?.inlineKeyboard
        ? { reply_markup: { inline_keyboard: opts.inlineKeyboard } }
        : {}),
    },
    opts?.fetchImpl,
  );
}

function encodeSaveLocCallback(lat: number, lon: number, name: string): string {
  const prefix = `save_loc:${lat.toFixed(3)}:${lon.toFixed(3)}:`;
  const encoder = new TextEncoder();
  const maxNameBytes = 64 - encoder.encode(prefix).length;
  let result = "";
  let used = 0;
  for (const ch of name) {
    const chBytes = encoder.encode(ch).length;
    if (used + chBytes > maxNameBytes) break;
    result += ch;
    used += chBytes;
  }
  return prefix + result;
}

export async function syncBotCommandsToTelegram(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  for (const lang of SUPPORTED_LANGS) {
    const commands = BOT_COMMANDS.map((c) => ({
      command: c.command,
      description: c.descriptions[lang].slice(0, 256),
    }));
    const res = await callTelegramApi(
      token,
      "setMyCommands",
      { commands, language_code: lang },
      fetchImpl,
    );
    if (!res.ok) return false;
  }
  const defaultCommands = BOT_COMMANDS.map((c) => ({
    command: c.command,
    description: c.descriptions.en.slice(0, 256),
  }));
  const defaultRes = await callTelegramApi(
    token,
    "setMyCommands",
    { commands: defaultCommands },
    fetchImpl,
  );
  return defaultRes.ok;
}

function buildSettingsKeyboard(lang: Lang, units: Units): TelegramInlineButton[][] {
  return [
    [
      { text: `${units === "metric" ? "✓ " : ""}°C, m/s`, callback_data: "set_units:metric" },
      { text: `${units === "imperial" ? "✓ " : ""}°F, mph`, callback_data: "set_units:imperial" },
    ],
    [
      { text: `${lang === "ru" ? "✓ " : ""}RU`, callback_data: "set_lang:ru" },
      { text: `${lang === "en" ? "✓ " : ""}EN`, callback_data: "set_lang:en" },
      { text: `${lang === "uk" ? "✓ " : ""}UK`, callback_data: "set_lang:uk" },
      { text: `${lang === "pl" ? "✓ " : ""}PL`, callback_data: "set_lang:pl" },
    ],
  ];
}

async function listUserAlertButtons(db: D1Database, userId: string): Promise<{
  textKey: "empty" | "list";
  buttons: TelegramInlineButton[][];
}> {
  const rows = await db
    .prepare(
      `SELECT a.id, a.user_id, a.type, a.threshold, a.enabled, a.is_shared, l.name as loc_name,
              CASE WHEN m.rule_id IS NOT NULL THEN 1 ELSE 0 END as muted
       FROM alert_rules a
       JOIN locations l ON l.id = a.location_id
       LEFT JOIN shared_alert_mutes m ON m.rule_id = a.id AND m.user_id = ?
       WHERE a.user_id = ? OR a.is_shared = 1
       ORDER BY a.is_shared DESC, a.id ASC`,
    )
    .bind(userId, userId)
    .all<{
      id: number;
      user_id: string;
      type: string;
      threshold: number | null;
      enabled: number;
      is_shared: number;
      loc_name: string;
      muted: number;
    }>();

  if (rows.results.length === 0) {
    return { textKey: "empty", buttons: [] };
  }

  const buttons = rows.results.map((r) => {
    const active = r.enabled === 1 && r.muted === 0;
    const scope = r.is_shared === 1 ? "🌐 " : "";
    return [
      {
        text: `${active ? "🟢" : "⚪️"} ${scope}${r.loc_name} · ${r.type}${r.threshold !== null ? ` (${r.threshold})` : ""}`,
        callback_data: `toggle_alert:${r.id}`,
      },
    ];
  });
  return { textKey: "list", buttons };
}

async function resolveDefaultLocation(db: D1Database, userId: string) {
  const locations = await listLocations(db, userId);
  return locations[0] ?? null;
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  env: Env,
  deps: TelegramDeps = {},
): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  const fetchImpl = deps.fetchImpl ?? fetch;

  if (update.inline_query) {
    const iq = update.inline_query;
    const fallbackLang = normalizeLang(iq.from.language_code);
    const user = await ensureTelegramUser(env.DB, iq.from.id, iq.from.username ?? null, fallbackLang);
    const query = iq.query.trim();

    let targets: Array<{ id: string; name: string; subtitle?: string; lat: number; lon: number }> = [];
    if (query.length >= 2) {
      const cities = await searchCities(query, user.lang, { count: 3, fetchImpl });
      targets = cities.map((c) => ({
        id: c.id,
        name: c.name,
        subtitle: [c.admin1, c.country].filter(Boolean).join(", "),
        lat: c.lat,
        lon: c.lon,
      }));
    } else {
      const saved = await resolveDefaultLocation(env.DB, user.id);
      if (saved) {
        targets = [{ id: `loc:${saved.id}`, name: saved.name, lat: saved.lat, lon: saved.lon }];
      }
    }

    const results = await Promise.all(
      targets.map(async (t) => {
        const { data: forecast } = await fetchForecast(t.lat, t.lon, {
          includeAirQuality: false,
          fetchImpl,
        });
        const wmo = describeWmoCode(forecast.current.weatherCode, user.lang, forecast.current.isDay);
        const tempStr = formatTemp(forecast.current.temperature, user.units);
        const title = `${wmo.emoji} ${t.name} · ${tempStr}`;
        const descParts = [
          wmo.label,
          formatWind(forecast.current.windSpeed, user.units, user.lang),
          t.subtitle,
        ].filter(Boolean);
        return {
          type: "article",
          id: t.id,
          title,
          description: descParts.join(" · "),
          input_message_content: {
            message_text: formatBotNow(t.name, forecast, user.lang, user.units),
            parse_mode: "HTML",
            disable_web_page_preview: true,
          },
        };
      }),
    );

    await callTelegramApi(
      token,
      "answerInlineQuery",
      {
        inline_query_id: iq.id,
        results,
        cache_time: 120,
        is_personal: true,
      },
      fetchImpl,
    );
    return;
  }

  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat.id ?? cq.from.id;
    const fallbackLang = normalizeLang(cq.from.language_code);
    let user = await ensureTelegramUser(env.DB, chatId, cq.from.username ?? null, fallbackLang);
    const data = cq.data ?? "";

    if (data.startsWith("set_units:")) {
      const nextUnits = data.split(":")[1] === "imperial" ? "imperial" : "metric";
      user = await updateUserSettings(env.DB, user.id, { units: nextUnits });
      const copy = BOT_COPY[user.lang];
      if (cq.message) {
        await callTelegramApi(
          token,
          "editMessageText",
          {
            chat_id: chatId,
            message_id: cq.message.message_id,
            text: copy.settingsTitle,
            parse_mode: "HTML",
            reply_markup: { inline_keyboard: buildSettingsKeyboard(user.lang, user.units) },
          },
          fetchImpl,
        );
      }
      await callTelegramApi(token, "answerCallbackQuery", { callback_query_id: cq.id }, fetchImpl);
      return;
    }

    if (data.startsWith("set_lang:")) {
      const nextLang = normalizeLang(data.split(":")[1]);
      user = await updateUserSettings(env.DB, user.id, { lang: nextLang });
      const copy = BOT_COPY[user.lang];
      if (cq.message) {
        await callTelegramApi(
          token,
          "editMessageText",
          {
            chat_id: chatId,
            message_id: cq.message.message_id,
            text: copy.settingsTitle,
            parse_mode: "HTML",
            reply_markup: { inline_keyboard: buildSettingsKeyboard(user.lang, user.units) },
          },
          fetchImpl,
        );
      }
      await callTelegramApi(token, "answerCallbackQuery", { callback_query_id: cq.id }, fetchImpl);
      return;
    }

    if (data.startsWith("save_loc:")) {
      const parts = data.split(":");
      const lat = Number(parts[1]);
      const lon = Number(parts[2]);
      const name = parts.slice(3).join(":") || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        await upsertLocation(env.DB, user.id, { name, lat, lon, isDefault: true });
        await callTelegramApi(
          token,
          "answerCallbackQuery",
          { callback_query_id: cq.id, text: BOT_COPY[user.lang].locationSaved(name) },
          fetchImpl,
        );
        return;
      }
    }

    if (data.startsWith("hc:")) {
      const [, kind, val] = data.split(":");
      let input: IndoorControlInput | null = null;
      if (kind === "pwr") {
        input = { kind: "power", power: val === "1" };
      } else if (kind === "mode" && (val === "auto" || val === "sleep" || val === "turbo")) {
        input = { kind: "mode", mode: val };
      } else if (kind === "fn" && (val === "fan" || val === "circulation" || val === "heating")) {
        input = { kind: "function", fn: val };
      } else if (kind === "heat") {
        const temp = Number(val);
        if (Number.isFinite(temp)) {
          input = { kind: "targetTemp", temp };
        }
      }
      const payload = input ? buildPhilipsCommandPayload(input) : null;
      const device = payload ? await getLatestIndoorAnyAge(env.DB) : null;
      if (payload && device) {
        await enqueueDeviceCommand(env.DB, device.deviceId, payload.action, payload.coap);
        await callTelegramApi(
          token,
          "answerCallbackQuery",
          {
            callback_query_id: cq.id,
            text: getHomeControlToast(user.lang, payload.action),
          },
          fetchImpl,
        );
      } else {
        await callTelegramApi(
          token,
          "answerCallbackQuery",
          {
            callback_query_id: cq.id,
            text: getHomeControlToast(user.lang, null),
          },
          fetchImpl,
        );
      }
      return;
    }

    if (data.startsWith("toggle_alert:")) {
      const ruleId = Number(data.split(":")[1]);
      if (Number.isInteger(ruleId)) {
        const rule = await env.DB
          .prepare("SELECT id, user_id, is_shared FROM alert_rules WHERE id = ? AND (user_id = ? OR is_shared = 1)")
          .bind(ruleId, user.id)
          .first<{ id: number; user_id: string; is_shared: number }>();

        if (rule) {
          if (rule.user_id === user.id) {
            await env.DB
              .prepare("UPDATE alert_rules SET enabled = CASE WHEN enabled = 1 THEN 0 ELSE 1 END WHERE id = ? AND user_id = ?")
              .bind(ruleId, user.id)
              .run();
          } else {
            const muted = await env.DB
              .prepare("SELECT 1 FROM shared_alert_mutes WHERE user_id = ? AND rule_id = ?")
              .bind(user.id, ruleId)
              .first();
            if (muted) {
              await env.DB
                .prepare("DELETE FROM shared_alert_mutes WHERE user_id = ? AND rule_id = ?")
                .bind(user.id, ruleId)
                .run();
            } else {
              await env.DB
                .prepare("INSERT OR IGNORE INTO shared_alert_mutes (user_id, rule_id) VALUES (?, ?)")
                .bind(user.id, ruleId)
                .run();
            }
          }
        }
        const alerts = await listUserAlertButtons(env.DB, user.id);
        const copy = BOT_COPY[user.lang];
        if (cq.message) {
          await callTelegramApi(
            token,
            "editMessageText",
            {
              chat_id: chatId,
              message_id: cq.message.message_id,
              text: alerts.textKey === "empty" ? copy.alertsEmpty : copy.alertsTitle,
              parse_mode: "HTML",
              ...(alerts.buttons.length > 0
                ? { reply_markup: { inline_keyboard: alerts.buttons } }
                : {}),
            },
            fetchImpl,
          );
        }
      }
    }

    await callTelegramApi(token, "answerCallbackQuery", { callback_query_id: cq.id }, fetchImpl);
    return;
  }

  const msg = update.message;
  if (!msg) return;

  const chatId = msg.chat.id;
  const username = msg.from?.username ?? null;
  const fallbackLang = normalizeLang(msg.from?.language_code);

  const sendReply = async (text: string, inlineKeyboard?: TelegramInlineButton[][]) => {
    const res = await sendTelegramMessage(token, chatId, text, { inlineKeyboard, fetchImpl });
    if (res.blocked) {
      await markTelegramBlocked(env.DB, chatId);
    }
  };

  const appOrigin = (env.APP_ORIGIN || "").replace(/\/$/, "");
  const miniAppButton = (lang: Lang): TelegramInlineButton[][] | undefined => {
    if (!appOrigin.startsWith("https://")) return undefined;
    const labels: Record<Lang, string> = {
      ru: "📱 Открыть радар и прогноз",
      en: "📱 Open radar & forecast",
      uk: "📱 Відкрити радар і прогноз",
      pl: "📱 Otwórz radar i prognozę",
    };
    return [[{ text: labels[lang], web_app: { url: appOrigin } }]];
  };

  // Привязка аккаунта по /start <token>
  const text = (msg.text ?? "").trim();
  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const linkToken = parts[1];
    if (linkToken) {
      const linked = await consumeLinkToken(env.DB, linkToken, chatId, username);
      if (linked) {
        const user = await env.DB
          .prepare("SELECT * FROM users WHERE id = ?")
          .bind(linked.userId)
          .first<UserRow>();
        const lang = user?.lang ?? fallbackLang;
        await sendReply(`${BOT_COPY[lang].linkedOk}\n\n${BOT_COPY[lang].welcome}`, miniAppButton(lang));
        return;
      }
      await sendReply(BOT_COPY[fallbackLang].linkExpired);
      return;
    }

    const user = await ensureTelegramUser(env.DB, chatId, username, fallbackLang);
    await sendReply(BOT_COPY[user.lang].welcome, miniAppButton(user.lang));
    return;
  }

  const user = await ensureTelegramUser(env.DB, chatId, username, fallbackLang);
  const copy = BOT_COPY[user.lang];

  // Получена геолокация
  if (msg.location) {
    const { latitude: lat, longitude: lon } = msg.location;
    const [{ data: forecast }, place] = await Promise.all([
      fetchForecast(lat, lon, { includeAirQuality: false, fetchImpl }),
      reverseGeocode(lat, lon, user.lang, { fetchImpl }),
    ]);
    const name = place?.name ?? `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    await sendReply(formatBotNow(name, forecast, user.lang, user.units), [
      [{ text: copy.savePlaceBtn, callback_data: encodeSaveLocCallback(lat, lon, name) }],
    ]);
    return;
  }

  if (!text) return;

  const cmd = text.split(/\s+/)[0]?.split("@")[0]?.toLowerCase() ?? "";

  if (cmd === "/help") {
    await sendReply(copy.helpText);
    return;
  }

  if (cmd === "/home") {
    const device = await getLatestIndoorAnyAge(env.DB);
    await sendReply(
      formatBotHomeReport(device, user.lang, user.units),
      buildHomeControlKeyboard(device, user.lang),
    );
    return;
  }

  if (cmd === "/energy") {
    const summary = await getTauronSummary(env.DB);
    await sendReply(formatBotEnergyReport(summary, user.lang));
    return;
  }

  if (cmd === "/settings") {
    await sendReply(copy.settingsTitle, buildSettingsKeyboard(user.lang, user.units));
    return;
  }

  if (cmd === "/alerts") {
    const alerts = await listUserAlertButtons(env.DB, user.id);
    await sendReply(
      alerts.textKey === "empty" ? copy.alertsEmpty : copy.alertsTitle,
      alerts.buttons.length > 0 ? alerts.buttons : undefined,
    );
    return;
  }

  if (cmd === "/stop") {
    await env.DB.batch([
      env.DB.prepare("UPDATE alert_rules SET enabled = 0 WHERE user_id = ?").bind(user.id),
      env.DB
        .prepare(
          "INSERT OR IGNORE INTO shared_alert_mutes (user_id, rule_id) SELECT ?, id FROM alert_rules WHERE is_shared = 1 AND user_id != ?",
        )
        .bind(user.id, user.id),
    ]);
    await sendReply(copy.stoppedAll);
    return;
  }

  if (cmd === "/site" || cmd === "/login") {
    const { token: restoreToken } = await createLinkToken(env.DB, user.id);
    const origin = (env.APP_ORIGIN || `https://${env.TELEGRAM_BOT_USERNAME || "wh-radar"}.workers.dev`).replace(
      /\/$/,
      "",
    );
    const restoreUrl = `${origin}/?restore=${restoreToken}`;
    const msgByLang: Record<Lang, string> = {
      ru: `🔗 Одноразовая ссылка для входа в ваш профиль на сайте (действует 10 мин):\n${restoreUrl}`,
      en: `🔗 One-time link to restore your profile on the website (valid 10 min):\n${restoreUrl}`,
      uk: `🔗 Одноразове посилання для входу у ваш профіль на сайті (діє 10 хв):\n${restoreUrl}`,
      pl: `🔗 Jednorazowy link do przywrócenia profilu na stronie (ważny 10 min):\n${restoreUrl}`,
    };
    await sendReply(msgByLang[user.lang]);
    return;
  }

  if (cmd === "/now" || cmd === "/today" || cmd === "/week") {
    const arg = text.slice(cmd.length).trim();
    let target: { name: string; lat: number; lon: number } | null = null;

    if (arg.length >= 2) {
      const found = await searchCities(arg, user.lang, { count: 1, fetchImpl });
      if (found[0]) {
        target = { name: found[0].name, lat: found[0].lat, lon: found[0].lon };
      } else {
        await sendReply(copy.cityNotFound(arg));
        return;
      }
    } else {
      target = await resolveDefaultLocation(env.DB, user.id);
    }

    if (!target) {
      await sendReply(copy.noLocation);
      return;
    }

    const [{ data: forecast }, indoor] = await Promise.all([
      fetchForecast(target.lat, target.lon, {
        includeAirQuality: false,
        fetchImpl,
      }),
      cmd === "/now" && arg.length < 2 ? getFreshIndoorForBot(env.DB) : Promise.resolve(null),
    ]);

    if (cmd === "/now") {
      await sendReply(formatBotNow(target.name, forecast, user.lang, user.units, indoor));
    } else if (cmd === "/today") {
      await sendReply(formatBotToday(target.name, forecast, user.lang, user.units));
    } else {
      await sendReply(formatBotWeek(target.name, forecast, user.lang, user.units));
    }
    return;
  }

  // Свободный текст — поиск города и текущая погода
  if (!text.startsWith("/")) {
    const found = await searchCities(text, user.lang, { count: 1, fetchImpl });
    const city = found[0];
    if (!city) {
      await sendReply(copy.cityNotFound(text));
      return;
    }
    const { data: forecast } = await fetchForecast(city.lat, city.lon, {
      includeAirQuality: false,
      fetchImpl,
    });
    await sendReply(formatBotNow(city.name, forecast, user.lang, user.units), [
      [
        {
          text: copy.savePlaceBtn,
          callback_data: encodeSaveLocCallback(city.lat, city.lon, city.name),
        },
      ],
    ]);
  }
}
