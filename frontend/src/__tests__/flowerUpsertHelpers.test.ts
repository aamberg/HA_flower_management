import { describe, expect, it } from "vitest";
import type { Flower, RoomClimateReadings } from "../api/types";
import { extractFlowerDraftValues } from "../components/plant/flowerDrawerState";
import {
  buildAppearanceUpsertPayload,
  buildFlowerUpsertPayload,
  buildRenameUpsertPayload,
  buildSetupUpsertPayload,
  computeAdaptiveIntervalPreview,
  extractActiveClimate,
  isIncomingNfcScan,
  MAX_DIAMETER_M,
  MAX_ELEVATION_M,
} from "../components/plant/flowerUpsertHelpers";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower-1",
    data_version: 1,
    floor_id: "floor-1",
    room_id: "room-1",
    zone_id: null,
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1.5,
    y: 2.0,
    z: 0.75,
    diameter_m: 0.45,
    height_m: 0.9,
    watering_interval_days: 7,
    adaptive_watering_enabled: false,
    auto_water_detection_enabled: false,
    due_soon_hours: 24,
    moisture_entity_id: "sensor.soil_1",
    moisture_low_threshold: 30,
    care_info: {
      summary: "Bright indirect light",
      source: "ai",
      language: "en",
      suggested_watering_interval_days: 10,
      updated_at: "2026-12-01T10:00:00Z",
    },
    plant_archetype: "broadleaf",
    pot_style: "classic",
    pot_color: "#c76f4a",
    fertilize_interval_days: 14,
    fertilize_winter_pause: true,
    rotate_interval_days: 30,
    pest_quarantine: null,
    photos: [],
    watering_history: [],
    care_history: [],
    created_at: "2026-11-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

describe("flowerUpsertHelpers", () => {
  it("buildFlowerUpsertPayload preserves existing fields and applies overrides", () => {
    const flower = makeFlower({ fertilize_winter_pause: undefined });
    const payload = buildFlowerUpsertPayload(flower, { name: "Renamed" });

    expect(payload.flower_id).toBe("flower-1");
    expect(payload.floor_id).toBe("floor-1");
    expect(payload.name).toBe("Renamed");
    expect(payload.care_info).toEqual(flower.care_info);
    expect(payload.fertilize_winter_pause).toBe(true);
    expect(payload.height_m).toBe(0.9);
  });

  it("buildRenameUpsertPayload rejects blank names and trims species", () => {
    const flower = makeFlower();

    expect(buildRenameUpsertPayload(flower, "   ", "Species")).toBeNull();

    const payload = buildRenameUpsertPayload(flower, "  Ficus  ", "   ");
    expect(payload?.name).toBe("Ficus");
    expect(payload?.species).toBeNull();
    expect(payload?.watering_interval_days).toBe(7);
  });

  it("buildAppearanceUpsertPayload clamps and rounds dimensions while isolating from Setup drafts", () => {
    const flower = makeFlower({
      diameter_m: 0.35,
      height_m: 0.8,
      z: 0.6,
      watering_interval_days: 7,
      due_soon_hours: 18,
      moisture_entity_id: "sensor.soil_1",
      moisture_low_threshold: 30,
      fertilize_interval_days: 14,
      rotate_interval_days: 30,
      plant_archetype: "broadleaf",
      pot_style: "classic",
      pot_color: "#c76f4a",
    });

    const clamped = buildAppearanceUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      diameter: "5.5",
      height: "99",
      z: "40",
      plantArchetype: "orchid",
      potStyle: "cylinder",
      potColor: "#8ea18f",
      // Dirty Setup fields must NOT be persisted by Appearance save
      interval: "99",
      dueSoon: "72",
      moistureEntity: "",
      moistureThreshold: "10",
      nfcTag: "tag-unsaved",
      fertilizeInterval: "60",
      rotateInterval: "5",
      quarantineActive: true,
      quarantineNote: "Unsaved quarantine",
    });

    expect(clamped.diameter_m).toBe(MAX_DIAMETER_M);
    expect(clamped.height_m).toBe(0.8);
    expect(clamped.z).toBe(MAX_ELEVATION_M);
    expect(clamped.plant_archetype).toBe("orchid");
    expect(clamped.pot_style).toBe("cylinder");
    expect(clamped.pot_color).toBe("#8ea18f");
    expect(clamped.watering_interval_days).toBe(7);
    expect(clamped.due_soon_hours).toBe(18);
    expect(clamped.moisture_entity_id).toBe("sensor.soil_1");
    expect(clamped.moisture_low_threshold).toBe(30);
    expect(clamped.nfc_tag_id).toBeUndefined();
    expect(clamped.fertilize_interval_days).toBe(14);
    expect(clamped.rotate_interval_days).toBe(30);
    expect(clamped.pest_quarantine).toBeNull();

    const rounded = buildAppearanceUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      diameter: "0.4567",
      height: "1.2345",
      z: "-1",
      plantArchetype: "",
      potColor: "",
    });
    expect(rounded.diameter_m).toBe(0.457);
    expect(rounded.height_m).toBe(1.235);
    expect(rounded.z).toBe(0.6);
    expect(rounded.plant_archetype).toBeNull();
    expect(rounded.pot_color).toBeNull();

    const fallback = buildAppearanceUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      diameter: "0.01",
      height: "abc",
      z: "abc",
    });
    expect(fallback.diameter_m).toBe(0.35);
    expect(fallback.height_m).toBe(0.8);
    expect(fallback.z).toBe(0.6);
  });

  it("buildSetupUpsertPayload clamps intervals and thresholds while isolating from Appearance drafts", () => {
    const flower = makeFlower({
      diameter_m: 0.4,
      height_m: 0.8,
      z: 0.5,
      due_soon_hours: 18,
      plant_archetype: "broadleaf",
      pot_style: "classic",
      pot_color: "#c76f4a",
    });
    const drafts = {
      ...extractFlowerDraftValues(flower),
      // Dirty Appearance fields must NOT be persisted by Setup save
      diameter: "2.2",
      height: "1.9",
      z: "1.5",
      plantArchetype: "succulent" as const,
      potStyle: "ribbed" as const,
      potColor: "#112233",
      interval: "0",
      dueSoon: "-4",
      moistureThreshold: "150",
      nfcTag: "  tag-abc  ",
      fertilizeInterval: "21",
      rotateInterval: "",
    };

    const payload = buildSetupUpsertPayload(flower, drafts);

    expect(payload.diameter_m).toBe(0.4);
    expect(payload.height_m).toBe(0.8);
    expect(payload.z).toBe(0.5);
    expect(payload.plant_archetype).toBe("broadleaf");
    expect(payload.pot_style).toBe("classic");
    expect(payload.pot_color).toBe("#c76f4a");
    expect(payload.watering_interval_days).toBeNull();
    expect(payload.due_soon_hours).toBe(18);
    expect(payload.moisture_low_threshold).toBe(100);
    expect(payload.nfc_tag_id).toBe("tag-abc");
    expect(payload.fertilize_interval_days).toBe(21);
    expect(payload.rotate_interval_days).toBeNull();

    const fallback = buildSetupUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      dueSoon: "abc",
      interval: "abc",
      moistureThreshold: "",
      nfcTag: "   ",
    });
    expect(fallback.due_soon_hours).toBe(18);
    expect(fallback.watering_interval_days).toBeNull();
    expect(fallback.moisture_low_threshold).toBeNull();
    expect(fallback.nfc_tag_id).toBeNull();
  });

  it("buildSetupUpsertPayload clamps negative moisture threshold to zero", () => {
    const flower = makeFlower();
    const payload = buildSetupUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      moistureThreshold: "-10",
    });
    expect(payload.moisture_low_threshold).toBe(0);
  });

  it("buildSetupUpsertPayload disables auto-water detection without a sensor", () => {
    const flower = makeFlower({
      moisture_entity_id: "sensor.soil_1",
      auto_water_detection_enabled: true,
    });
    const payload = buildSetupUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      moistureEntity: "",
      autoWaterDetection: true,
    });

    expect(payload.moisture_entity_id).toBeNull();
    expect(payload.auto_water_detection_enabled).toBe(false);
  });

  it("buildSetupUpsertPayload preserves quarantine flagged_at when already active", () => {
    const flaggedAt = "2026-12-10T08:00:00Z";
    const flower = makeFlower({
      pest_quarantine: { active: true, note: "Spider mites", flagged_at: flaggedAt },
    });

    const kept = buildSetupUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      quarantineActive: true,
      quarantineNote: "Neem oil round 2",
    });
    expect(kept.pest_quarantine).toEqual({
      active: true,
      note: "Neem oil round 2",
      flagged_at: flaggedAt,
    });

    const cleared = buildSetupUpsertPayload(flower, {
      ...extractFlowerDraftValues(flower),
      quarantineActive: false,
      quarantineNote: "",
    });
    expect(cleared.pest_quarantine).toBeNull();
  });

  it("extractActiveClimate filters unavailable and null readings", () => {
    const climate: RoomClimateReadings = {
      temperature: {
        entity_id: "sensor.t",
        value: 22.5,
        unit: "°C",
        available: true,
      },
      humidity: {
        entity_id: "sensor.h",
        value: null,
        unit: "%",
        available: true,
      },
    };
    const result = extractActiveClimate(climate);
    expect(result.activeTemp?.value).toBe(22.5);
    expect(result.activeHumidity).toBeNull();
    expect(result.hasClimate).toBe(true);

    const unavailable = extractActiveClimate({
      temperature: { entity_id: "sensor.t", value: 21, unit: "°C", available: false },
      humidity: { entity_id: "sensor.h", value: 55, unit: "%", available: false },
    });
    expect(unavailable.activeTemp).toBeNull();
    expect(unavailable.activeHumidity).toBeNull();
    expect(unavailable.hasClimate).toBe(false);
    expect(extractActiveClimate(null).hasClimate).toBe(false);
  });

  it("computeAdaptiveIntervalPreview handles disabled state and normalizes °F climate", () => {
    expect(computeAdaptiveIntervalPreview("7", false, null, undefined)).toBeNull();
    expect(computeAdaptiveIntervalPreview("", true, null, undefined)).toBeNull();
    expect(computeAdaptiveIntervalPreview("0", true, null, undefined)).toBeNull();

    const summerDate = new Date("2026-07-15T12:00:00Z");
    const noClimate = computeAdaptiveIntervalPreview(
      "7",
      true,
      null,
      { latitude: 52.52, longitude: 13.4, time_zone: "UTC", configured: true },
      summerDate,
    );
    expect(noClimate?.base).toBe(7);
    expect(noClimate?.season).toBe("summer");
    expect(noClimate?.climateApplied).toBe(false);

    const hotDryClimate: RoomClimateReadings = {
      temperature: { entity_id: "sensor.t", value: 86, unit: "°F", available: true },
      humidity: { entity_id: "sensor.h", value: 25, unit: "%", available: true },
    };
    const withClimate = computeAdaptiveIntervalPreview(
      "7",
      true,
      hotDryClimate,
      { latitude: 52.52, longitude: 13.4, time_zone: "UTC", configured: true },
      summerDate,
    );
    expect(withClimate?.climateApplied).toBe(true);
    expect(withClimate!.effectiveIntervalDays).toBeLessThan(noClimate!.effectiveIntervalDays);
  });

  it("isIncomingNfcScan requires active listening, non-empty tag_id, and a new timestamp", () => {
    const tag = { tag_id: "tag-1", scanned_at: "2026-12-30T10:00:00Z" };
    expect(isIncomingNfcScan(false, tag, null)).toBe(false);
    expect(isIncomingNfcScan(true, null, null)).toBe(false);
    expect(isIncomingNfcScan(true, { tag_id: "", scanned_at: tag.scanned_at }, null)).toBe(false);
    expect(isIncomingNfcScan(true, tag, tag.scanned_at)).toBe(false);
    expect(isIncomingNfcScan(true, tag, "2026-12-30T09:59:00Z")).toBe(true);
    expect(isIncomingNfcScan(true, tag, null)).toBe(true);
  });
});
