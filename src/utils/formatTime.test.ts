import { describe, expect, it } from "vitest";
import { formatDayDate, formatLocalClock } from "./formatTime";

describe("formatTime utilities", () => {
  it("formats 24h and 12h clock times without timezone drift", () => {
    expect(formatLocalClock("2026-12-02T07:05", "24")).toBe("07:05");
    expect(formatLocalClock("2026-12-02T19:00", "12")).toBe("7 PM");
    expect(formatLocalClock("2026-12-02T00:15", "12")).toBe("12:15 AM");
    expect(formatLocalClock("2026-12-02T12:30", "12")).toBe("12:30 PM");
  });

  it("formats today, tomorrow, and weekdays", () => {
    expect(
      formatDayDate("2026-12-02", 0, "ru", { today: "Сегодня", tomorrow: "Завтра" }).primary,
    ).toBe("Сегодня");
    expect(
      formatDayDate("2026-12-03", 1, "en", { today: "Today", tomorrow: "Tomorrow" }).primary,
    ).toBe("Tomorrow");
    const third = formatDayDate("2026-12-04", 2, "en", { today: "Today", tomorrow: "Tomorrow" });
    expect(third.primary).toBe("Fri");
  });
});
