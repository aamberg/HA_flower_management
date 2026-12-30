import { describe, expect, it } from "vitest";
import { normalizeLanguage, translate } from "../i18n";
import { de } from "../i18n/de";
import { deBackup } from "../i18n/de/backup";
import { deCare } from "../i18n/de/care";
import { deCore } from "../i18n/de/core";
import { deEditor } from "../i18n/de/editor";
import { deFurniture } from "../i18n/de/furniture";
import { deInspector } from "../i18n/de/inspector";
import { dePlant } from "../i18n/de/plant";
import { deScene3d } from "../i18n/de/scene3d";
import { deSitter } from "../i18n/de/sitter";
import { en } from "../i18n/en";
import { enBackup } from "../i18n/en/backup";
import { enCare } from "../i18n/en/care";
import { enCore } from "../i18n/en/core";
import { enEditor } from "../i18n/en/editor";
import { enFurniture } from "../i18n/en/furniture";
import { enInspector } from "../i18n/en/inspector";
import { enPlant } from "../i18n/en/plant";
import { enScene3d } from "../i18n/en/scene3d";
import { enSitter } from "../i18n/en/sitter";

const EN_DOMAINS: Record<string, Record<string, string>> = {
  core: enCore,
  editor: enEditor,
  furniture: enFurniture,
  inspector: enInspector,
  plant: enPlant,
  scene3d: enScene3d,
  care: enCare,
  backup: enBackup,
  sitter: enSitter,
};

const DE_DOMAINS: Record<string, Record<string, string>> = {
  core: deCore,
  editor: deEditor,
  furniture: deFurniture,
  inspector: deInspector,
  plant: dePlant,
  scene3d: deScene3d,
  care: deCare,
  backup: deBackup,
  sitter: deSitter,
};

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

  it("keeps domain modules disjoint with matching EN/DE key sets", () => {
    const domainNames = Object.keys(EN_DOMAINS).sort();
    expect(Object.keys(DE_DOMAINS).sort()).toEqual(domainNames);

    const seenEn = new Map<string, string>();
    const seenDe = new Map<string, string>();

    for (const domain of domainNames) {
      const enKeys = Object.keys(EN_DOMAINS[domain] ?? {}).sort();
      const deKeys = Object.keys(DE_DOMAINS[domain] ?? {}).sort();
      expect(deKeys).toEqual(enKeys);

      for (const key of enKeys) {
        expect(seenEn.get(key), `Duplicate EN key "${key}" in ${domain}`).toBeUndefined();
        seenEn.set(key, domain);
      }
      for (const key of deKeys) {
        expect(seenDe.get(key), `Duplicate DE key "${key}" in ${domain}`).toBeUndefined();
        seenDe.set(key, domain);
      }
    }

    expect(seenEn.size).toBe(Object.keys(en).length);
    expect(seenDe.size).toBe(Object.keys(de).length);
  });

  it("normalizes locales and interpolates parameters", () => {
    expect(normalizeLanguage("de-DE")).toBe("de");
    expect(normalizeLanguage("en-US")).toBe("en");
    expect(normalizeLanguage(undefined)).toBe("en");
    expect(translate("en", "summary.inHours", { hours: 12 })).toBe("in 12h");
    expect(translate("de", "summary.inHours", { hours: 12 })).toBe("in 12 Std.");
  });
});
