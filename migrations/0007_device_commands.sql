-- Поддержка режимов и очереди команд для удалённого управления Philips Air Performer
ALTER TABLE indoor_latest ADD COLUMN fan_mode TEXT;
ALTER TABLE indoor_latest ADD COLUMN function_mode TEXT;

CREATE TABLE device_commands (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id   TEXT NOT NULL,
  action      TEXT NOT NULL,
  payload     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed')),
  error       TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  executed_at INTEGER
);

CREATE INDEX idx_device_commands_pending ON device_commands(device_id, status, id);
