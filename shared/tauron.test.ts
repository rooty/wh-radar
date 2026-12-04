import { describe, expect, it } from "vitest";
import { normalizeTauronIngest } from "./tauron";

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
