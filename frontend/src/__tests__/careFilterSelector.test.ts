import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildCareFilterOptions, CareFilterSelector } from "../components/care/CareFilterSelector";
import type { CareFilterCounts } from "../components/care/careGrouping";
import { createTranslator } from "../i18n";

const tEn = createTranslator("en");
const tDe = createTranslator("de");

const BASE_COUNTS: CareFilterCounts = {
  all_due: 3,
  overdue: 1,
  due_soon: 2,
  ok: 4,
  snoozed: 1,
  quarantine: 0,
  unknown: 0,
  mass_ai: 9,
};

describe("CareFilterSelector", () => {
  it("orders primary options canonically and omits Quarantine and Unconfigured at 0", () => {
    const groups = buildCareFilterOptions(tEn, BASE_COUNTS);
    expect(groups.primary.map((opt) => opt.id)).toEqual([
      "all_due",
      "overdue",
      "due_soon",
      "ok",
      "snoozed",
    ]);
    expect(groups.massAi).toEqual({
      id: "mass_ai",
      label: "Mass AI Action",
      count: 9,
    });
  });

  it("includes Quarantine and Unconfigured before Mass AI Action when counts > 0", () => {
    const groups = buildCareFilterOptions(tEn, {
      ...BASE_COUNTS,
      quarantine: 2,
      unknown: 3,
    });
    expect(groups.primary.map((opt) => opt.id)).toEqual([
      "all_due",
      "overdue",
      "due_soon",
      "ok",
      "snoozed",
      "quarantine",
      "unknown",
    ]);
    expect(groups.primary[5]?.count).toBe(2);
    expect(groups.primary[6]?.count).toBe(3);
    expect(groups.massAi.id).toBe("mass_ai");
  });

  it("renders trigger pill with EN labels and hides helper text for non-mass_ai filters", () => {
    const html = renderToStaticMarkup(
      createElement(CareFilterSelector, {
        t: tEn,
        value: "all_due",
        counts: BASE_COUNTS,
        onChange: () => {},
      }),
    );
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("All Due");
    expect(html).not.toContain("fm-care-filter-hint");
  });

  it("renders violet Mass AI Action trigger and helper subtitle in EN and DE", () => {
    const htmlEn = renderToStaticMarkup(
      createElement(CareFilterSelector, {
        t: tEn,
        value: "mass_ai",
        counts: BASE_COUNTS,
        onChange: () => {},
      }),
    );
    expect(htmlEn).toContain("is-mass-ai");
    expect(htmlEn).toContain("Mass AI Action");
    expect(htmlEn).toContain(">9<");
    expect(htmlEn).toContain("Select plants to run Flower AI sequentially");

    const htmlDe = renderToStaticMarkup(
      createElement(CareFilterSelector, {
        t: tDe,
        value: "mass_ai",
        counts: BASE_COUNTS,
        onChange: () => {},
      }),
    );
    expect(htmlDe).toContain("Massen-KI-Aktion");
    expect(htmlDe).toContain("Pflanzen auswählen, um Flower AI nacheinander auszuführen");
  });
});
