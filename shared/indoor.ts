export type IndoorFanMode = "auto" | "sleep" | "turbo" | "speed";
export type IndoorFunctionMode = "fan" | "circulation" | "heating";

export interface HostHealthDTO {
  cpuTempC: number | null;
  uptimeSec: number | null;
  diskFreePct: number | null;
  load1m: number | null;
}

export interface IndoorSensorReading {
  deviceId: string;
  roomName: string;
  model: string;
  firmware: string | null;
  temperature: number | null; // °C
  humidity: number | null; // %
  pm25: number | null; // µg/m³
  allergenIndex: number | null; // IAI
  gasLevel: number | null; // VOC / gas level
  powerOn: boolean;
  fanMode: IndoorFanMode | null;
  functionMode: IndoorFunctionMode | null;
  targetTemp: number | null; // °C
  preFilterPct: number | null; // 0..100
  hepaFilterPct: number | null; // 0..100
  preFilterHours: number | null;
  hepaFilterHours: number | null;
  rssi: number | null;
  recordedAt: number; // unix epoch seconds
  hostHealth?: HostHealthDTO | null;
}

export interface DeviceCommandDTO {
  id: number;
  deviceId: string;
  action: string;
  payload: Record<string, unknown>;
  status: "pending" | "done" | "failed";
  error: string | null;
  createdAt: number;
  executedAt: number | null;
}

export type IndoorControlInput =
  | { kind: "power"; power: boolean }
  | { kind: "mode"; mode: "auto" | "sleep" | "turbo" }
  | { kind: "function"; fn: IndoorFunctionMode }
  | { kind: "targetTemp"; temp: number };

export function buildPhilipsCommandPayload(
  input: IndoorControlInput,
): { action: string; coap: Record<string, number> } | null {
  if (input.kind === "power") {
    return {
      action: input.power ? "power:on" : "power:off",
      coap: { D03102: input.power ? 1 : 0 },
    };
  }
  if (input.kind === "mode") {
    const code = input.mode === "auto" ? 0 : input.mode === "sleep" ? 17 : 18;
    return {
      action: `mode:${input.mode}`,
      coap: { D03102: 1, D0310C: code },
    };
  }
  if (input.kind === "function") {
    const code = input.fn === "fan" ? 1 : input.fn === "circulation" ? 2 : 3;
    return {
      action: `function:${input.fn}`,
      coap: { D03102: 1, D0310A: code },
    };
  }
  if (input.kind === "targetTemp") {
    const rounded = Math.round(input.temp);
    if (!Number.isFinite(rounded) || rounded < 15 || rounded > 30) return null;
    return {
      action: `temp:${rounded}`,
      coap: { D03102: 1, D0310A: 3, D0310E: rounded },
    };
  }
  return null;
}

export type VentilationAdviceKind = "keep_closed" | "ventilate" | "humidify" | "good";

export function computeVentilationAdvice(
  device: Pick<IndoorSensorReading, "pm25" | "humidity" | "gasLevel">,
  outdoorPm25: number | null,
): VentilationAdviceKind {
  if (outdoorPm25 !== null && outdoorPm25 >= 35) return "keep_closed";
  const needsFresh =
    (device.pm25 !== null && device.pm25 >= 15) ||
    (device.gasLevel !== null && device.gasLevel >= 4) ||
    (device.humidity !== null && device.humidity > 65);
  if (needsFresh && (outdoorPm25 === null || outdoorPm25 <= 20)) return "ventilate";
  if (device.humidity !== null && device.humidity < 35) return "humidify";
  return "good";
}

export interface IndoorHistoryStats {
  tempMin: number | null;
  tempMax: number | null;
  humidityMin: number | null;
  humidityMax: number | null;
  pm25Max: number | null;
  samples: number;
}

export interface IndoorHistoryPoint {
  recordedAt: number;
  temperature: number | null;
  humidity: number | null;
  pm25: number | null;
  outdoorTemp?: number | null;
}

export interface IndoorDeviceDTO extends IndoorSensorReading {
  stale: boolean;
  stats24h: IndoorHistoryStats | null;
  history24h?: IndoorHistoryPoint[];
}

export interface IndoorApiResponse {
  devices: IndoorDeviceDTO[];
  latest: IndoorDeviceDTO | null;
  pendingCount?: number;
}

export const INDOOR_STALE_SECONDS = 30 * 60;
export const INDOOR_BOT_MAX_AGE_SECONDS = 2 * 60 * 60;

export function isIndoorStale(recordedAt: number, nowSec = Math.floor(Date.now() / 1000)): boolean {
  return nowSec - recordedAt > INDOOR_STALE_SECONDS;
}

function asFiniteNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asIntInRange(v: unknown, min: number, max: number): number | null {
  const n = asFiniteNumber(v);
  if (n === null) return null;
  const rounded = Math.round(n);
  if (rounded < min || rounded > max) return null;
  return rounded;
}

function asNumInRange(v: unknown, min: number, max: number, decimals = 1): number | null {
  const n = asFiniteNumber(v);
  if (n === null || n < min || n > max) return null;
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function asTrimmedString(v: unknown, maxLen: number): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function calcFilterPct(remaining: number | null, total: number | null): number | null {
  if (remaining === null || total === null || total <= 0) return null;
  const pct = Math.round((remaining / total) * 100);
  return Math.max(0, Math.min(100, pct));
}

/**
 * Нормализует либо готовый JSON (`temperature`, `pm25`, ...), либо сырой CoAP-статус
 * от Philips Air Performer / Air+ (`D01S03`, `D03224`, `D03125`, `D03221`, ...).
 */
export function normalizeIndoorPayload(
  raw: unknown,
  nowSec = Math.floor(Date.now() / 1000),
): IndoorSensorReading | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const isPhilipsRaw =
    "D01S05" in obj ||
    "D03224" in obj ||
    "D03221" in obj ||
    "D03125" in obj ||
    "DeviceId" in obj;

  const deviceId =
    asTrimmedString(obj.deviceId ?? obj.DeviceId, 64) ??
    (isPhilipsRaw ? "philips-air-1" : null);
  if (!deviceId) return null;

  const roomName =
    asTrimmedString(obj.roomName ?? obj.D01S03, 64) ?? "Home";
  const model =
    asTrimmedString(obj.model ?? obj.D01S05, 64) ?? "Philips Air Performer";
  const firmware = asTrimmedString(obj.firmware ?? obj.D01S12, 32);

  // Philips Gen3 (AMF870) отдаёт температуру в десятых долях градуса (190 -> 19.0 °C)
  let temperature = asNumInRange(obj.temperature, -20, 60, 1);
  if (temperature === null && obj.D03224 !== undefined) {
    const rawTemp = asFiniteNumber(obj.D03224);
    if (rawTemp !== null) {
      const scaled = rawTemp > 80 || rawTemp < -50 ? rawTemp / 10 : rawTemp;
      temperature = asNumInRange(scaled, -20, 60, 1);
    }
  }

  const humidity = asNumInRange(obj.humidity ?? obj.D03125, 0, 100, 0);
  const pm25 = asNumInRange(obj.pm25 ?? obj.D03221, 0, 2000, 1);
  const allergenIndex = asIntInRange(obj.allergenIndex ?? obj.D03120, 0, 100);
  const gasLevel = asIntInRange(obj.gasLevel ?? obj.D03122, 0, 100);

  const rawPower = obj.powerOn ?? obj.D03102;
  const powerOn =
    typeof rawPower === "boolean"
      ? rawPower
      : asFiniteNumber(rawPower) !== null
        ? asFiniteNumber(rawPower) === 1
        : true;

  const rawModeB = asIntInRange(obj.D0310C, -128, 255);
  const fanMode: IndoorFanMode | null =
    obj.fanMode === "auto" || obj.fanMode === "sleep" || obj.fanMode === "turbo" || obj.fanMode === "speed"
      ? obj.fanMode
      : rawModeB === 0
        ? "auto"
        : rawModeB === 17
          ? "sleep"
          : rawModeB === 18
            ? "turbo"
            : rawModeB !== null && rawModeB >= 1 && rawModeB <= 10
              ? "speed"
              : null;

  const rawFunc = asIntInRange(obj.D0310A, 0, 10);
  const functionMode: IndoorFunctionMode | null =
    obj.functionMode === "fan" || obj.functionMode === "circulation" || obj.functionMode === "heating"
      ? obj.functionMode
      : rawFunc === 1
        ? "fan"
        : rawFunc === 2
          ? "circulation"
          : rawFunc === 3
            ? "heating"
            : null;

  const targetTemp = asNumInRange(obj.targetTemp ?? obj.D0310E, 1, 45, 1);

  const preFilterHours = asIntInRange(obj.preFilterHours ?? obj.D0520D, 0, 100000);
  const preTotalHours = asIntInRange(obj.preFilterTotalHours ?? obj.D05207, 1, 100000);
  const preFilterPct =
    asIntInRange(obj.preFilterPct, 0, 100) ?? calcFilterPct(preFilterHours, preTotalHours);

  const hepaFilterHours = asIntInRange(obj.hepaFilterHours ?? obj.D0540E, 0, 100000);
  const hepaTotalHours = asIntInRange(obj.hepaFilterTotalHours ?? obj.D05408, 1, 100000);
  const hepaFilterPct =
    asIntInRange(obj.hepaFilterPct, 0, 100) ?? calcFilterPct(hepaFilterHours, hepaTotalHours);

  const rssi = asIntInRange(obj.rssi, -120, 0);

  const rawHost =
    obj.hostHealth && typeof obj.hostHealth === "object" && !Array.isArray(obj.hostHealth)
      ? (obj.hostHealth as Record<string, unknown>)
      : null;
  const cpuTempC = rawHost ? asNumInRange(rawHost.cpuTempC, -20, 120, 1) : null;
  const uptimeSec = rawHost ? asIntInRange(rawHost.uptimeSec, 0, 1_000_000_000) : null;
  const diskFreePct = rawHost ? asIntInRange(rawHost.diskFreePct, 0, 100) : null;
  const load1m = rawHost ? asNumInRange(rawHost.load1m, 0, 100, 2) : null;
  const hostHealth: HostHealthDTO | null =
    cpuTempC !== null || uptimeSec !== null || diskFreePct !== null || load1m !== null
      ? { cpuTempC, uptimeSec, diskFreePct, load1m }
      : null;

  const rawTs = asIntInRange(obj.recordedAt, 1_600_000_000, nowSec + 300);
  const recordedAt = rawTs ?? nowSec;

  const hasAnyMetric =
    temperature !== null ||
    humidity !== null ||
    pm25 !== null ||
    allergenIndex !== null ||
    gasLevel !== null;
  if (!hasAnyMetric) return null;

  return {
    deviceId,
    roomName,
    model,
    firmware,
    temperature,
    humidity,
    pm25,
    allergenIndex,
    gasLevel,
    powerOn,
    fanMode,
    functionMode,
    targetTemp,
    preFilterPct,
    hepaFilterPct,
    preFilterHours,
    hepaFilterHours,
    rssi,
    recordedAt,
    ...(hostHealth ? { hostHealth } : {}),
  };
}
