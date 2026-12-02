-- Поддержка общих оповещений (видны и отправляются всем пользователям) и персонального отключения
ALTER TABLE alert_rules ADD COLUMN is_shared INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_alert_rules_shared ON alert_rules(is_shared, enabled);

CREATE TABLE shared_alert_mutes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_id INTEGER NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, rule_id)
);
