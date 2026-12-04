import { describe, expect, it } from "vitest";
import { computeBillingCycleDates, estimateTauronCostPln, normalizeTauronIngest } from "./tauron";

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
