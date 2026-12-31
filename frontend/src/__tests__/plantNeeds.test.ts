import { describe, expect, it } from "vitest";
import { buildMockAiAdvice } from "../api/mock/ai";
import type { Flower } from "../api/types";
import {
  findPlantSpeciesPreset,
  inferLightLevelFromText,
  PLANT_SPECIES_PRESETS,
  presetToEnvironmentNeeds,
  resolveFlowerEnvironmentNeeds,
} from "../geometry/plantNeeds";

function makeFlower(
  overrides: Partial<Pick<Flower, "name" | "species" | "care_info">> = {},
): Pick<Flower, "name" | "species" | "care_info"> {
  return {
    name: "Mystery Plant",
    species: undefined,
    care_info: null,
    ...overrides,
  };
}

describe("PLANT_SPECIES_PRESETS catalog", () => {
  it("contains at least 20 unique curated presets with valid ranges", () => {
    expect(PLANT_SPECIES_PRESETS.length).toBeGreaterThanOrEqual(20);
    const ids = new Set<string>();
    const lightLevels = new Set<string>();
    for (const preset of PLANT_SPECIES_PRESETS) {
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      lightLevels.add(preset.light_level);
      expect(preset.name_en.trim().length).toBeGreaterThan(0);
      expect(preset.name_de.trim().length).toBeGreaterThan(0);
      expect(preset.temp_min_c).toBeLessThanOrEqual(preset.temp_max_c);
      expect(preset.humidity_min_pct).toBeLessThanOrEqual(preset.humidity_max_pct);
      expect(preset.humidity_min_pct).toBeGreaterThanOrEqual(0);
      expect(preset.humidity_max_pct).toBeLessThanOrEqual(100);
    }
    expect(lightLevels).toEqual(
      new Set(["full_sun", "bright_indirect", "medium_indirect", "low_light"]),
    );
  });

  it("matches presets by ID, botanical name, EN/DE common name, and fuzzy plant names", () => {
    expect(findPlantSpeciesPreset("monstera_deliciosa")?.id).toBe("monstera_deliciosa");
    expect(findPlantSpeciesPreset("Ficus lyrata")?.id).toBe("ficus_lyrata");
    expect(findPlantSpeciesPreset("Fensterblatt")?.id).toBe("monstera_deliciosa");
    expect(findPlantSpeciesPreset("Glücksfeder")?.id).toBe("zamioculcas");
    expect(findPlantSpeciesPreset("Kitchen Basil")?.id).toBe("basil");
    expect(findPlantSpeciesPreset("Living Room Snake Plant")?.id).toBe("sansevieria");
    expect(findPlantSpeciesPreset("Schwertfarn")?.id).toBe("boston_fern");
    expect(findPlantSpeciesPreset("Plant")).toBeNull();
    expect(findPlantSpeciesPreset("Tree")).toBeNull();
    expect(findPlantSpeciesPreset("My Plant")).toBeNull();
    expect(findPlantSpeciesPreset("Unknown Alien Flora")).toBeNull();
    expect(findPlantSpeciesPreset("")).toBeNull();
  });

  it("converts a preset to PlantEnvironmentNeeds cleanly", () => {
    const basil = findPlantSpeciesPreset("basil");
    expect(basil).not.toBeNull();
    expect(presetToEnvironmentNeeds(basil!)).toEqual({
      light_level: "full_sun",
      temp_min_c: basil!.temp_min_c,
      temp_max_c: basil!.temp_max_c,
      humidity_min_pct: basil!.humidity_min_pct,
      humidity_max_pct: basil!.humidity_max_pct,
      source: "species_preset",
      preset_id: "basil",
    });
  });
});

describe("inferLightLevelFromText", () => {
  it("parses English and German light descriptions accurately", () => {
    expect(inferLightLevelFromText("Full sun (6+ hours)")).toBe("full_sun");
    expect(inferLightLevelFromText("Vollsonnig, direkte Sonne")).toBe("full_sun");
    expect(inferLightLevelFromText("Bright indirect light")).toBe("bright_indirect");
    expect(inferLightLevelFromText("Helles, indirektes Licht ohne pralle Sonne")).toBe(
      "bright_indirect",
    );
    expect(inferLightLevelFromText("Bright light, avoid direct sun")).toBe("bright_indirect");
    expect(
      inferLightLevelFromText("Avoid direct sun in summer; no direct sun in the afternoon"),
    ).toBeNull();
    expect(inferLightLevelFromText("Halbschatten, keine direkte Sonne")).toBe("medium_indirect");
    expect(inferLightLevelFromText("Partial shade or medium indirect light")).toBe(
      "medium_indirect",
    );
    expect(inferLightLevelFromText("Low light / shade tolerant")).toBe("low_light");
    expect(inferLightLevelFromText("Schattiger Standort, wenig Licht")).toBe("low_light");
    expect(inferLightLevelFromText("Keep soil moist")).toBeNull();
    expect(inferLightLevelFromText(undefined)).toBeNull();
  });
});

describe("resolveFlowerEnvironmentNeeds", () => {
  it("prioritizes explicit structured care_info over species presets and merges omitted sub-fields", () => {
    const resolved = resolveFlowerEnvironmentNeeds(
      makeFlower({
        name: "Living Room Monstera",
        species: "Monstera deliciosa",
        care_info: {
          summary: "Custom override",
          light_level: "medium_indirect",
          temp_min_c: 20,
          temp_max_c: 25,
          language: "en",
          updated_at: "2026-01-01T00:00:00Z",
          source: "ai",
        },
      }),
    );
    expect(resolved).toEqual({
      light_level: "medium_indirect",
      temp_min_c: 20,
      temp_max_c: 25,
      humidity_min_pct: 50,
      humidity_max_pct: 80,
      source: "care_info",
      preset_id: "monstera_deliciosa",
    });
  });

  it("falls back to curated species presets when care_info is absent", () => {
    const resolved = resolveFlowerEnvironmentNeeds(
      makeFlower({
        name: "My Fig",
        species: "Ficus lyrata",
        care_info: null,
      }),
    );
    expect(resolved?.source).toBe("species_preset");
    expect(resolved?.preset_id).toBe("ficus_lyrata");
    expect(resolved?.light_level).toBe("bright_indirect");
  });

  it("falls back to free-text care_info.light_needs heuristic when species is unrecognized", () => {
    const resolved = resolveFlowerEnvironmentNeeds(
      makeFlower({
        name: "Rare Collector Specimen",
        species: "Welwitschia mirabilis",
        care_info: {
          summary: "Needs gentle light.",
          light_needs: "Medium indirect light",
          language: "en",
          updated_at: "2026-01-01T00:00:00Z",
          source: "manual",
        },
      }),
    );
    expect(resolved).toEqual({
      light_level: "medium_indirect",
      source: "light_text_heuristic",
    });
  });

  it("returns null for completely unrecognized plants without care_info", () => {
    const resolved = resolveFlowerEnvironmentNeeds(
      makeFlower({
        name: "Gift Plant",
        species: undefined,
        care_info: null,
      }),
    );
    expect(resolved).toBeNull();
  });

  it("derives species-specific structured needs in buildMockAiAdvice", () => {
    const basilFlower = {
      id: "f1",
      data_version: 1,
      floor_id: "floor_1",
      room_id: null,
      zone_id: null,
      name: "Kitchen Basil",
      species: "Ocimum basilicum",
      x: 0,
      y: 0,
      z: 0,
      diameter_m: 0.3,
      watering_interval_days: 3,
      due_soon_hours: 24,
      moisture_entity_id: null,
      moisture_low_threshold: null,
      watering_history: [],
      photos: [],
      care_info: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    } satisfies Flower;

    const advice = buildMockAiAdvice(basilFlower, "en");
    expect(advice.light_level).toBe("full_sun");
    expect(advice.temp_min_c).toBe(18);
    expect(advice.temp_max_c).toBe(28);
    expect(advice.humidity_min_pct).toBe(40);
    expect(advice.humidity_max_pct).toBe(65);
  });
});
