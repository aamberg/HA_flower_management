import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ComputedFlowerStatus, Flower } from "../api/types";
import { CareLifecycleCard } from "../components/plant/CareLifecycleCard";
import {
  buildPestQuarantinePayload,
  formatCareTaskStatusLabel,
  mergeCareLogEntries,
  parseOptionalCareInterval,
} from "../components/plant/careLifecycleHelpers";
import { CareLifecycleSetupSection } from "../components/plant/CareLifecycleSetupSection";
import { CareLogSection } from "../components/plant/CareLogSection";
import {
  commitSavedDraftFields,
  createFlowerDraftState,
  resolveDrawerEscapeAction,
  SETUP_DRAFT_FIELDS,
  setDraftFieldValue,
} from "../components/plant/flowerDrawerState";
import { QuarantineBanner } from "../components/plant/QuarantineBanner";
import { createTranslator } from "../i18n";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower_test",
    data_version: 1,
    floor_id: "floor_1",
    room_id: "room_1",
    zone_id: null,
    name: "Monstera",
    x: 1,
    y: 1,
    z: 0,
    diameter_m: 0.4,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    care_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T10:00:00.000Z",
    ...overrides,
  };
}

function makeStatus(overrides: Partial<ComputedFlowerStatus> = {}): ComputedFlowerStatus {
  return {
    state: "ok",
    reason: "schedule",
    last_watered_at: "2026-06-01T10:00:00.000Z",
    next_water_at: "2026-06-08T10:00:00.000Z",
    hours_until_water: 120,
    moisture_value: null,
    is_snoozed: false,
    snoozed_until: null,
    fertilize_status: { state: "unconfigured", last_at: null, next_at: null, hours_until: null },
    rotate_status: { state: "unconfigured", last_at: null, next_at: null, hours_until: null },
    is_quarantined: false,
    quarantine_note: null,
    ...overrides,
  };
}

describe("careLifecycleHelpers", () => {
  it("merges watering and care history newest-first with deterministic tie-breaking", () => {
    const merged = mergeCareLogEntries(
      [
        { id: "w1", timestamp: "2026-06-01T10:00:00.000Z", source: "manual" },
        { id: "w2", timestamp: "2026-06-03T10:00:00.000Z", source: "auto", note: "Sensor jump" },
      ],
      [
        { id: "c1", type: "fertilize", timestamp: "2026-06-02T10:00:00.000Z", note: "Half dose" },
        { id: "c2", type: "rotate", timestamp: "2026-06-03T10:00:00.000Z" },
      ],
    );

    expect(merged.map((e) => `${e.kind}:${e.id}`)).toEqual([
      "water:w2",
      "care:c2",
      "care:c1",
      "water:w1",
    ]);
  });

  it("formats task status labels including paused winter, overdue, due soon, and ok", () => {
    const t = createTranslator("en");

    expect(
      formatCareTaskStatusLabel(
        t,
        { state: "paused_winter", last_at: null, next_at: null, hours_until: null },
        14,
      ),
    ).toBe("Paused (Winter)");
    expect(
      formatCareTaskStatusLabel(
        t,
        { state: "unconfigured", last_at: null, next_at: null, hours_until: null },
        14,
      ),
    ).toBe("Not logged yet");
    expect(
      formatCareTaskStatusLabel(
        t,
        { state: "unconfigured", last_at: null, next_at: null, hours_until: null },
        null,
      ),
    ).toBe("Not scheduled");
    expect(
      formatCareTaskStatusLabel(
        t,
        { state: "overdue", last_at: null, next_at: null, hours_until: -50 },
        14,
      ),
    ).toBe("Overdue 2d");
    expect(
      formatCareTaskStatusLabel(
        t,
        { state: "due_soon", last_at: null, next_at: null, hours_until: 12 },
        7,
      ),
    ).toBe("Due in 12h");
    expect(
      formatCareTaskStatusLabel(
        t,
        { state: "ok", last_at: null, next_at: null, hours_until: 72 },
        7,
      ),
    ).toBe("In 3d");
  });

  it("parses optional care intervals clamped to [1, 365] and builds quarantine payloads", () => {
    expect(parseOptionalCareInterval("")).toBeNull();
    expect(parseOptionalCareInterval("   ")).toBeNull();
    expect(parseOptionalCareInterval("0")).toBeNull();
    expect(parseOptionalCareInterval("-4")).toBeNull();
    expect(parseOptionalCareInterval("14")).toBe(14);
    expect(parseOptionalCareInterval("500")).toBe(365);

    expect(buildPestQuarantinePayload(false, "Mites", "2026-01-01T00:00:00Z")).toBeNull();
    expect(buildPestQuarantinePayload(true, "  Spider mites  ", "2026-01-01T00:00:00Z")).toEqual({
      active: true,
      note: "Spider mites",
      flagged_at: "2026-01-01T00:00:00Z",
    });
    expect(buildPestQuarantinePayload(true, "   ")).toEqual({ active: true });
  });
});

describe("Care lifecycle drawer components (SSR)", () => {
  it("renders QuarantineBanner with note and quick actions in EN and DE", () => {
    const htmlEn = renderToStaticMarkup(
      createElement(QuarantineBanner, {
        t: createTranslator("en"),
        flowerId: "flower_1",
        note: "Suspected fungus gnats",
        onLogTreatment: vi.fn(),
        onClearQuarantine: vi.fn(),
      }),
    );
    expect(htmlEn).toContain("Quarantine");
    expect(htmlEn).toContain("Suspected fungus gnats");
    expect(htmlEn).toContain("Log treatment");
    expect(htmlEn).toContain("Clear quarantine");

    const htmlDe = renderToStaticMarkup(
      createElement(QuarantineBanner, {
        t: createTranslator("de"),
        flowerId: "flower_1",
        note: "Trauermücken",
        onLogTreatment: vi.fn(),
        onClearQuarantine: vi.fn(),
      }),
    );
    expect(htmlDe).toContain("Quarantäne");
    expect(htmlDe).toContain("Behandlung erfassen");
    expect(htmlDe).toContain("Quarantäne aufheben");
  });

  it("renders CareLifecycleCard with Paused (Winter) badge, quick buttons, and inline care note form", () => {
    const flower = makeFlower({
      fertilize_interval_days: 14,
      fertilize_winter_pause: true,
      rotate_interval_days: 7,
    });
    const status = makeStatus({
      fertilize_status: {
        state: "paused_winter",
        last_at: "2025-11-10T10:00:00.000Z",
        next_at: null,
        hours_until: null,
      },
      rotate_status: {
        state: "overdue",
        last_at: "2026-01-01T10:00:00.000Z",
        next_at: "2026-01-08T10:00:00.000Z",
        hours_until: -24,
      },
    });

    const html = renderToStaticMarkup(
      createElement(CareLifecycleCard, {
        t: createTranslator("en"),
        language: "en",
        flower,
        status,
        noteFormOpen: true,
        onNoteFormOpenChange: vi.fn(),
        onLogCareEvent: vi.fn(),
      }),
    );

    expect(html).toContain("Paused (Winter)");
    expect(html).toContain("Every 14d");
    expect(html).toContain("Every 7d");
    expect(html).toContain("quick-log-fertilize-btn");
    expect(html).toContain("quick-log-rotate-btn");
    expect(html).toContain("care-log-note-form");
    expect(html).toContain("Repot");
    expect(html).toContain("Prune");
    expect(html).toContain("Pest treatment");
  });

  it("renders quick-log Fertilize and Rotate buttons even when schedules are unconfigured", () => {
    const html = renderToStaticMarkup(
      createElement(CareLifecycleCard, {
        t: createTranslator("en"),
        language: "en",
        flower: makeFlower(),
        status: makeStatus(),
        noteFormOpen: false,
        onNoteFormOpenChange: vi.fn(),
        onLogCareEvent: vi.fn(),
      }),
    );

    expect(html).toContain("quick-log-fertilize-btn");
    expect(html).toContain("quick-log-rotate-btn");
    expect(html).toContain("Log care note");
  });

  it("renders unified CareLogSection with watering & care badges and Undo/Delete buttons", () => {
    const html = renderToStaticMarkup(
      createElement(CareLogSection, {
        t: createTranslator("en"),
        language: "en",
        flowerId: "flower_1",
        wateringHistory: [{ id: "w1", timestamp: "2026-06-03T10:00:00.000Z", source: "auto" }],
        careHistory: [
          { id: "c1", type: "repot", timestamp: "2026-06-02T10:00:00.000Z", note: "New pot" },
          { id: "c2", type: "pest_treatment", timestamp: "2026-06-01T10:00:00.000Z" },
        ],
        watering: false,
        onLogWateringWithNote: vi.fn(),
        onUnwaterFlower: vi.fn(),
        onDeleteCareEvent: vi.fn(),
      }),
    );

    expect(html).toContain("Care log");
    expect(html).toContain("Water");
    expect(html).toContain("Auto-detected");
    expect(html).toContain("Undo");
    expect(html).toContain("Repot");
    expect(html).toContain("New pot");
    expect(html).toContain("Pest treatment");
    expect(html).toContain("Delete");
  });

  it("renders CareLifecycleSetupSection with schedule inputs, winter pause, and quarantine note", () => {
    const html = renderToStaticMarkup(
      createElement(CareLifecycleSetupSection, {
        t: createTranslator("en"),
        flowerId: "flower_1",
        fertilizeInterval: "14",
        fertilizeWinterPause: true,
        rotateInterval: "7",
        quarantineActive: true,
        quarantineNote: "Spider mites",
        onChangeFertilizeInterval: vi.fn(),
        onChangeFertilizeWinterPause: vi.fn(),
        onChangeRotateInterval: vi.fn(),
        onChangeQuarantineActive: vi.fn(),
        onChangeQuarantineNote: vi.fn(),
      }),
    );

    expect(html).toContain("Fertilizing interval (days)");
    expect(html).toContain("Pause fertilizing in winter");
    expect(html).toContain("Rotation interval (days)");
    expect(html).toContain("Pest / quarantine flag");
    expect(html).toContain("Spider mites");
  });
});

describe("Care lifecycle draft state & Escape precedence", () => {
  it("extracts, updates, and commits fertilize, rotate, and quarantine Setup drafts", () => {
    const flower = makeFlower({
      fertilize_interval_days: 14,
      fertilize_winter_pause: true,
      rotate_interval_days: null,
      pest_quarantine: { active: true, note: "Gnats" },
    });
    let state = createFlowerDraftState(flower);
    expect(state.values.fertilizeInterval).toBe("14");
    expect(state.values.fertilizeWinterPause).toBe(true);
    expect(state.values.rotateInterval).toBe("");
    expect(state.values.quarantineActive).toBe(true);
    expect(state.values.quarantineNote).toBe("Gnats");

    state = setDraftFieldValue(state, "rotateInterval", "10");
    state = setDraftFieldValue(state, "quarantineActive", false);
    const saved = makeFlower({
      fertilize_interval_days: 14,
      fertilize_winter_pause: true,
      rotate_interval_days: 10,
      pest_quarantine: null,
      updated_at: "2026-01-01T12:00:00.000Z",
    });
    const committed = commitSavedDraftFields(state, saved, SETUP_DRAFT_FIELDS);
    expect(committed.values.rotateInterval).toBe("10");
    expect(committed.values.quarantineActive).toBe(false);
    expect(committed.dirtyFields.size).toBe(0);
  });

  it("closes careNoteForm before canceling rename or closing drawer on Escape", () => {
    expect(
      resolveDrawerEscapeAction({
        heroLightboxOpen: false,
        snoozeMenuOpen: false,
        careNoteFormOpen: true,
        editingName: true,
      }),
    ).toBe("close_care_note_form");
  });
});
