import { describe, expect, it } from "vitest";
import { aqiLevel, formatPrecip, formatPressure, formatTemp, formatWind, formatWindDirection } from "./units";

describe("units helpers", () => {
  it("formats temperatures in metric and imperial", () => {
    expect(formatTemp(0, "metric")).toBe("0°C");
    expect(formatTemp(0, "imperial")).toBe("32°F");
    expect(formatTemp(20.4, "metric", false)).toBe("20°");
  });

  it("formats wind, pressure, and precipitation", () => {
    expect(formatWind(5, "metric", "ru")).toBe("5 м/с");
    expect(formatWind(5, "imperial", "en")).toBe("11.2 mph");
    expect(formatPressure(1013.2, "metric", "uk")).toBe("1013 гПа");
    expect(formatPressure(1013.2, "imperial", "en")).toBe("29.92 inHg");
    expect(formatPrecip(12.7, "metric", "pl")).toBe("12.7 mm");
    expect(formatPrecip(25.4, "imperial", "en")).toBe("1 in");
  });

  it("formats wind direction compass points", () => {
    expect(formatWindDirection(0, "ru")).toBe("С");
    expect(formatWindDirection(90, "en")).toBe("E");
    expect(formatWindDirection(225, "uk")).toBe("ПдЗх");
    expect(formatWindDirection(360, "pl")).toBe("N");
  });

  it("maps european AQI levels", () => {
    expect(aqiLevel(15)).toBe("good");
    expect(aqiLevel(35)).toBe("fair");
    expect(aqiLevel(55)).toBe("moderate");
    expect(aqiLevel(75)).toBe("poor");
    expect(aqiLevel(95)).toBe("very_poor");
    expect(aqiLevel(120)).toBe("extremely_poor");
  });
});
