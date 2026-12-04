-- Дедупликация автоматических домашних и сервисных уведомлений (PM2.5, сухость, фильтры, сбой синка)
CREATE TABLE system_alert_log (
  alert_key TEXT PRIMARY KEY,
  sent_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
