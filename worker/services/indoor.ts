import {
  INDOOR_BOT_MAX_AGE_SECONDS,
  isIndoorStale,
  type DeviceCommandDTO,
  type IndoorDeviceDTO,
  type IndoorFanMode,
  type IndoorFunctionMode,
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
  fan_mode: string | null;
  function_mode: string | null;
  target_temp: number | null;
  pre_filter_pct: number | null;
  hepa_filter_pct: number | null;
  pre_filter_hours: number | null;
  hepa_filter_hours: number | null;
  rssi: number | null;
  recorded_at: number;
  host_cpu_temp: number | null;
  host_uptime_sec: number | null;
  host_disk_free_pct: number | null;
  host_load_1m: number | null;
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

interface DeviceCommandRow {
  id: number;
  device_id: string;
  action: string;
  payload: string;
  status: "pending" | "done" | "failed";
  error: string | null;
  created_at: number;
  executed_at: number | null;
}

function asFanMode(v: string | null): IndoorFanMode | null {
  return v === "auto" || v === "sleep" || v === "turbo" || v === "speed" ? v : null;
}

function asFunctionMode(v: string | null): IndoorFunctionMode | null {
  return v === "fan" || v === "circulation" || v === "heating" ? v : null;
}

function mapLatestRow(
  row: IndoorLatestRow,
  nowSec: number,
  stats24h: IndoorHistoryStats | null,
  history24h?: IndoorHistoryPoint[],
): IndoorDeviceDTO {
  const hasHost =
    row.host_cpu_temp !== null ||
    row.host_uptime_sec !== null ||
    row.host_disk_free_pct !== null ||
    row.host_load_1m !== null;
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
    fanMode: asFanMode(row.fan_mode),
    functionMode: asFunctionMode(row.function_mode),
    targetTemp: row.target_temp,
    preFilterPct: row.pre_filter_pct,
    hepaFilterPct: row.hepa_filter_pct,
    preFilterHours: row.pre_filter_hours,
    hepaFilterHours: row.hepa_filter_hours,
    rssi: row.rssi,
    recordedAt: row.recorded_at,
    ...(hasHost
      ? {
          hostHealth: {
            cpuTempC: row.host_cpu_temp,
            uptimeSec: row.host_uptime_sec,
            diskFreePct: row.host_disk_free_pct,
            load1m: row.host_load_1m,
          },
        }
      : {}),
    stale: isIndoorStale(row.recorded_at, nowSec),
    stats24h,
    ...(history24h ? { history24h } : {}),
  };
}

export async function saveIndoorReading(
  db: D1Database,
  r: IndoorSensorReading,
): Promise<{ recoveredAfterMin: number | null }> {
  const cutoff = r.recordedAt - 7 * 24 * 3600;
  const offlineKey = `home:offline:${r.deviceId}`;
  const offlineRow = await db
    .prepare("SELECT sent_at FROM system_alert_log WHERE alert_key = ?")
    .bind(offlineKey)
    .first<{ sent_at: number }>()
    .catch(() => null);

  await db.batch([
    db
      .prepare(
        `INSERT INTO indoor_latest (
           device_id, room_name, model, firmware,
           temperature, humidity, pm25, allergen_index, gas_level,
           power_on, fan_mode, function_mode, target_temp, pre_filter_pct, hepa_filter_pct,
           pre_filter_hours, hepa_filter_hours, rssi, recorded_at,
           host_cpu_temp, host_uptime_sec, host_disk_free_pct, host_load_1m, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch())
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
           fan_mode = excluded.fan_mode,
           function_mode = excluded.function_mode,
           target_temp = excluded.target_temp,
           pre_filter_pct = excluded.pre_filter_pct,
           hepa_filter_pct = excluded.hepa_filter_pct,
           pre_filter_hours = excluded.pre_filter_hours,
           hepa_filter_hours = excluded.hepa_filter_hours,
           rssi = excluded.rssi,
           recorded_at = excluded.recorded_at,
           host_cpu_temp = COALESCE(excluded.host_cpu_temp, indoor_latest.host_cpu_temp),
           host_uptime_sec = COALESCE(excluded.host_uptime_sec, indoor_latest.host_uptime_sec),
           host_disk_free_pct = COALESCE(excluded.host_disk_free_pct, indoor_latest.host_disk_free_pct),
           host_load_1m = COALESCE(excluded.host_load_1m, indoor_latest.host_load_1m),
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
        r.fanMode,
        r.functionMode,
        r.targetTemp,
        r.preFilterPct,
        r.hepaFilterPct,
        r.preFilterHours,
        r.hepaFilterHours,
        r.rssi,
        r.recordedAt,
        r.hostHealth?.cpuTempC ?? null,
        r.hostHealth?.uptimeSec ?? null,
        r.hostHealth?.diskFreePct ?? null,
        r.hostHealth?.load1m ?? null,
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

  if (offlineRow) {
    await db.prepare("DELETE FROM system_alert_log WHERE alert_key = ?").bind(offlineKey).run();
    const downMin = Math.max(1, Math.round((Math.floor(Date.now() / 1000) - offlineRow.sent_at) / 60));
    return { recoveredAfterMin: downMin };
  }

  return { recoveredAfterMin: null };
}

export interface OutdoorHourlyPoint {
  epochSec: number;
  temp: number;
}

/**
 * Загружает почасовую температуру на улице за последние ~48 ч из Open-Meteo (с кешем 15 мин).
 */
export async function fetchHourlyOutdoorTemps(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch = fetch,
): Promise<OutdoorHourlyPoint[]> {
  const rLat = Math.round(lat * 100) / 100;
  const rLon = Math.round(lon * 100) / 100;
  const cacheUrl = `https://cache.wh-radar.internal/v1/indoor-outdoor-temp?lat=${rLat}&lon=${rLon}`;
  const cache =
    typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;

  try {
    if (cache) {
      const hit = await cache.match(cacheUrl);
      if (hit) {
        return (await hit.json()) as OutdoorHourlyPoint[];
      }
    }

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLon}` +
      `&hourly=temperature_2m&past_days=2&forecast_days=1&timezone=UTC`;
    const res = await fetchImpl(url);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      hourly?: { time?: string[]; temperature_2m?: Array<number | null> };
    };
    const times = json.hourly?.time ?? [];
    const temps = json.hourly?.temperature_2m ?? [];
    const out: OutdoorHourlyPoint[] = [];
    for (let i = 0; i < times.length; i++) {
      const iso = times[i];
      const temp = temps[i];
      if (!iso || typeof temp !== "number" || !Number.isFinite(temp)) continue;
      const ms = Date.parse(iso.endsWith("Z") ? iso : `${iso}:00Z`);
      if (Number.isNaN(ms)) continue;
      out.push({ epochSec: Math.floor(ms / 1000), temp: Math.round(temp * 10) / 10 });
    }
    if (cache && out.length > 0) {
      await cache.put(
        cacheUrl,
        new Response(JSON.stringify(out), {
          headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=900" },
        }),
      );
    }
    return out;
  } catch {
    return [];
  }
}

function interpolateOutdoorTemp(series: OutdoorHourlyPoint[], targetSec: number): number | null {
  if (series.length === 0) return null;
  let prev: OutdoorHourlyPoint | null = null;
  for (const pt of series) {
    if (pt.epochSec === targetSec) return pt.temp;
    if (pt.epochSec > targetSec) {
      if (prev && targetSec - prev.epochSec <= 3600 && pt.epochSec - prev.epochSec <= 7200) {
        const ratio = (targetSec - prev.epochSec) / (pt.epochSec - prev.epochSec);
        return Math.round((prev.temp + (pt.temp - prev.temp) * ratio) * 10) / 10;
      }
      return pt.epochSec - targetSec <= 3600 ? pt.temp : null;
    }
    prev = pt;
  }
  return prev && targetSec - prev.epochSec <= 3600 ? prev.temp : null;
}

export async function listIndoorDevices(
  db: D1Database,
  nowSec = Math.floor(Date.now() / 1000),
  outdoorHourly: OutdoorHourlyPoint[] = [],
): Promise<IndoorDeviceDTO[]> {
  const since24h = nowSec - 24 * 3600;
  const [latestRes, statsRes, bucketsRes] = await Promise.all([
    db
      .prepare(
        `SELECT device_id, room_name, model, firmware,
                temperature, humidity, pm25, allergen_index, gas_level,
                power_on, fan_mode, function_mode, target_temp, pre_filter_pct, hepa_filter_pct,
                pre_filter_hours, hepa_filter_hours, rssi, recorded_at,
                host_cpu_temp, host_uptime_sec, host_disk_free_pct, host_load_1m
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
    const outdoorTemp = interpolateOutdoorTemp(outdoorHourly, b.bucket);
    arr.push({
      recordedAt: b.bucket,
      temperature: b.temperature,
      humidity: b.humidity,
      pm25: b.pm25,
      ...(outdoorTemp !== null ? { outdoorTemp } : {}),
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
                power_on, fan_mode, function_mode, target_temp, pre_filter_pct, hepa_filter_pct,
                pre_filter_hours, hepa_filter_hours, rssi, recorded_at,
                host_cpu_temp, host_uptime_sec, host_disk_free_pct, host_load_1m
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

function mapCommandRow(r: DeviceCommandRow): DeviceCommandDTO {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(r.payload) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  return {
    id: r.id,
    deviceId: r.device_id,
    action: r.action,
    payload,
    status: r.status,
    error: r.error,
    createdAt: r.created_at,
    executedAt: r.executed_at,
  };
}

export async function enqueueDeviceCommand(
  db: D1Database,
  deviceId: string,
  action: string,
  coapPayload: Record<string, number>,
): Promise<DeviceCommandDTO> {
  const payloadJson = JSON.stringify(coapPayload);
  const res = await db
    .prepare(
      `INSERT INTO device_commands (device_id, action, payload, status)
       VALUES (?, ?, ?, 'pending')
       RETURNING id, device_id, action, payload, status, error, created_at, executed_at`,
    )
    .bind(deviceId, action, payloadJson)
    .first<DeviceCommandRow>();

  if (!res) {
    throw new Error("Failed to enqueue device command");
  }
  return mapCommandRow(res);
}

export async function listPendingDeviceCommands(
  db: D1Database,
  deviceId?: string,
): Promise<DeviceCommandDTO[]> {
  // Протухшие команды (> 10 минут) переводим в failed, чтобы не сработали с опозданием
  await db
    .prepare(
      `UPDATE device_commands
       SET status = 'failed', error = 'expired', executed_at = unixepoch()
       WHERE status = 'pending' AND created_at < unixepoch() - 600`,
    )
    .run();

  const rows = deviceId
    ? await db
        .prepare(
          `SELECT id, device_id, action, payload, status, error, created_at, executed_at
           FROM device_commands
           WHERE status = 'pending' AND device_id = ?
           ORDER BY id ASC
           LIMIT 20`,
        )
        .bind(deviceId)
        .all<DeviceCommandRow>()
    : await db
        .prepare(
          `SELECT id, device_id, action, payload, status, error, created_at, executed_at
           FROM device_commands
           WHERE status = 'pending'
           ORDER BY id ASC
           LIMIT 20`,
        )
        .all<DeviceCommandRow>();

  return rows.results.map(mapCommandRow);
}

export async function ackDeviceCommand(
  db: D1Database,
  id: number,
  status: "done" | "failed",
  error: string | null = null,
): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE device_commands
       SET status = ?, error = ?, executed_at = unixepoch()
       WHERE id = ? AND status = 'pending'`,
    )
    .bind(status, error, id)
    .run();

  // Чистим выполненные команды старше 3 дней
  await db
    .prepare("DELETE FROM device_commands WHERE status != 'pending' AND created_at < unixepoch() - 259200")
    .run();

  return (res.meta.changes ?? 0) > 0;
}

export async function buildIndoorCsv(db: D1Database, limitHours = 168): Promise<string> {
  const since = Math.floor(Date.now() / 1000) - Math.min(720, Math.max(1, limitHours)) * 3600;
  const rows = await db
    .prepare(
      `SELECT device_id, recorded_at, temperature, humidity, pm25, allergen_index, gas_level
       FROM indoor_history
       WHERE recorded_at >= ?
       ORDER BY recorded_at DESC
       LIMIT 5000`,
    )
    .bind(since)
    .all<{
      device_id: string;
      recorded_at: number;
      temperature: number | null;
      humidity: number | null;
      pm25: number | null;
      allergen_index: number | null;
      gas_level: number | null;
    }>();

  const header = "recorded_at_iso,device_id,temperature_c,humidity_pct,pm25_ugm3,allergen_index,gas_level";
  const lines = (rows.results ?? []).map((r) => {
    const iso = new Date(r.recorded_at * 1000).toISOString();
    return [
      iso,
      r.device_id,
      r.temperature ?? "",
      r.humidity ?? "",
      r.pm25 ?? "",
      r.allergen_index ?? "",
      r.gas_level ?? "",
    ].join(",");
  });
  return `\uFEFF${[header, ...lines].join("\n")}\n`;
}
