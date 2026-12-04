import { describe, expect, it } from "vitest";
import {
  buildPhilipsCommandPayload,
  computeVentilationAdvice,
  isIndoorStale,
  normalizeIndoorPayload,
} from "./indoor";

describe("normalizeIndoorPayload", () => {
  it("parses raw Philips AMF870/15 CoAP payload", () => {
    const raw = {
      D01S03: "Спальня",
      D01S05: "AMF870/15",
      D01S12: "0.9.1",
      DeviceId: "a3221a2181e811edac7f77a30c2f43ae",
      rssi: -52,
      D03102: 1,
      D0310A: 2,
      D0310C: 17,
      D0310E: 23,
      D03120: 1,
      D03221: 4,
      D03122: 1,
      D03224: 190,
      D03125: 64,
      D05207: 720,
      D0520D: 337,
      D05408: 14400,
      D0540E: 12240,
    };

    const parsed = normalizeIndoorPayload(raw, 1_760_000_000);
    expect(parsed).toEqual({
      deviceId: "a3221a2181e811edac7f77a30c2f43ae",
      roomName: "Спальня",
      model: "AMF870/15",
      firmware: "0.9.1",
      temperature: 19.0,
      humidity: 64,
      pm25: 4,
      allergenIndex: 1,
      gasLevel: 1,
      powerOn: true,
      fanMode: "sleep",
      functionMode: "circulation",
      targetTemp: 23,
      preFilterPct: 47,
      hepaFilterPct: 85,
      preFilterHours: 337,
      hepaFilterHours: 12240,
      rssi: -52,
      recordedAt: 1_760_000_000,
    });
  });

  it("parses pre-normalized payload and rejects empty payloads", () => {
    const ok = normalizeIndoorPayload(
      {
        deviceId: "living-room",
        roomName: "Living Room",
        model: "AMF765",
        temperature: 21.4,
        humidity: 48,
        pm25: 7,
        powerOn: false,
      },
      1_760_000_100,
    );
    expect(ok?.temperature).toBe(21.4);
    expect(ok?.powerOn).toBe(false);

    expect(normalizeIndoorPayload({ deviceId: "empty" })).toBeNull();
    expect(normalizeIndoorPayload("invalid")).toBeNull();
  });

  it("detects stale timestamps accurately", () => {
    expect(isIndoorStale(1_000, 1_500)).toBe(false);
    expect(isIndoorStale(1_000, 3_000)).toBe(true);
  });

  it("builds Philips CoAP control payloads and ventilation advice", () => {
    expect(buildPhilipsCommandPayload({ kind: "power", power: false })).toEqual({
      action: "power:off",
      coap: { D03102: 0 },
    });
    expect(buildPhilipsCommandPayload({ kind: "mode", mode: "turbo" })).toEqual({
      action: "mode:turbo",
      coap: { D03102: 1, D0310C: 18 },
    });
    expect(buildPhilipsCommandPayload({ kind: "targetTemp", temp: 22 })).toEqual({
      action: "temp:22",
      coap: { D03102: 1, D0310A: 3, D0310E: 22 },
    });
    expect(buildPhilipsCommandPayload({ kind: "targetTemp", temp: 40 })).toBeNull();

    expect(computeVentilationAdvice({ pm25: 4, humidity: 45, gasLevel: 1 }, 42)).toBe("keep_closed");
    expect(computeVentilationAdvice({ pm25: 18, humidity: 50, gasLevel: 1 }, 8)).toBe("ventilate");
    expect(computeVentilationAdvice({ pm25: 3, humidity: 29, gasLevel: 1 }, 8)).toBe("humidify");
    expect(computeVentilationAdvice({ pm25: 3, humidity: 50, gasLevel: 1 }, 8)).toBe("good");
  });
});
