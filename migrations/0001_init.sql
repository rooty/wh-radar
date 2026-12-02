-- wh-radar: начальная схема

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  timezone    TEXT NOT NULL DEFAULT 'UTC',
  units       TEXT NOT NULL DEFAULT 'metric' CHECK (units IN ('metric', 'imperial')),
  lang        TEXT NOT NULL DEFAULT 'ru' CHECK (lang IN ('ru', 'en', 'uk', 'pl'))
);

CREATE TABLE locations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  lat         REAL NOT NULL,
  lon         REAL NOT NULL,
  is_default  INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_locations_user ON locations(user_id);

CREATE TABLE telegram_links (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chat_id     INTEGER NOT NULL UNIQUE,
  username    TEXT,
  linked_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  blocked     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id)
);

CREATE TABLE link_tokens (
  token       TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL
);

CREATE TABLE alert_rules (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('precip', 'temp_low', 'temp_high', 'wind', 'storm', 'daily_summary')),
  threshold   REAL,
  lead_hours  INTEGER NOT NULL DEFAULT 3,
  send_at     TEXT,            -- HH:MM для daily_summary (локальное время)
  quiet_from  TEXT,            -- HH:MM
  quiet_to    TEXT,            -- HH:MM
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_alert_rules_enabled ON alert_rules(enabled, location_id);

CREATE TABLE alert_log (
  rule_id     INTEGER NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
  event_key   TEXT NOT NULL,
  sent_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (rule_id, event_key)
);
