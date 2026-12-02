import type { Lang } from "../../shared/i18n";
import type { Units } from "../../shared/weather";

export interface UserRow {
  id: string;
  created_at: number;
  timezone: string;
  units: Units;
  lang: Lang;
}

export interface LocationRow {
  id: number;
  user_id: string;
  name: string;
  lat: number;
  lon: number;
  is_default: number;
  created_at: number;
}

export interface TelegramLinkRow {
  user_id: string;
  chat_id: number;
  username: string | null;
  linked_at: number;
  blocked: number;
}

export async function ensureUser(
  db: D1Database,
  userId: string,
  defaults?: { lang?: Lang; units?: Units; timezone?: string },
): Promise<UserRow> {
  await db
    .prepare("INSERT OR IGNORE INTO users (id, timezone, units, lang) VALUES (?, ?, ?, ?)")
    .bind(
      userId,
      defaults?.timezone ?? "Europe/Warsaw",
      defaults?.units ?? "metric",
      defaults?.lang ?? "ru",
    )
    .run();

  const row = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!row) {
    throw new Error("Failed to create or load user");
  }
  return row;
}

export async function updateUserSettings(
  db: D1Database,
  userId: string,
  patch: Partial<{ lang: Lang; units: Units; timezone: string }>,
): Promise<UserRow> {
  await ensureUser(db, userId);
  const fields: string[] = [];
  const values: unknown[] = [];

  if (patch.lang) {
    fields.push("lang = ?");
    values.push(patch.lang);
  }
  if (patch.units) {
    fields.push("units = ?");
    values.push(patch.units);
  }
  if (patch.timezone) {
    fields.push("timezone = ?");
    values.push(patch.timezone);
  }

  if (fields.length > 0) {
    values.push(userId);
    await db
      .prepare(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`)
      .bind(...values)
      .run();
  }

  const row = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  return row!;
}

export async function listLocations(db: D1Database, userId: string): Promise<LocationRow[]> {
  const res = await db
    .prepare("SELECT * FROM locations WHERE user_id = ? ORDER BY is_default DESC, id ASC")
    .bind(userId)
    .all<LocationRow>();
  return res.results;
}

export async function upsertLocation(
  db: D1Database,
  userId: string,
  input: { name: string; lat: number; lon: number; isDefault?: boolean },
): Promise<LocationRow> {
  await ensureUser(db, userId);

  const existing = await db
    .prepare(
      "SELECT * FROM locations WHERE user_id = ? AND ABS(lat - ?) < 0.02 AND ABS(lon - ?) < 0.02 LIMIT 1",
    )
    .bind(userId, input.lat, input.lon)
    .first<LocationRow>();

  if (existing) {
    if (input.isDefault) {
      await db.batch([
        db.prepare("UPDATE locations SET is_default = 0 WHERE user_id = ?").bind(userId),
        db
          .prepare("UPDATE locations SET is_default = 1, name = ? WHERE id = ?")
          .bind(input.name, existing.id),
      ]);
    }
    const updated = await db
      .prepare("SELECT * FROM locations WHERE id = ?")
      .bind(existing.id)
      .first<LocationRow>();
    return updated!;
  }

  if (input.isDefault) {
    await db.prepare("UPDATE locations SET is_default = 0 WHERE user_id = ?").bind(userId).run();
  }

  const inserted = await db
    .prepare(
      "INSERT INTO locations (user_id, name, lat, lon, is_default) VALUES (?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(userId, input.name, input.lat, input.lon, input.isDefault ? 1 : 0)
    .first<LocationRow>();

  return inserted!;
}

export async function deleteLocation(
  db: D1Database,
  userId: string,
  locationId: number,
): Promise<void> {
  await db
    .prepare("DELETE FROM locations WHERE id = ? AND user_id = ?")
    .bind(locationId, userId)
    .run();
}

export async function createLinkToken(db: D1Database, userId: string): Promise<{
  token: string;
  expiresAt: number;
}> {
  await ensureUser(db, userId);
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const expiresAt = Math.floor(Date.now() / 1000) + 600;

  // Удаляем просроченные токены пользователя
  await db.batch([
    db.prepare("DELETE FROM link_tokens WHERE user_id = ? OR expires_at <= unixepoch()").bind(userId),
    db
      .prepare("INSERT INTO link_tokens (token, user_id, expires_at) VALUES (?, ?, ?)")
      .bind(token, userId, expiresAt),
  ]);

  return { token, expiresAt };
}

export async function consumeLinkToken(
  db: D1Database,
  token: string,
  chatId: number,
  username: string | null,
): Promise<{ userId: string } | null> {
  const row = await db
    .prepare("SELECT user_id FROM link_tokens WHERE token = ? AND expires_at > unixepoch()")
    .bind(token)
    .first<{ user_id: string }>();

  if (!row) return null;

  const prevLink = await db
    .prepare("SELECT user_id FROM telegram_links WHERE chat_id = ?")
    .bind(chatId)
    .first<{ user_id: string }>();

  const statements: D1PreparedStatement[] = [
    db.prepare("DELETE FROM link_tokens WHERE token = ?").bind(token),
  ];

  // Если этот Telegram уже был привязан к другому браузеру/профилю — переносим его места и правила, чтобы ничего не потерялось
  if (prevLink && prevLink.user_id !== row.user_id) {
    statements.push(
      db
        .prepare("UPDATE locations SET user_id = ? WHERE user_id = ?")
        .bind(row.user_id, prevLink.user_id),
      db
        .prepare("UPDATE alert_rules SET user_id = ? WHERE user_id = ?")
        .bind(row.user_id, prevLink.user_id),
      db
        .prepare("DELETE FROM telegram_links WHERE chat_id = ? AND user_id != ?")
        .bind(chatId, row.user_id),
    );
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO telegram_links (user_id, chat_id, username, blocked)
         VALUES (?, ?, ?, 0)
         ON CONFLICT(user_id) DO UPDATE SET
           chat_id = excluded.chat_id,
           username = excluded.username,
           linked_at = unixepoch(),
           blocked = 0`,
      )
      .bind(row.user_id, chatId, username),
  );

  await db.batch(statements);

  return { userId: row.user_id };
}

export async function getTelegramLinkByUser(
  db: D1Database,
  userId: string,
): Promise<TelegramLinkRow | null> {
  return await db
    .prepare("SELECT * FROM telegram_links WHERE user_id = ?")
    .bind(userId)
    .first<TelegramLinkRow>();
}

export async function getUserByChatId(
  db: D1Database,
  chatId: number,
): Promise<UserRow | null> {
  return await db
    .prepare(
      `SELECT u.* FROM users u
       JOIN telegram_links t ON t.user_id = u.id
       WHERE t.chat_id = ?`,
    )
    .bind(chatId)
    .first<UserRow>();
}

export async function ensureTelegramUser(
  db: D1Database,
  chatId: number,
  username: string | null,
  lang: Lang,
): Promise<UserRow> {
  const existing = await getUserByChatId(db, chatId);
  if (existing) {
    if (existing.lang !== lang) {
      // Обновляем язык только при первом входе, не перезаписываем существующего
    }
    await db
      .prepare("UPDATE telegram_links SET blocked = 0, username = COALESCE(?, username) WHERE chat_id = ?")
      .bind(username, chatId)
      .run();
    return existing;
  }

  const userId = `tg:${chatId}`;
  await db.batch([
    db
      .prepare("INSERT OR IGNORE INTO users (id, timezone, units, lang) VALUES (?, 'Europe/Warsaw', 'metric', ?)")
      .bind(userId, lang),
    db
      .prepare(
        "INSERT OR REPLACE INTO telegram_links (user_id, chat_id, username, blocked) VALUES (?, ?, ?, 0)",
      )
      .bind(userId, chatId, username),
  ]);

  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  return user!;
}

export async function markTelegramBlocked(db: D1Database, chatId: number): Promise<void> {
  await db.batch([
    db.prepare("UPDATE telegram_links SET blocked = 1 WHERE chat_id = ?").bind(chatId),
    db
      .prepare(
        "UPDATE alert_rules SET enabled = 0 WHERE user_id IN (SELECT user_id FROM telegram_links WHERE chat_id = ?)",
      )
      .bind(chatId),
  ]);
}

export async function consumeWebRestoreToken(
  db: D1Database,
  token: string,
): Promise<{ userId: string } | null> {
  const row = await db
    .prepare("SELECT user_id FROM link_tokens WHERE token = ? AND expires_at > unixepoch()")
    .bind(token)
    .first<{ user_id: string }>();

  if (!row) return null;
  await db.prepare("DELETE FROM link_tokens WHERE token = ?").bind(token).run();
  return { userId: row.user_id };
}

export async function unlinkTelegram(db: D1Database, userId: string): Promise<void> {
  await db.prepare("DELETE FROM telegram_links WHERE user_id = ?").bind(userId).run();
}
