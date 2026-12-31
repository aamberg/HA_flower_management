import { describe, expect, it } from "vitest";
import type { AiPlantResult, Flower } from "../api/types";
import {
  buildApplyAiPayload,
  computeDefaultSelection,
  createInitialSession,
  type FlowerAiItem,
  type FlowerAiSession,
  getProgressCounts,
  hasUnsavedOrPendingWork,
  rejectItem,
  removeItem,
  requeueItemPriorityNext,
  resolveItem,
  startNextQueuedItem,
  toggleItemExpanded,
  toggleSelectionField,
} from "../components/ai/flowerAiState";

function itemAt(session: FlowerAiSession, index: number): FlowerAiItem {
  const item = session.items[index];
  if (!item) throw new Error(`Expected item at index ${index}`);
  return item;
}

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower-1",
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
    plant_archetype: "broadleaf",
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
    ...overrides,
  };
}

const SAMPLE_RESULT: AiPlantResult = {
  suggested_name: "Swiss Cheese Plant",
  identified_species: "Monstera adansonii",
  care_summary: "Bright indirect light and weekly watering.",
  light_needs: "Bright indirect",
  light_level: "bright_indirect",
  temp_min_c: 18,
  temp_max_c: 27,
  humidity_min_pct: 50,
  humidity_max_pct: 70,
  watering_notes: "Let top 2 cm dry.",
  soil_needs: "Well-draining aroid mix.",
  suggested_watering_interval_days: 5,
  suggested_archetype: "trailing",
  photo_health_assessment: "Healthy glossy leaves.",
  analyzed_photo_id: "photo-42",
};

describe("createInitialSession", () => {
  it("initializes single-flower session collapsed with mode 'single'", () => {
    const session = createInitialSession(["f1"], "drawer");
    expect(session).toEqual({
      items: [{ flowerId: "f1", expanded: false, phase: { status: "queued" } }],
      queue: ["f1"],
      mode: "single",
      source: "drawer",
      totalCount: 1,
      settledRemovedCount: 0,
      anySaved: false,
    });
  });

  it("initializes batch session deduplicating IDs and preserving order", () => {
    const session = createInitialSession(["f1", "f2", "f1", "", "f3"], "care");
    expect(session.mode).toBe("batch");
    expect(session.source).toBe("care");
    expect(session.totalCount).toBe(3);
    expect(session.queue).toEqual(["f1", "f2", "f3"]);
    expect(session.items.every((item) => item.expanded === false)).toBe(true);
    expect(session.items.every((item) => item.phase.status === "queued")).toBe(true);
  });
});

describe("sequential queue execution", () => {
  it("starts only one analyzing item at a time and skips stale queue entries", () => {
    let session = createInitialSession(["f1", "f2", "f3"], "care");
    session = startNextQueuedItem(session, 1);

    expect(session.queue).toEqual(["f2", "f3"]);
    expect(itemAt(session, 0).phase).toEqual({ status: "analyzing", requestId: 1 });
    expect(itemAt(session, 1).phase).toEqual({ status: "queued" });

    // Calling again while f1 is analyzing is a strict no-op
    const blocked = startNextQueuedItem(session, 2);
    expect(blocked).toBe(session);

    // Injecting a stale ID at the head of queue skips cleanly to f2 after f1 finishes
    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    session = { ...session, queue: ["missing-id", ...session.queue] };
    session = startNextQueuedItem(session, 2);

    expect(itemAt(session, 1).phase).toEqual({ status: "analyzing", requestId: 2 });
    expect(session.queue).toEqual(["f3"]);
  });

  it("continues queue after an item fails with error", () => {
    let session = createInitialSession(["f1", "f2"], "care");
    session = startNextQueuedItem(session, 1);
    session = rejectItem(session, "f1", 1, "Timeout");

    expect(itemAt(session, 0).phase).toEqual({ status: "error", message: "Timeout" });
    expect(itemAt(session, 0).expanded).toBe(false);
    expect(getProgressCounts(session)).toEqual({ done: 1, total: 2 });

    session = startNextQueuedItem(session, 2);
    expect(itemAt(session, 1).phase).toEqual({ status: "analyzing", requestId: 2 });
    expect(session.queue).toEqual([]);
  });

  it("ignores stale requestId responses and responses for removed items", () => {
    let session = createInitialSession(["f1", "f2"], "care");
    session = startNextQueuedItem(session, 10);

    const staleResolve = resolveItem(session, "f1", 9, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    expect(staleResolve).toBe(session);

    const staleReject = rejectItem(session, "f1", 9, "Late error");
    expect(staleReject).toBe(session);

    const removed = removeItem(session, "f1");
    expect(resolveItem(removed, "f1", 10, makeFlower({ id: "f1" }), SAMPLE_RESULT)).toBe(removed);
    expect(rejectItem(removed, "f1", 10, "Late error")).toBe(removed);
  });
});

describe("accordion expand/collapse semantics", () => {
  it("auto-expands in single mode on finish and error", () => {
    let finishSession = createInitialSession(["f1"], "drawer");
    finishSession = startNextQueuedItem(finishSession, 1);
    finishSession = resolveItem(finishSession, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    expect(itemAt(finishSession, 0).expanded).toBe(true);

    let errorSession = createInitialSession(["f1"], "drawer");
    errorSession = startNextQueuedItem(errorSession, 2);
    errorSession = rejectItem(errorSession, "f1", 2, "Failed");
    expect(itemAt(errorSession, 0).expanded).toBe(true);
  });

  it("never changes expanded state on background completions in batch mode", () => {
    let session = createInitialSession(["f1", "f2", "f3"], "care");
    session = startNextQueuedItem(session, 1);
    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    expect(itemAt(session, 0).expanded).toBe(false);

    // User expands f1, then f2 completes and f3 fails in background
    session = toggleItemExpanded(session, "f1");
    expect(itemAt(session, 0).expanded).toBe(true);

    session = startNextQueuedItem(session, 2);
    session = resolveItem(session, "f2", 2, makeFlower({ id: "f2" }), SAMPLE_RESULT);
    expect(itemAt(session, 0).expanded).toBe(true);
    expect(itemAt(session, 1).expanded).toBe(false);

    session = startNextQueuedItem(session, 3);
    session = rejectItem(session, "f3", 3, "Boom");
    expect(itemAt(session, 0).expanded).toBe(true);
    expect(itemAt(session, 2).expanded).toBe(false);
  });

  it("enforces classic single-open accordion and blocks toggling queued/analyzing items", () => {
    let session = createInitialSession(["f1", "f2", "f3"], "care");

    // Queued item cannot expand
    expect(toggleItemExpanded(session, "f1")).toBe(session);

    // Analyzing item cannot expand
    session = startNextQueuedItem(session, 1);
    expect(toggleItemExpanded(session, "f1")).toBe(session);

    // Finish f1 and f2
    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    session = startNextQueuedItem(session, 2);
    session = resolveItem(session, "f2", 2, makeFlower({ id: "f2" }), SAMPLE_RESULT);

    // Expanding f1 opens f1
    session = toggleItemExpanded(session, "f1");
    expect(session.items.map((item) => item.expanded)).toEqual([true, false, false]);

    // Expanding f2 collapses f1
    session = toggleItemExpanded(session, "f2");
    expect(session.items.map((item) => item.expanded)).toEqual([false, true, false]);

    // Toggling open f2 closes it
    session = toggleItemExpanded(session, "f2");
    expect(session.items.map((item) => item.expanded)).toEqual([false, false, false]);
  });
});

describe("requeueItemPriorityNext & progress counts", () => {
  it("inserts re-asked item at index 0 without interrupting analyzing item or other expanded states", () => {
    let session = createInitialSession(["f1", "f2", "f3", "f4"], "care");

    session = startNextQueuedItem(session, 1);
    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    session = startNextQueuedItem(session, 2);
    session = resolveItem(session, "f2", 2, makeFlower({ id: "f2" }), SAMPLE_RESULT);
    session = startNextQueuedItem(session, 3); // f3 analyzing, queue = [f4]

    session = toggleItemExpanded(session, "f2");
    expect(getProgressCounts(session)).toEqual({ done: 2, total: 4 });

    // Re-ask f1 with trimmed hints while f3 is analyzing and f2 is expanded
    session = requeueItemPriorityNext(session, "f1", "  Kitchen Basil  ", "  Ocimum basilicum  ");

    expect(session.queue).toEqual(["f1", "f4"]);
    expect(session.items[0]).toEqual({
      flowerId: "f1",
      expanded: false,
      phase: {
        status: "queued",
        hintName: "Kitchen Basil",
        hintSpecies: "Ocimum basilicum",
      },
    });
    expect(itemAt(session, 1).expanded).toBe(true);
    expect(itemAt(session, 2).phase).toEqual({ status: "analyzing", requestId: 3 });
    expect(getProgressCounts(session)).toEqual({ done: 1, total: 4 });

    // Re-asking the currently analyzing item is a no-op
    expect(requeueItemPriorityNext(session, "f3", "Other")).toBe(session);
  });

  it("moves an already-queued item to index 0 without duplicating it", () => {
    let session = createInitialSession(["f1", "f2", "f3"], "care");
    session = requeueItemPriorityNext(session, "f3", "  New Name  ", "   ");

    expect(session.queue).toEqual(["f3", "f1", "f2"]);
    expect(itemAt(session, 2).phase).toEqual({ status: "queued", hintName: "New Name" });
  });

  it("keeps total fixed and counts only removed settled items", () => {
    let session = createInitialSession(["f1", "f2", "f3"], "care");

    session = startNextQueuedItem(session, 1);
    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    session = startNextQueuedItem(session, 2);
    session = rejectItem(session, "f2", 2, "Err");
    expect(getProgressCounts(session)).toEqual({ done: 2, total: 3 });

    // Save/remove finished f1 -> done stays 2, total stays 3, anySaved true
    session = removeItem(session, "f1", { saved: true });
    expect(session.anySaved).toBe(true);
    expect(session.settledRemovedCount).toBe(1);
    expect(getProgressCounts(session)).toEqual({ done: 2, total: 3 });

    // Cancel queued f3 -> settledRemovedCount unchanged, done stays 2, total stays 3
    session = removeItem(session, "f3");
    expect(session.settledRemovedCount).toBe(1);
    expect(getProgressCounts(session)).toEqual({ done: 2, total: 3 });
    expect(hasUnsavedOrPendingWork(session)).toBe(false);

    // Dismiss error f2 -> done stays 2, total stays 3
    session = removeItem(session, "f2");
    expect(session.settledRemovedCount).toBe(2);
    expect(getProgressCounts(session)).toEqual({ done: 2, total: 3 });
    expect(session.items).toEqual([]);
  });

  it("keeps anySaved false when removing an error item with saved: true", () => {
    let errSession = createInitialSession(["f1"], "drawer");
    errSession = startNextQueuedItem(errSession, 1);
    errSession = rejectItem(errSession, "f1", 1, "Failed");

    const removed = removeItem(errSession, "f1", { saved: true });
    expect(removed.anySaved).toBe(false);
    expect(removed.settledRemovedCount).toBe(1);
    expect(removed.items).toEqual([]);
  });

  it("advances queue immediately and leaves settledRemovedCount unchanged when removing an analyzing item", () => {
    let session = createInitialSession(["f1", "f2"], "care");
    session = startNextQueuedItem(session, 1);

    session = removeItem(session, "f1");
    expect(session.settledRemovedCount).toBe(0);
    expect(getProgressCounts(session)).toEqual({ done: 0, total: 2 });

    session = startNextQueuedItem(session, 2);
    expect(itemAt(session, 0).flowerId).toBe("f2");
    expect(itemAt(session, 0).phase).toEqual({ status: "analyzing", requestId: 2 });
    expect(session.queue).toEqual([]);
  });

  it("tracks hasUnsavedOrPendingWork accurately across phases", () => {
    let session = createInitialSession(["f1"], "drawer");
    expect(hasUnsavedOrPendingWork(session)).toBe(true);

    session = startNextQueuedItem(session, 1);
    expect(hasUnsavedOrPendingWork(session)).toBe(true);

    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);
    expect(hasUnsavedOrPendingWork(session)).toBe(true);

    session = removeItem(session, "f1");
    expect(hasUnsavedOrPendingWork(session)).toBe(false);

    let errSession = createInitialSession(["f2"], "drawer");
    errSession = startNextQueuedItem(errSession, 1);
    errSession = rejectItem(errSession, "f2", 1, "Failed");
    expect(hasUnsavedOrPendingWork(errSession)).toBe(false);
  });
});

describe("computeDefaultSelection & toggleSelectionField", () => {
  it("unchecks fields that would overwrite existing custom values", () => {
    const flower = makeFlower({
      name: "Monstera",
      species: "Monstera deliciosa",
      watering_interval_days: 7,
      plant_archetype: "broadleaf",
    });

    expect(computeDefaultSelection(flower, SAMPLE_RESULT)).toEqual({
      name: false,
      species: false,
      wateringIntervalDays: false,
      plantArchetype: false,
    });
  });

  it("auto-checks currently empty fields when AI returns valid values", () => {
    const emptyFlower = makeFlower({
      name: "   ",
      species: undefined,
      watering_interval_days: null,
      plant_archetype: undefined,
    });

    expect(computeDefaultSelection(emptyFlower, SAMPLE_RESULT)).toEqual({
      name: true,
      species: true,
      wateringIntervalDays: true,
      plantArchetype: true,
    });
  });

  it("auto-checks name/species only when user actually changed that hint relative to current flower", () => {
    const flower = makeFlower({
      name: "Monstera",
      species: "Monstera deliciosa",
    });

    // Untouched prefills follow the overwrite-safe rule (unchecked)
    expect(
      computeDefaultSelection(flower, SAMPLE_RESULT, {
        hintName: "  Monstera  ",
        hintSpecies: "Monstera deliciosa",
      }),
    ).toEqual({
      name: false,
      species: false,
      wateringIntervalDays: false,
      plantArchetype: false,
    });

    // Changing only species hint auto-checks only species
    expect(
      computeDefaultSelection(flower, SAMPLE_RESULT, {
        hintName: "Monstera",
        hintSpecies: "Monstera adansonii",
      }),
    ).toEqual({
      name: false,
      species: true,
      wateringIntervalDays: false,
      plantArchetype: false,
    });

    // Changing name hint auto-checks name, unless AI suggested the exact current name
    expect(
      computeDefaultSelection(flower, SAMPLE_RESULT, {
        hintName: "Swiss Cheese Plant",
      }),
    ).toEqual({
      name: true,
      species: false,
      wateringIntervalDays: false,
      plantArchetype: false,
    });

    expect(
      computeDefaultSelection(
        flower,
        { ...SAMPLE_RESULT, suggested_name: "Monstera" },
        { hintName: "Swiss Cheese Plant" },
      ).name,
    ).toBe(false);
  });

  it("ignores invalid watering intervals and unknown archetypes", () => {
    const emptyFlower = makeFlower({
      watering_interval_days: null,
      plant_archetype: undefined,
    });

    expect(
      computeDefaultSelection(emptyFlower, {
        care_summary: "Water carefully.",
        suggested_watering_interval_days: 0,
      }).wateringIntervalDays,
    ).toBe(false);

    expect(
      computeDefaultSelection(emptyFlower, {
        care_summary: "Water carefully.",
        suggested_watering_interval_days: Number.NaN,
      }).wateringIntervalDays,
    ).toBe(false);

    expect(
      computeDefaultSelection(emptyFlower, {
        care_summary: "Water carefully.",
        suggested_watering_interval_days: 400,
      }).wateringIntervalDays,
    ).toBe(false);

    expect(
      computeDefaultSelection(emptyFlower, {
        care_summary: "Water carefully.",
        suggested_archetype: "invalid" as unknown as AiPlantResult["suggested_archetype"],
      }).plantArchetype,
    ).toBe(false);
  });

  it("toggles selection field immutably only on finished items", () => {
    let session = createInitialSession(["f1", "f2"], "care");
    expect(toggleSelectionField(session, "f1", "name")).toBe(session);

    session = startNextQueuedItem(session, 1);
    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);

    const toggled = toggleSelectionField(session, "f1", "species");
    const toggledItem = itemAt(toggled, 0);
    expect(toggledItem.phase.status).toBe("finished");
    if (toggledItem.phase.status === "finished") {
      expect(toggledItem.phase.selection.species).toBe(true);
    }
    const originalItem = itemAt(session, 0);
    if (originalItem.phase.status === "finished") {
      expect(originalItem.phase.selection.species).toBe(false);
    }
  });
});

describe("buildApplyAiPayload", () => {
  const nowIso = "2026-12-30T20:00:00Z";

  it("omits unchecked optional fields and preserves care_info + analyzed_photo_id + ai_health_note", () => {
    let session = createInitialSession(["f1"], "drawer");
    session = startNextQueuedItem(session, 1);
    session = resolveItem(session, "f1", 1, makeFlower({ id: "f1" }), SAMPLE_RESULT);

    const payload = buildApplyAiPayload(makeFlower({ id: "f1" }), itemAt(session, 0), "de", nowIso);

    expect(payload).toEqual({
      flower_id: "f1",
      care_info: {
        summary: "Bright indirect light and weekly watering.",
        light_needs: "Bright indirect",
        light_level: "bright_indirect",
        temp_min_c: 18,
        temp_max_c: 27,
        humidity_min_pct: 50,
        humidity_max_pct: 70,
        watering_notes: "Let top 2 cm dry.",
        soil_needs: "Well-draining aroid mix.",
        suggested_watering_interval_days: 5,
        language: "de",
        updated_at: nowIso,
        source: "ai",
      },
      analyzed_photo_id: "photo-42",
      ai_health_note: "Healthy glossy leaves.",
    });
    expect("name" in payload).toBe(false);
    expect("species" in payload).toBe(false);
    expect("watering_interval_days" in payload).toBe(false);
    expect("plant_archetype" in payload).toBe(false);
  });

  it("includes only checked valid fields, trims name/species, and omits blank name or invalid interval", () => {
    const emptyFlower = makeFlower({
      id: "f1",
      name: "",
      species: undefined,
      watering_interval_days: null,
      plant_archetype: undefined,
    });
    let session = createInitialSession(["f1"], "drawer");
    session = startNextQueuedItem(session, 1);
    session = resolveItem(session, "f1", 1, emptyFlower, {
      ...SAMPLE_RESULT,
      suggested_name: "  New Monstera  ",
      identified_species: "  Monstera adansonii  ",
      suggested_watering_interval_days: 4.5,
      suggested_archetype: "trailing",
    });

    const payload = buildApplyAiPayload(emptyFlower, itemAt(session, 0), "en", nowIso);
    expect(payload.name).toBe("New Monstera");
    expect(payload.species).toBe("Monstera adansonii");
    expect(payload.watering_interval_days).toBe(4.5);
    expect(payload.plant_archetype).toBe("trailing");

    // Blank name and non-positive interval are omitted even if selection flags are forced true
    const invalidItem = {
      flowerId: "f1",
      expanded: true,
      phase: {
        status: "finished" as const,
        result: {
          care_summary: "Keep slightly moist.",
          suggested_name: "   ",
          identified_species: "   ",
          suggested_watering_interval_days: -2,
          photo_health_assessment: "Should not attach without analyzed_photo_id",
        },
        selection: {
          name: true,
          species: true,
          wateringIntervalDays: true,
          plantArchetype: true,
        },
      },
    };
    const invalidPayload = buildApplyAiPayload(emptyFlower, invalidItem, "en", nowIso);
    expect("name" in invalidPayload).toBe(false);
    expect("species" in invalidPayload).toBe(false);
    expect("watering_interval_days" in invalidPayload).toBe(false);
    expect("plant_archetype" in invalidPayload).toBe(false);
    expect("ai_health_note" in invalidPayload).toBe(false);
    expect("analyzed_photo_id" in invalidPayload).toBe(false);
  });

  it("throws when called for a non-finished item or empty care_summary", () => {
    const queued = itemAt(createInitialSession(["f1"], "drawer"), 0);
    expect(() => buildApplyAiPayload(makeFlower({ id: "f1" }), queued, "en", nowIso)).toThrow();

    const emptySummaryItem = {
      flowerId: "f1",
      expanded: true,
      phase: {
        status: "finished" as const,
        result: { care_summary: "   " },
        selection: {
          name: false,
          species: false,
          wateringIntervalDays: false,
          plantArchetype: false,
        },
      },
    };
    expect(() =>
      buildApplyAiPayload(makeFlower({ id: "f1" }), emptySummaryItem, "en", nowIso),
    ).toThrow();
  });

  it("trims trailing whitespace introduced by max-length truncation", () => {
    const item = {
      flowerId: "f1",
      expanded: true,
      phase: {
        status: "finished" as const,
        result: {
          care_summary: `${"a".repeat(1999)} ${"b".repeat(20)}`,
          suggested_name: `${"n".repeat(119)} ${"x".repeat(10)}`,
          identified_species: `${"s".repeat(119)} ${"y".repeat(10)}`,
          analyzed_photo_id: "photo-1",
          photo_health_assessment: `${"h".repeat(499)} ${"z".repeat(10)}`,
        },
        selection: {
          name: true,
          species: true,
          wateringIntervalDays: false,
          plantArchetype: false,
        },
      },
    };
    const payload = buildApplyAiPayload(makeFlower({ id: "f1" }), item, "en", nowIso);
    expect(payload.care_info.summary).toBe("a".repeat(1999));
    expect(payload.name).toBe("n".repeat(119));
    expect(payload.species).toBe("s".repeat(119));
    expect(payload.ai_health_note).toBe("h".repeat(499));
  });
});
