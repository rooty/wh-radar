-- Добавляем тип оповещения 'pollen' в alert_rules с сохранением существующих записей
PRAGMA foreign_keys = OFF;

CREATE TABLE alert_rules_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('precip', 'temp_low', 'temp_high', 'wind', 'storm', 'daily_summary', 'pollen')),
  threshold   REAL,
  lead_hours  INTEGER NOT NULL DEFAULT 3,
  send_at     TEXT,
  quiet_from  TEXT,
  quiet_to    TEXT,
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

INSERT INTO alert_rules_new (id, user_id, location_id, type, threshold, lead_hours, send_at, quiet_from, quiet_to, enabled, created_at)
SELECT id, user_id, location_id, type, threshold, lead_hours, send_at, quiet_from, quiet_to, enabled, created_at
FROM alert_rules;

DROP TABLE alert_rules;
ALTER TABLE alert_rules_new RENAME TO alert_rules;
CREATE INDEX idx_alert_rules_enabled ON alert_rules(enabled, location_id);

PRAGMA foreign_keys = ON;
