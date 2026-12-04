-- Почасовые показания электросчётчика Tauron eLicznik
CREATE TABLE tauron_readings (
  site         TEXT NOT NULL,
  ts           TEXT NOT NULL,
  consumed     REAL,
  produced     REAL,
  consumed_net REAL,
  produced_net REAL,
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (site, ts)
);

CREATE INDEX idx_tauron_readings_ts ON tauron_readings(ts);
