import { describe, expect, it } from "vitest";
import {
  computeBillingCycleDates,
  computeBreakevenSharePct,
  computeTempCorrelation,
  deriveTauronTariffRates,
  estimateTauronCostPln,
  evaluateTauronTariffAnalysis,
  normalizeTauronIngest,
} from "./tauron";

describe("estimateTauronCostPln", () => {
  it("matches Tauron G11 2-month invoice (670 kWh -> ~765.72 zł)", () => {
    const cost = estimateTauronCostPln(670, 2, 1);
    expect(cost).toBeCloseTo(765.72, 1);
  });

  it("computes 2-month odd-month Tauron billing cycle boundaries (20.11..19.01)", () => {
    expect(computeBillingCycleDates("2026-12-03")).toEqual({
      from: "2026-11-20",
      to: "2027-01-19",
      daysElapsed: 14,
      daysTotal: 61,
    });
    expect(computeBillingCycleDates("2026-01-10")).toEqual({
      from: "2025-11-20",
      to: "2026-01-19",
      daysElapsed: 52,
      daysTotal: 61,
    });
  });

  it("computes negative slope when consumption increases on colder days", () => {
    const corr = computeTempCorrelation([
      { date: "2026-12-01", consumed: 20, produced: 0, avgTempC: 5 },
      { date: "2026-12-02", consumed: 25, produced: 0, avgTempC: 2.5 },
      { date: "2026-12-03", consumed: 30, produced: 0, avgTempC: 0 },
      { date: "2026-12-04", consumed: 35, produced: 0, avgTempC: -2.5 },
    ]);
    expect(corr).not.toBeNull();
    expect(corr?.slopeKwhPerDegC).toBeCloseTo(-2, 1);
    expect(corr?.coldAvgKwh).toBe(32.5);
    expect(corr?.mildAvgKwh).toBe(22.5);
  });
});

describe("normalizeTauronIngest", () => {
  it("normalizes batch rows and defaults site to 'default'", () => {
    const parsed = normalizeTauronIngest({
      rows: [
        {
          ts: "2026-12-01T22:00:00",
          consumed: 0.568,
          produced: 0,
          consumedNet: null,
          producedNet: null,
        },
        {
          ts: "2026-12-01 23:00",
          consumed: "0.536",
          produced: 0.1,
          consumed_net: 0.4,
          produced_net: 0,
        },
      ],
    });

    expect(parsed).toEqual({
      site: "default",
      rows: [
        {
          ts: "2026-12-01T22:00:00",
          consumed: 0.568,
          produced: 0,
          consumedNet: null,
          producedNet: null,
        },
        {
          ts: "2026-12-01T23:00:00",
          consumed: 0.536,
          produced: 0.1,
          consumedNet: 0.4,
          producedNet: 0,
        },
      ],
    });
  });

  it("rejects empty or invalid payloads", () => {
    expect(normalizeTauronIngest(null)).toBeNull();
    expect(normalizeTauronIngest({ rows: [] })).toBeNull();
    expect(normalizeTauronIngest({ rows: [{ ts: "bad-ts", consumed: 1 }] })).toBeNull();
  });
});

describe("Tauron tariff evaluation (G11 / G12 / G12w)", () => {
  it("computes analytic breakeven off-peak percentages and suggests G12w switch when crossed", () => {
    const rates = deriveTauronTariffRates();
    expect(computeBreakevenSharePct(rates.g11VarPln, rates.g12PeakPln, rates.g12OffPeakPln)).toBeCloseTo(
      23.0,
      0.5,
    );
    expect(computeBreakevenSharePct(rates.g11VarPln, rates.g12wPeakPln, rates.g12wOffPeakPln)).toBeCloseTo(
      42.0,
      0.5,
    );

    const analysis = evaluateTauronTariffAnalysis([
      {
        ym: "2026-10",
        dayCnt: 31,
        totalKwh: 500,
        g12OffPeakKwh: 180,
        g12wOffPeakKwh: 290, // 58% -> clearly > 42%
        isPartialMonth: false,
      },
      {
        ym: "2026-11",
        dayCnt: 30,
        totalKwh: 550,
        g12OffPeakKwh: 190,
        g12wOffPeakKwh: 300, // 54.5% -> clearly > 42%
        isPartialMonth: false,
      },
    ]);

    expect(analysis).not.toBeNull();
    expect(analysis?.switchSuggested).toBe(true);
    expect(analysis?.recommendedTariff).toBe("G12w");
    expect(analysis?.boundaryState).toBe("switch_ready");
    expect(analysis?.recentSummary.bestMonthWins.G12w).toBe(2);
    expect(analysis?.recentSummary.monthlyAvgSavingsPln).toBeGreaterThan(20);
  });

  it("keeps G11 when consumption is mostly peak daytime", () => {
    const analysis = evaluateTauronTariffAnalysis([
      {
        ym: "2026-11",
        dayCnt: 30,
        totalKwh: 400,
        g12OffPeakKwh: 60, // 15% < 23%
        g12wOffPeakKwh: 110, // 27.5% < 42%
        isPartialMonth: false,
      },
    ]);

    expect(analysis?.switchSuggested).toBe(false);
    expect(analysis?.recommendedTariff).toBe("G11");
    expect(analysis?.boundaryState).toBe("stay_g11");
    expect(analysis?.monthly[0]?.bestTariff).toBe("G11");
  });
});
