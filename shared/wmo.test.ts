import { describe, expect, it } from "vitest";
import { describeWmoCode, isPrecipCode, isStormCode } from "./wmo";

describe("describeWmoCode", () => {
  it("returns day and night icons for clear sky", () => {
    const day = describeWmoCode(0, "ru", true);
    const night = describeWmoCode(0, "ru", false);

    expect(day.icon).toBe("clear-day");
    expect(day.emoji).toBe("☀️");
    expect(day.label).toBe("Ясно");

    expect(night.icon).toBe("clear-night");
    expect(night.emoji).toBe("🌙");
    expect(night.label).toBe("Ясно");
  });

  it("supports all 4 languages", () => {
    expect(describeWmoCode(63, "ru").label).toBe("Дождь");
    expect(describeWmoCode(63, "en").label).toBe("Moderate rain");
    expect(describeWmoCode(63, "uk").label).toBe("Дощ");
    expect(describeWmoCode(63, "pl").label).toBe("Umiarkowany deszcz");
  });

  it("falls back gracefully for unknown code", () => {
    const unknown = describeWmoCode(999, "en");
    expect(unknown.code).toBe(999);
    expect(unknown.label).toBe("Unknown");
    expect(unknown.icon).toBe("cloudy");
  });

  it("detects storm and precipitation codes", () => {
    expect(isStormCode(95)).toBe(true);
    expect(isStormCode(99)).toBe(true);
    expect(isStormCode(63)).toBe(false);

    expect(isPrecipCode(61)).toBe(true);
    expect(isPrecipCode(73)).toBe(true);
    expect(isPrecipCode(95)).toBe(true);
    expect(isPrecipCode(3)).toBe(false);
  });
});
