ALTER TABLE indoor_latest ADD COLUMN host_cpu_temp REAL;
ALTER TABLE indoor_latest ADD COLUMN host_uptime_sec INTEGER;
ALTER TABLE indoor_latest ADD COLUMN host_disk_free_pct INTEGER;
ALTER TABLE indoor_latest ADD COLUMN host_load_1m REAL;
