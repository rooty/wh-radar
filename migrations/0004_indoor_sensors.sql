-- Телеметрия домашних датчиков качества воздуха (например, Philips Air Performer AMF870)
CREATE TABLE indoor_latest (
  device_id         TEXT PRIMARY KEY,
  room_name         TEXT NOT NULL,
  model             TEXT NOT NULL,
  firmware          TEXT,
  temperature       REAL,
  humidity          REAL,
  pm25              REAL,
  allergen_index    INTEGER,
  gas_level         INTEGER,
  power_on          INTEGER NOT NULL DEFAULT 1,
  target_temp       REAL,
  pre_filter_pct    INTEGER,
  hepa_filter_pct   INTEGER,
  pre_filter_hours  INTEGER,
  hepa_filter_hours INTEGER,
  rssi              INTEGER,
  recorded_at       INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE indoor_history (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id      TEXT NOT NULL REFERENCES indoor_latest(device_id) ON DELETE CASCADE,
  temperature    REAL,
  humidity       REAL,
  pm25           REAL,
  allergen_index INTEGER,
  gas_level      INTEGER,
  recorded_at    INTEGER NOT NULL
);

CREATE INDEX idx_indoor_history_device_time ON indoor_history(device_id, recorded_at);
