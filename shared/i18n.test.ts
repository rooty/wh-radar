import { describe, expect, it } from "vitest";
import { normalizeLang } from "./i18n";

describe("normalizeLang", () => {
  it.each([
    ["ru", "ru"],
    ["en-US", "en"],
    ["uk_UA", "uk"],
    ["PL", "pl"],
    ["de", "ru"],
    ["", "ru"],
    [undefined, "ru"],
    [null, "ru"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeLang(input)).toBe(expected);
  });
});
