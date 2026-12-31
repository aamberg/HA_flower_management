import { describe, expect, it } from "vitest";
import { MockApiClient } from "../api/MockApiClient";
import { normalizeHexColor } from "../api/status";
import type { Flower } from "../api/types";
import { PLANT_ARCHETYPES, POT_STYLES } from "../api/types";
import { POT_COLOR_PRESETS } from "../components/editor/ColorPickerField";
import {
  AI_DRAFT_FIELDS,
  APPEARANCE_DRAFT_FIELDS,
  commitSavedDraftFields,
  createFlowerDraftState,
  RENAME_DRAFT_FIELDS,
  resetDraftFieldsFromFlower,
  resolveAutoWaterDetectionPayload,
  resolveDrawerEscapeAction,
  SETUP_DRAFT_FIELDS,
  setDraftFieldValue,
  syncFlowerDraftState,
} from "../components/plant/flowerDrawerState";
import {
  getArchetypeLabelKey,
  getDefaultPotColorHex,
  getPotStyleLabelKey,
} from "../components/plant/PlantAppearancePicker";
import { createTranslator } from "../i18n";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower-a",
    data_version: 1,
    floor_id: "floor-1",
    room_id: "room-1",
    zone_id: null,
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1,
    y: 2,
    z: 0,
    diameter_m: 0.35,
    height_m: 0.8,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: "sensor.monstera_moisture",
    moisture_low_threshold: 30,
    watering_history: [],
    photos: [],
    care_info: null,
    nfc_tag_id: "tag-a",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
    ...overrides,
  };
}

describe("FlowerDetailsDrawer draft state", () => {
  it("preserves unsaved Setup and Rename drafts across background WS object-reference pushes", () => {
    const flower = makeFlower();
    let state = createFlowerDraftState(flower);
    state = setDraftFieldValue(state, "name", "Living Room Monstera");
    state = setDraftFieldValue(state, "interval", "10");
    state = setDraftFieldValue(state, "nfcTag", "tag-new");

    // Simulate WS state push: brand new Flower object with identical id & updated_at
    const wsClone = makeFlower();
    const synced = syncFlowerDraftState(state, wsClone);

    expect(synced).toBe(state);
    expect(synced.values.name).toBe("Living Room Monstera");
    expect(synced.values.interval).toBe("10");
    expect(synced.values.nfcTag).toBe("tag-new");
  });

  it("preserves dirty fields while refreshing clean fields when updated_at advances", () => {
    const flower = makeFlower();
    let state = createFlowerDraftState(flower);
    state = setDraftFieldValue(state, "interval", "12");

    // Server updates due_soon_hours and updated_at while user is editing interval
    const serverUpdated = makeFlower({
      due_soon_hours: 48,
      updated_at: "2026-01-01T10:05:00Z",
    });
    const synced = syncFlowerDraftState(state, serverUpdated);

    expect(synced.values.interval).toBe("12");
    expect(synced.values.dueSoon).toBe("48");
    expect(synced.updatedAt).toBe("2026-01-01T10:05:00Z");
  });

  it("resets all drafts and dirty flags when switching to another flower", () => {
    const flowerA = makeFlower({ id: "flower-a", name: "Monstera" });
    let state = createFlowerDraftState(flowerA);
    state = setDraftFieldValue(state, "name", "Edited A");
    state = setDraftFieldValue(state, "nfcTag", "unsaved-tag");

    const flowerB = makeFlower({
      id: "flower-b",
      name: "Ficus",
      watering_interval_days: 5,
      nfc_tag_id: "tag-b",
    });
    const switched = syncFlowerDraftState(state, flowerB);

    expect(switched.flowerId).toBe("flower-b");
    expect(switched.values.name).toBe("Ficus");
    expect(switched.values.interval).toBe("5");
    expect(switched.values.nfcTag).toBe("tag-b");
    expect(switched.dirtyFields.size).toBe(0);
  });

  it("commits saved Setup fields without wiping dirty Rename drafts, and cancels Rename without wiping Setup drafts", () => {
    const flower = makeFlower();
    let state = createFlowerDraftState(flower);
    state = setDraftFieldValue(state, "name", "Draft Name");
    state = setDraftFieldValue(state, "interval", "14");

    const savedSetup = makeFlower({
      watering_interval_days: 14,
      updated_at: "2026-01-01T11:00:00Z",
    });
    const afterSetupSave = commitSavedDraftFields(state, savedSetup, SETUP_DRAFT_FIELDS);
    expect(afterSetupSave.values.interval).toBe("14");
    expect(afterSetupSave.dirtyFields.has("interval")).toBe(false);
    expect(afterSetupSave.values.name).toBe("Draft Name");
    expect(afterSetupSave.dirtyFields.has("name")).toBe(true);

    // Now edit nfcTag and cancel inline rename
    const withNfcEdit = setDraftFieldValue(afterSetupSave, "nfcTag", "tag-pending");
    const afterCancelRename = resetDraftFieldsFromFlower(
      withNfcEdit,
      savedSetup,
      RENAME_DRAFT_FIELDS,
    );
    expect(afterCancelRename.values.name).toBe("Monstera");
    expect(afterCancelRename.dirtyFields.has("name")).toBe(false);
    expect(afterCancelRename.values.nfcTag).toBe("tag-pending");
    expect(afterCancelRename.dirtyFields.has("nfcTag")).toBe(true);
  });

  it("resets only AI-owned draft fields on FlowerAiPopover save while preserving unrelated dirty Setup edits", () => {
    const flower = makeFlower({
      name: "Unknown Plant",
      species: undefined,
      watering_interval_days: 7,
      plant_archetype: "broadleaf",
    });
    let state = createFlowerDraftState(flower);
    state = setDraftFieldValue(state, "name", "Stale Name Draft");
    state = setDraftFieldValue(state, "species", "Stale Species Draft");
    state = setDraftFieldValue(state, "interval", "14");
    state = setDraftFieldValue(state, "plantArchetype", "orchid");
    // Unrelated Setup edits that must survive AI refresh
    state = setDraftFieldValue(state, "nfcTag", "tag-unsaved");
    state = setDraftFieldValue(state, "potColor", "#8ea18f");
    state = setDraftFieldValue(state, "moistureThreshold", "22");

    const aiSaved = makeFlower({
      name: "Swiss Cheese Plant",
      species: "Monstera deliciosa",
      watering_interval_days: 9,
      plant_archetype: "trailing",
      updated_at: "2026-01-01T12:30:00Z",
    });
    const synced = syncFlowerDraftState(state, aiSaved);
    const refreshed = resetDraftFieldsFromFlower(synced, aiSaved, AI_DRAFT_FIELDS);

    expect(refreshed.values.name).toBe("Swiss Cheese Plant");
    expect(refreshed.values.species).toBe("Monstera deliciosa");
    expect(refreshed.values.interval).toBe("9");
    expect(refreshed.values.plantArchetype).toBe("trailing");
    expect(refreshed.dirtyFields.has("name")).toBe(false);
    expect(refreshed.dirtyFields.has("species")).toBe(false);
    expect(refreshed.dirtyFields.has("interval")).toBe(false);
    expect(refreshed.dirtyFields.has("plantArchetype")).toBe(false);

    expect(refreshed.values.nfcTag).toBe("tag-unsaved");
    expect(refreshed.values.potColor).toBe("#8ea18f");
    expect(refreshed.values.moistureThreshold).toBe("22");
    expect(refreshed.dirtyFields.has("nfcTag")).toBe(true);
    expect(refreshed.dirtyFields.has("potColor")).toBe(true);
    expect(refreshed.dirtyFields.has("moistureThreshold")).toBe(true);
  });

  it("tracks autoWaterDetection in Setup drafts and persists it via upsertFlower only when a moisture sensor is linked", async () => {
    expect(resolveAutoWaterDetectionPayload("", true)).toBe(false);
    expect(resolveAutoWaterDetectionPayload("   ", true)).toBe(false);
    expect(resolveAutoWaterDetectionPayload("sensor.soil_1", true)).toBe(true);
    expect(resolveAutoWaterDetectionPayload("sensor.soil_1", false)).toBe(false);

    const flower = makeFlower({ auto_water_detection_enabled: false });
    let state = createFlowerDraftState(flower);
    expect(state.values.autoWaterDetection).toBe(false);

    state = setDraftFieldValue(state, "autoWaterDetection", true);
    expect(state.dirtyFields.has("autoWaterDetection")).toBe(true);

    const saved = makeFlower({
      auto_water_detection_enabled: true,
      updated_at: "2026-01-01T12:00:00Z",
    });
    const committed = commitSavedDraftFields(state, saved, SETUP_DRAFT_FIELDS);
    expect(committed.values.autoWaterDetection).toBe(true);
    expect(committed.dirtyFields.has("autoWaterDetection")).toBe(false);

    const client = new MockApiClient();
    const initial = await client.getState();
    const monstera = initial.data.flowers.flower_monstera!;
    expect(monstera.auto_water_detection_enabled).toBe(true);

    const updated = await client.upsertFlower({
      flower_id: monstera.id,
      floor_id: monstera.floor_id,
      name: monstera.name,
      x: monstera.x,
      y: monstera.y,
      diameter_m: monstera.diameter_m,
      moisture_entity_id: monstera.moisture_entity_id,
      auto_water_detection_enabled: false,
    });
    expect(updated.flower.auto_water_detection_enabled).toBe(false);
    expect(updated.data.flowers[monstera.id]?.auto_water_detection_enabled).toBe(false);
  });
});

describe("FlowerDetailsDrawer Escape precedence", () => {
  it("prioritizes lightbox -> snoozeMenu -> editingName -> drawer", () => {
    expect(
      resolveDrawerEscapeAction({
        heroLightboxOpen: true,
        snoozeMenuOpen: true,
        editingName: true,
      }),
    ).toBe("ignore_lightbox");

    expect(
      resolveDrawerEscapeAction({
        heroLightboxOpen: false,
        snoozeMenuOpen: true,
        editingName: true,
      }),
    ).toBe("close_snooze_menu");

    expect(
      resolveDrawerEscapeAction({
        heroLightboxOpen: false,
        snoozeMenuOpen: false,
        editingName: true,
      }),
    ).toBe("cancel_rename");

    expect(
      resolveDrawerEscapeAction({
        heroLightboxOpen: false,
        snoozeMenuOpen: false,
        editingName: false,
      }),
    ).toBe("close_drawer");
  });
});

describe("Plant appearance draft state and i18n", () => {
  it("extracts, preserves dirty appearance edits during WS sync, and commits saved values", () => {
    const base = makeFlower({
      plant_archetype: undefined,
      pot_style: undefined,
      pot_color: undefined,
    });
    let state = createFlowerDraftState(base);
    expect(state.values.plantArchetype).toBe("");
    expect(state.values.potStyle).toBe("classic");
    expect(state.values.potColor).toBe("");

    // User edits both Appearance and Setup tabs
    state = setDraftFieldValue(state, "plantArchetype", "palm_fern");
    state = setDraftFieldValue(state, "potStyle", "raised_stand");
    state = setDraftFieldValue(state, "potColor", "#8ea18f");
    state = setDraftFieldValue(state, "z", "0.90");
    state = setDraftFieldValue(state, "interval", "12");
    state = setDraftFieldValue(state, "nfcTag", "tag-unsaved");

    // Incoming WS push updates updated_at and species without clobbering dirty appearance or setup edits
    const wsPushed = makeFlower({
      species: "Chamaedorea elegans",
      plant_archetype: "broadleaf",
      pot_style: "cylinder",
      pot_color: "#c76f4a",
      z: 0,
      updated_at: "2026-01-01T11:00:00Z",
    });
    const synced = syncFlowerDraftState(state, wsPushed);
    expect(synced.values.species).toBe("Chamaedorea elegans");
    expect(synced.values.plantArchetype).toBe("palm_fern");
    expect(synced.values.potStyle).toBe("raised_stand");
    expect(synced.values.potColor).toBe("#8ea18f");
    expect(synced.values.z).toBe("0.90");
    expect(synced.values.interval).toBe("12");
    expect(synced.values.nfcTag).toBe("tag-unsaved");

    // Saving Appearance commits only APPEARANCE_DRAFT_FIELDS and keeps dirty Setup edits
    const savedAppearance = makeFlower({
      plant_archetype: "palm_fern",
      pot_style: "raised_stand",
      pot_color: "#8ea18f",
      z: 0.9,
      updated_at: "2026-01-01T11:05:00Z",
    });
    const afterAppearance = commitSavedDraftFields(
      synced,
      savedAppearance,
      APPEARANCE_DRAFT_FIELDS,
    );
    expect(afterAppearance.values.plantArchetype).toBe("palm_fern");
    expect(afterAppearance.values.potStyle).toBe("raised_stand");
    expect(afterAppearance.values.potColor).toBe("#8ea18f");
    expect(afterAppearance.values.z).toBe("0.90");
    expect(afterAppearance.dirtyFields.has("plantArchetype")).toBe(false);
    expect(afterAppearance.dirtyFields.has("potStyle")).toBe(false);
    expect(afterAppearance.dirtyFields.has("potColor")).toBe(false);
    expect(afterAppearance.dirtyFields.has("z")).toBe(false);
    expect(afterAppearance.values.interval).toBe("12");
    expect(afterAppearance.values.nfcTag).toBe("tag-unsaved");
    expect(afterAppearance.dirtyFields.has("interval")).toBe(true);
    expect(afterAppearance.dirtyFields.has("nfcTag")).toBe(true);

    // Editing Appearance again and saving Setup keeps dirty Appearance edits
    const withDiameterDraft = setDraftFieldValue(afterAppearance, "diameter", "0.60");
    const savedSetup = makeFlower({
      plant_archetype: "palm_fern",
      pot_style: "raised_stand",
      pot_color: "#8ea18f",
      z: 0.9,
      watering_interval_days: 12,
      nfc_tag_id: "tag-unsaved",
      updated_at: "2026-01-01T11:06:00Z",
    });
    const afterSetup = commitSavedDraftFields(withDiameterDraft, savedSetup, SETUP_DRAFT_FIELDS);
    expect(afterSetup.dirtyFields.has("interval")).toBe(false);
    expect(afterSetup.dirtyFields.has("nfcTag")).toBe(false);
    expect(afterSetup.values.diameter).toBe("0.60");
    expect(afterSetup.dirtyFields.has("diameter")).toBe(true);
  });

  it("provides valid EN/DE labels for all archetypes, pot styles, and pot color presets", () => {
    const tEn = createTranslator("en");
    const tDe = createTranslator("de");

    for (const archetype of PLANT_ARCHETYPES) {
      const key = getArchetypeLabelKey(archetype);
      expect(tEn(key).length).toBeGreaterThan(0);
      expect(tDe(key).length).toBeGreaterThan(0);
    }

    for (const potStyle of POT_STYLES) {
      const key = getPotStyleLabelKey(potStyle);
      expect(tEn(key).length).toBeGreaterThan(0);
      expect(tDe(key).length).toBeGreaterThan(0);
    }

    expect(POT_COLOR_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of POT_COLOR_PRESETS) {
      expect(normalizeHexColor(preset.hex)).toBe(preset.hex);
    }

    const fallbackHex = getDefaultPotColorHex("flower-a");
    expect(normalizeHexColor(fallbackHex)).toBe(fallbackHex);
  });
});
