import {
  INDOOR_BOT_MAX_AGE_SECONDS,
  isIndoorStale,
  type IndoorDeviceDTO,
  type IndoorHistoryPoint,
  type IndoorHistoryStats,
  type IndoorSensorReading,
} from "../../shared/indoor";

interface IndoorLatestRow {
  device_id: string;
  room_name: string;
  model: string;
  firmware: string | null;
  temperature: number | null;
  humidity: number | null;
  pm25: number | null;
  allergen_index: number | null;
  gas_level: number | null;
  power_on: number;
  target_temp: number | null;
  pre_filter_pct: number | null;
  hepa_filter_pct: number | null;
  pre_filter_hours: number | null;
  hepa_filter_hours: number | null;
  rssi: number | null;
  recorded_at: number;
}

interface IndoorStatsRow {
  device_id: string;
  temp_min: number | null;
  temp_max: number | null;
  humidity_min: number | null;
  humidity_max: number | null;
  pm25_max: number | null;
  samples: number;
}

interface IndoorBucketRow {
  device_id: string;
  bucket: number;
  temperature: number | null;
  humidity: number | null;
  pm25: number | null;
}

function mapLatestRow(
  row: IndoorLatestRow,
  nowSec: number,
  stats24h: IndoorHistoryStats | null,
  history24h?: IndoorHistoryPoint[],
): IndoorDeviceDTO {
  return {
    deviceId: row.device_id,
    roomName: row.room_name,
    model: row.model,
    firmware: row.firmware,
    temperature: row.temperature,
    humidity: row.humidity,
    pm25: row.pm25,
    allergenIndex: row.allergen_index,
    gasLevel: row.gas_level,
    powerOn: row.power_on === 1,
    targetTemp: row.target_temp,
    preFilterPct: row.pre_filter_pct,
    hepaFilterPct: row.hepa_filter_pct,
    preFilterHours: row.pre_filter_hours,
    hepaFilterHours: row.hepa_filter_hours,
    rssi: row.rssi,
    recordedAt: row.recorded_at,
    stale: isIndoorStale(row.recorded_at, nowSec),
    stats24h,
    ...(history24h ? { history24h } : {}),
  };
}

export async function saveIndoorReading(db: D1Database, r: IndoorSensorReading): Promise<void> {
  const cutoff = r.recordedAt - 7 * 24 * 3600;
  await db.batch([
    db
      .prepare(
        `INSERT INTO indoor_latest (
           device_id, room_name, model, firmware,
           temperature, humidity, pm25, allergen_index, gas_level,
           power_on, target_temp, pre_filter_pct, hepa_filter_pct,
           pre_filter_hours, hepa_filter_hours, rssi, recorded_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch())
         ON CONFLICT(device_id) DO UPDATE SET
           room_name = excluded.room_name,
           model = excluded.model,
           firmware = excluded.firmware,
           temperature = excluded.temperature,
           humidity = excluded.humidity,
           pm25 = excluded.pm25,
           allergen_index = excluded.allergen_index,
           gas_level = excluded.gas_level,
           power_on = excluded.power_on,
           target_temp = excluded.target_temp,
           pre_filter_pct = excluded.pre_filter_pct,
           hepa_filter_pct = excluded.hepa_filter_pct,
           pre_filter_hours = excluded.pre_filter_hours,
           hepa_filter_hours = excluded.hepa_filter_hours,
           rssi = excluded.rssi,
           recorded_at = excluded.recorded_at,
           updated_at = unixepoch()`,
      )
      .bind(
        r.deviceId,
        r.roomName,
        r.model,
        r.firmware,
        r.temperature,
        r.humidity,
        r.pm25,
        r.allergenIndex,
        r.gasLevel,
        r.powerOn ? 1 : 0,
        r.targetTemp,
        r.preFilterPct,
        r.hepaFilterPct,
        r.preFilterHours,
        r.hepaFilterHours,
        r.rssi,
        r.recordedAt,
      ),
    db
      .prepare(
        `INSERT INTO indoor_history (
           device_id, temperature, humidity, pm25, allergen_index, gas_level, recorded_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        r.deviceId,
        r.temperature,
        r.humidity,
        r.pm25,
        r.allergenIndex,
        r.gasLevel,
        r.recordedAt,
      ),
    db.prepare("DELETE FROM indoor_history WHERE recorded_at < ?").bind(cutoff),
  ]);
}

export async function listIndoorDevices(
  db: D1Database,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<IndoorDeviceDTO[]> {
  const since24h = nowSec - 24 * 3600;
  const [latestRes, statsRes, bucketsRes] = await Promise.all([
    db
      .prepare(
        `SELECT device_id, room_name, model, firmware,
                temperature, humidity, pm25, allergen_index, gas_level,
                power_on, target_temp, pre_filter_pct, hepa_filter_pct,
                pre_filter_hours, hepa_filter_hours, rssi, recorded_at
         FROM indoor_latest
         ORDER BY recorded_at DESC`,
      )
      .all<IndoorLatestRow>(),
    db
      .prepare(
        `SELECT device_id,
                MIN(temperature) as temp_min,
                MAX(temperature) as temp_max,
                MIN(humidity) as humidity_min,
                MAX(humidity) as humidity_max,
                MAX(pm25) as pm25_max,
                COUNT(*) as samples
         FROM indoor_history
         WHERE recorded_at >= ?
         GROUP BY device_id`,
      )
      .bind(since24h)
      .all<IndoorStatsRow>(),
    db
      .prepare(
        `SELECT device_id,
                CAST(recorded_at / 1800 AS INTEGER) * 1800 as bucket,
                ROUND(AVG(temperature), 1) as temperature,
                ROUND(AVG(humidity), 0) as humidity,
                ROUND(AVG(pm25), 1) as pm25
         FROM indoor_history
         WHERE recorded_at >= ?
         GROUP BY device_id, bucket
         ORDER BY bucket ASC`,
      )
      .bind(since24h)
      .all<IndoorBucketRow>(),
  ]);

  const statsMap = new Map<string, IndoorHistoryStats>();
  for (const s of statsRes.results) {
    statsMap.set(s.device_id, {
      tempMin: s.temp_min,
      tempMax: s.temp_max,
      humidityMin: s.humidity_min,
      humidityMax: s.humidity_max,
      pm25Max: s.pm25_max,
      samples: s.samples,
    });
  }

  const historyMap = new Map<string, IndoorHistoryPoint[]>();
  for (const b of bucketsRes.results) {
    const arr = historyMap.get(b.device_id) ?? [];
    arr.push({
      recordedAt: b.bucket,
      temperature: b.temperature,
      humidity: b.humidity,
      pm25: b.pm25,
    });
    historyMap.set(b.device_id, arr);
  }

  return latestRes.results.map((row) =>
    mapLatestRow(row, nowSec, statsMap.get(row.device_id) ?? null, historyMap.get(row.device_id) ?? []),
  );
}

export async function getFreshIndoorForBot(
  db: D1Database,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<IndoorDeviceDTO | null> {
  return getLatestIndoorSince(db, nowSec - INDOOR_BOT_MAX_AGE_SECONDS, nowSec);
}

export async function getLatestIndoorAnyAge(
  db: D1Database,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<IndoorDeviceDTO | null> {
  return getLatestIndoorSince(db, 0, nowSec);
}

async function getLatestIndoorSince(
  db: D1Database,
  minTs: number,
  nowSec: number,
): Promise<IndoorDeviceDTO | null> {
  try {
    const row = await db
      .prepare(
        `SELECT device_id, room_name, model, firmware,
                temperature, humidity, pm25, allergen_index, gas_level,
                power_on, target_temp, pre_filter_pct, hepa_filter_pct,
                pre_filter_hours, hepa_filter_hours, rssi, recorded_at
         FROM indoor_latest
         WHERE recorded_at >= ?
         ORDER BY recorded_at DESC
         LIMIT 1`,
      )
      .bind(minTs)
      .first<IndoorLatestRow>();
    if (!row) return null;
    return mapLatestRow(row, nowSec, null);
  } catch {
    return null;
  }
}
