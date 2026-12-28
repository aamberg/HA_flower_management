import { describe, expect, it } from "vitest";
import type { AiPlantResult, Flower } from "../api/types";
import {
  clearAskAiSuggestedName,
  commitSavedDraftFields,
  createFlowerDraftState,
  createIdleAskAiState,
  getAskAiView,
  RENAME_DRAFT_FIELDS,
  rejectAskAiState,
  resetDraftFieldsFromFlower,
  resolveAskAiState,
  resolveDrawerEscapeAction,
  SETUP_DRAFT_FIELDS,
  setDraftFieldValue,
  startAskAiState,
  syncFlowerDraftState,
} from "../components/plant/flowerDrawerState";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower-a",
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

const SAMPLE_AI_RESULT: AiPlantResult = {
  identified_species: "Monstera deliciosa",
  suggested_name: "Swiss Cheese Plant",
  care_summary: "Bright indirect light.",
  suggested_watering_interval_days: 8,
};

describe("AskAI keyed state machine", () => {
  it("immediately hides Flower A loading/result state when viewing Flower B", () => {
    const loadingA = startAskAiState("flower-a", 1);
    expect(getAskAiView(loadingA, "flower-a")).toEqual({
      askingAi: true,
      aiError: null,
      lastAiResult: null,
    });
    expect(getAskAiView(loadingA, "flower-b")).toEqual({
      askingAi: false,
      aiError: null,
      lastAiResult: null,
    });
  });

  it("ignores stale AskAI success and error responses after switching plants", () => {
    const idleB = createIdleAskAiState("flower-b");

    const afterStaleSuccess = resolveAskAiState(idleB, "flower-a", 1, "flower-b", SAMPLE_AI_RESULT);
    expect(afterStaleSuccess).toBe(idleB);
    expect(getAskAiView(afterStaleSuccess, "flower-b").lastAiResult).toBeNull();

    const afterStaleError = rejectAskAiState(idleB, "flower-a", 1, "flower-b", "Network error");
    expect(afterStaleError).toBe(idleB);
    expect(getAskAiView(afterStaleError, "flower-b").aiError).toBeNull();
  });

  it("ignores stale request #1 even if user switches A -> B -> A before request #1 settles", () => {
    // Request #1 started on A, user switched to B (reset), then back to A (idle)
    const idleA = createIdleAskAiState("flower-a");
    const afterStale = resolveAskAiState(idleA, "flower-a", 1, "flower-a", SAMPLE_AI_RESULT);
    expect(afterStale).toBe(idleA);

    // And if user started request #2 on A, request #1 must not overwrite it
    const loadingA2 = startAskAiState("flower-a", 2);
    const afterStaleOver2 = resolveAskAiState(
      loadingA2,
      "flower-a",
      1,
      "flower-a",
      SAMPLE_AI_RESULT,
    );
    expect(afterStaleOver2).toBe(loadingA2);
  });

  it("applies matching AskAI result and clears suggested_name only for matching flower", () => {
    const loading = startAskAiState("flower-a", 3);
    const settled = resolveAskAiState(loading, "flower-a", 3, "flower-a", SAMPLE_AI_RESULT);
    expect(getAskAiView(settled, "flower-a")).toEqual({
      askingAi: false,
      aiError: null,
      lastAiResult: SAMPLE_AI_RESULT,
    });

    // Wrong flower ID is a no-op
    expect(clearAskAiSuggestedName(settled, "flower-b")).toBe(settled);

    const cleared = clearAskAiSuggestedName(settled, "flower-a");
    expect(getAskAiView(cleared, "flower-a").lastAiResult?.suggested_name).toBeUndefined();
    expect(getAskAiView(cleared, "flower-a").lastAiResult?.care_summary).toBe(
      "Bright indirect light.",
    );
  });

  it("transitions to idle on null result and error on matching rejection", () => {
    const loading = startAskAiState("flower-a", 4);
    const idle = resolveAskAiState(loading, "flower-a", 4, "flower-a", null);
    expect(idle).toEqual({ status: "idle", flowerId: "flower-a" });

    const errored = rejectAskAiState(loading, "flower-a", 4, "flower-a", "AI timeout");
    expect(getAskAiView(errored, "flower-a")).toEqual({
      askingAi: false,
      aiError: "AI timeout",
      lastAiResult: null,
    });
  });
});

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
