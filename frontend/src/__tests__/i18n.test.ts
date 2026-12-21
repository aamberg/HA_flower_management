import { describe, expect, it } from "vitest";
import { de } from "../i18n/de";
import { en } from "../i18n/en";
import { normalizeLanguage, translate } from "../i18n";

describe("i18n dictionaries", () => {
  it("keeps en and de key sets strictly identical and non-empty", () => {
    const enKeys = Object.keys(en).sort();
    const deKeys = Object.keys(de).sort();
    expect(deKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(en[key as keyof typeof en].trim().length).toBeGreaterThan(0);
      expect(de[key as keyof typeof de].trim().length).toBeGreaterThan(0);
    }
  });

  it("normalizes locales and interpolates parameters", () => {
    expect(normalizeLanguage("de-DE")).toBe("de");
    expect(normalizeLanguage("en-US")).toBe("en");
    expect(normalizeLanguage(undefined)).toBe("en");
    expect(translate("en", "summary.inHours", { hours: 12 })).toBe("in 12h");
    expect(translate("de", "summary.inHours", { hours: 12 })).toBe(
      "in 12 Std.",
    );
  });
});
