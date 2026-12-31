import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AiPlantResult, Floor, Flower } from "../api/types";
import { AskAgainPopover } from "../components/ai/AskAgainPopover";
import {
  FlowerAiAccordionItem,
  formatHumidityRange,
  formatTemperatureRange,
  formatWateringTileText,
  getCheckableOverrideFields,
} from "../components/ai/FlowerAiAccordionItem";
import { FlowerAiPopover, resolveFlowerLocationLabel } from "../components/ai/FlowerAiPopover";
import type { FlowerAiItem } from "../components/ai/flowerAiState";
import { createTranslator } from "../i18n";

const tEn = createTranslator("en");
const tDe = createTranslator("de");

const SAMPLE_FLOORS: Floor[] = [
  {
    id: "floor-1",
    name: "Ground Floor",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    vertices: {},
    walls: {},
    rooms: {
      "room-1": {
        id: "room-1",
        name: "Living Room",
        vertex_ids: [],
        wall_ids: [],
      },
    },
    zones: {
      "zone-1": {
        id: "zone-1",
        name: "South Window",
        points: [],
      },
    },
  },
];

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower-1",
    data_version: 1,
    floor_id: "floor-1",
    room_id: "room-1",
    zone_id: null,
    name: "Monstera Deliciosa",
    species: "Monstera deliciosa",
    x: 1,
    y: 2,
    z: 0,
    diameter_m: 0.35,
    plant_archetype: "broadleaf",
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [
      {
        id: "photo-1",
        timestamp: "2026-01-01T00:00:00Z",
        filename: "p1.webp",
        thumb_filename: "p1_t.webp",
      },
    ],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
    ...overrides,
  };
}

const FULL_RESULT: AiPlantResult = {
  suggested_name: "Swiss Cheese Plant",
  identified_species: "Monstera adansonii",
  care_summary: "Bright indirect light near an east or south window.",
  light_needs: "Bright indirect light",
  light_level: "bright_indirect",
  temp_min_c: 18,
  temp_max_c: 27,
  humidity_min_pct: 50,
  humidity_max_pct: 70,
  watering_notes: "Drain excess",
  soil_needs: "Well-draining indoor potting mix",
  suggested_watering_interval_days: 7,
  suggested_archetype: "trailing",
  photo_health_assessment: "Leaves look healthy and vibrant.",
  analyzed_photo_id: "photo-1",
};

describe("Flower AI display helpers", () => {
  it("resolves zone before room before fallback label", () => {
    expect(
      resolveFlowerLocationLabel(
        makeFlower({ zone_id: "zone-1", room_id: "room-1" }),
        SAMPLE_FLOORS,
        "Unassigned",
      ),
    ).toBe("South Window");
    expect(
      resolveFlowerLocationLabel(
        makeFlower({ zone_id: null, room_id: "room-1" }),
        SAMPLE_FLOORS,
        "Unassigned",
      ),
    ).toBe("Living Room");
    expect(
      resolveFlowerLocationLabel(
        makeFlower({ zone_id: null, room_id: null }),
        SAMPLE_FLOORS,
        "Unassigned",
      ),
    ).toBe("Unassigned");
  });

  it("formats temperature, humidity, and watering tiles cleanly", () => {
    expect(formatTemperatureRange({ temp_min_c: 18, temp_max_c: 27 })).toBe("18–27 °C");
    expect(formatTemperatureRange({ temp_min_c: 18 })).toBe("≥ 18 °C");
    expect(formatTemperatureRange({ temp_max_c: 27 })).toBe("≤ 27 °C");
    expect(formatTemperatureRange({})).toBeNull();

    expect(formatHumidityRange({ humidity_min_pct: 50, humidity_max_pct: 70 })).toBe("50–70%");
    expect(formatHumidityRange({ humidity_min_pct: 40 })).toBe("≥ 40%");
    expect(formatHumidityRange({ humidity_max_pct: 80 })).toBe("≤ 80%");
    expect(formatHumidityRange({})).toBeNull();

    expect(
      formatWateringTileText(
        { suggested_watering_interval_days: 7, watering_notes: "Drain excess" },
        tEn,
      ),
    ).toBe("Every 7 days · Drain excess");
    expect(formatWateringTileText({ suggested_watering_interval_days: 5 }, tDe)).toBe(
      "Alle 5 Tage",
    );
    expect(formatWateringTileText({}, tEn)).toBeNull();
  });

  it("returns only valid override fields with current → suggested diffs when replacing", () => {
    const fields = getCheckableOverrideFields(makeFlower(), FULL_RESULT, tEn);
    expect(fields).toEqual([
      {
        field: "species",
        label: "Identified species",
        currentValue: "Monstera deliciosa",
        suggestedValue: "Monstera adansonii",
      },
      {
        field: "name",
        label: "Suggested name",
        currentValue: "Monstera Deliciosa",
        suggestedValue: "Swiss Cheese Plant",
      },
      {
        field: "wateringIntervalDays",
        label: "Watering interval",
        currentValue: undefined,
        suggestedValue: "Every 7 days",
        unchanged: true,
      },
      {
        field: "plantArchetype",
        label: "3D plant shape",
        currentValue: "Broadleaf",
        suggestedValue: "Trailing",
      },
    ]);

    expect(getCheckableOverrideFields(makeFlower(), { care_summary: "Basic care." }, tEn)).toEqual(
      [],
    );
  });
});

describe("FlowerAiAccordionItem rendering", () => {
  const noop = () => {};

  it("renders collapsed queued and analyzing rows with disabled chevron and no cancel/skip button", () => {
    const flower = makeFlower();
    const queuedItem: FlowerAiItem = {
      flowerId: flower.id,
      expanded: false,
      phase: { status: "queued" },
    };
    const analyzingItem: FlowerAiItem = {
      flowerId: flower.id,
      expanded: false,
      phase: { status: "analyzing", requestId: 1 },
    };

    for (const item of [queuedItem, analyzingItem]) {
      const html = renderToStaticMarkup(
        createElement(FlowerAiAccordionItem, {
          item,
          flower,
          locationLabel: "Living Room",
          saving: false,
          saveError: null,
          t: tEn,
          onToggleExpanded: noop,
          onToggleField: noop,
          onOpenAskAgain: noop,
          onCancel: noop,
          onSave: noop,
        }),
      );
      expect(html).toContain('disabled=""');
      expect(html).toContain("fm-ai-chevron-disabled");
      expect(html).not.toContain(">Cancel<");
      expect(html).not.toContain(">Save<");
      expect(html).not.toContain(">Ask again<");
    }
  });

  it("renders expanded finished row with override checkboxes, care tiles, soil, and photo health note", () => {
    const flower = makeFlower();
    const finishedItem: FlowerAiItem = {
      flowerId: flower.id,
      expanded: true,
      phase: {
        status: "finished",
        result: FULL_RESULT,
        selection: {
          name: false,
          species: true,
          wateringIntervalDays: false,
          plantArchetype: false,
        },
      },
    };
    const html = renderToStaticMarkup(
      createElement(FlowerAiAccordionItem, {
        item: finishedItem,
        flower,
        locationLabel: "Living Room",
        thumbUrl: "blob:thumb-1",
        saving: false,
        saveError: null,
        t: tEn,
        onToggleExpanded: noop,
        onToggleField: noop,
        onOpenAskAgain: noop,
        onCancel: noop,
        onSave: noop,
      }),
    );

    expect(html).toContain("Ready to review");
    expect(html).toContain("Monstera deliciosa →");
    expect(html).toContain("Swiss Cheese Plant");
    expect(html).toContain("Bright indirect light");
    expect(html).toContain("Every 7 days · Drain excess");
    expect(html).toContain("18–27 °C");
    expect(html).toContain("50–70%");
    expect(html).toContain("Well-draining indoor potting mix");
    expect(html).toContain("Photo health note");
    expect(html).toContain("Leaves look healthy and vibrant.");
    expect(html).toContain("(Unchanged)");
    expect(html).toContain("Ask again");
    expect(html).toContain("Cancel");
    expect(html).toContain(">Save<");
    // Header button must not override accessible name with aria-label (screen readers need location & status)
    expect(html).not.toContain('aria-label="Monstera Deliciosa —');
  });

  it("hides absent optional tiles and omits photo health note without analyzed_photo_id", () => {
    const flower = makeFlower({ photos: [] });
    const minimalItem: FlowerAiItem = {
      flowerId: flower.id,
      expanded: true,
      phase: {
        status: "finished",
        result: {
          care_summary: "Keep in mild indirect light.",
          photo_health_assessment: "Should be hidden without analyzed_photo_id",
        },
        selection: {
          name: false,
          species: false,
          wateringIntervalDays: false,
          plantArchetype: false,
        },
      },
    };
    const html = renderToStaticMarkup(
      createElement(FlowerAiAccordionItem, {
        item: minimalItem,
        flower,
        locationLabel: "Living Room",
        saving: false,
        saveError: null,
        t: tEn,
        onToggleExpanded: noop,
        onToggleField: noop,
        onOpenAskAgain: noop,
        onCancel: noop,
        onSave: noop,
      }),
    );

    expect(html).toContain("Keep in mild indirect light.");
    expect(html).not.toContain("fm-ai-override-grid");
    expect(html).not.toContain("fm-ai-tiles-grid");
    expect(html).not.toContain("Photo health note");
    expect(html).not.toContain("Should be hidden without analyzed_photo_id");
  });

  it("hides Save button on expanded error items and shows inline error message", () => {
    const flower = makeFlower();
    const errorItem: FlowerAiItem = {
      flowerId: flower.id,
      expanded: true,
      phase: { status: "error", message: "Provider timeout" },
    };
    const html = renderToStaticMarkup(
      createElement(FlowerAiAccordionItem, {
        item: errorItem,
        flower,
        locationLabel: "Living Room",
        saving: false,
        saveError: null,
        t: tDe,
        onToggleExpanded: noop,
        onToggleField: noop,
        onOpenAskAgain: noop,
        onCancel: noop,
        onSave: noop,
      }),
    );

    expect(html).toContain("Fehlgeschlagen");
    expect(html).toContain("Analyse fehlgeschlagen");
    expect(html).toContain("Provider timeout");
    expect(html).toContain("Erneut fragen");
    expect(html).toContain("Abbrechen");
    expect(html).not.toContain("fm-ai-btn-save");
  });
});

describe("AskAgainPopover & FlowerAiPopover rendering", () => {
  it("renders AskAgainPopover photo note only when plant has a photo", () => {
    const withPhoto = renderToStaticMarkup(
      createElement(AskAgainPopover, {
        flower: makeFlower(),
        initialHintName: "Corner Monstera",
        t: tEn,
        onCancel: () => {},
        onSubmit: () => {},
      }),
    );
    expect(withPhoto).toContain("Ask again — Monstera Deliciosa");
    expect(withPhoto).toContain("Corner Monstera");
    expect(withPhoto).toContain("The current photo will still be included.");

    const withoutPhoto = renderToStaticMarkup(
      createElement(AskAgainPopover, {
        flower: makeFlower({ photos: [] }),
        t: tDe,
        onCancel: () => {},
        onSubmit: () => {},
      }),
    );
    expect(withoutPhoto).toContain("Erneut fragen — Monstera Deliciosa");
    expect(withoutPhoto).not.toContain("Das aktuelle Foto wird weiterhin einbezogen.");
  });

  it("renders FlowerAiPopover header with live initial progress counts", () => {
    const f1 = makeFlower({ id: "f1", name: "Monstera" });
    const f2 = makeFlower({ id: "f2", name: "Peace Lily" });
    const html = renderToStaticMarkup(
      createElement(FlowerAiPopover, {
        flowerIds: ["f1", "f2"],
        source: "care",
        flowers: { f1, f2 },
        floors: SAMPLE_FLOORS,
        language: "en",
        t: tEn,
        onAskAi: () => new Promise<AiPlantResult>(() => {}),
        onApplyAiResult: () => Promise.resolve(),
        getPhotoUrl: () => Promise.resolve(""),
        onClose: () => {},
      }),
    );

    expect(html).toContain("Flower AI");
    expect(html).toContain("0 of 2 analyzed · Changes are only saved when you click Save");
    expect(html).toContain("Monstera");
    expect(html).toContain("Peace Lily");
    expect(html).not.toContain("backdrop-filter");
  });
});
