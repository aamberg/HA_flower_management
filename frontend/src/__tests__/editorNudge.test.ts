import { describe, expect, it, vi } from "vitest";
import type { Flower, PlaceableItem, UpsertFlowerInput, UpsertPlaceableInput } from "../api/types";
import {
  buildNudgedFlowerInput,
  buildNudgedPlaceableInput,
  computeNudgedFlowerPosition,
  computeNudgedPlaceablePosition,
  createEditorNudgeController,
  getNudgeDelta,
  NUDGE_FINE_STEP_M,
  NUDGE_STEP_M,
  type NudgeKeyLike,
} from "../components/editor/editorNudge";

function key(keyName: string, overrides: Partial<NudgeKeyLike> = {}): NudgeKeyLike {
  return {
    key: keyName,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...overrides,
  };
}

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "f1",
    data_version: 1,
    floor_id: "floor-1",
    room_id: "r1",
    zone_id: null,
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1,
    y: 2,
    z: 0,
    diameter_m: 0.4,
    height_m: 0.85,
    watering_interval_days: 7,
    adaptive_watering_enabled: true,
    auto_water_detection_enabled: true,
    due_soon_hours: 24,
    moisture_entity_id: "sensor.soil_1",
    moisture_low_threshold: 30,
    watering_history: [],
    photos: [],
    care_info: {
      summary: "Bright indirect light",
      language: "en",
      updated_at: "2026-01-01T00:00:00Z",
      source: "manual",
    },
    nfc_tag_id: "nfc-tag-1",
    plant_archetype: "broadleaf",
    pot_style: "classic",
    pot_color: "#b45309",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeTable(overrides: Partial<PlaceableItem> = {}): PlaceableItem {
  return {
    id: "table-1",
    kind: "furniture",
    floor_id: "floor-1",
    room_id: "r1",
    catalog_id: "coffee_table",
    x: 2,
    y: 2,
    z: 0,
    rotation_rad: 0,
    width_m: 1.0,
    depth_m: 1.0,
    height_m: 0.75,
    color: "#8b5a2b",
    can_place_flowers: true,
    can_wall_mount: false,
    label: "Oak Table",
    metadata: { custom: "keep-me" },
    ...overrides,
  };
}

function makeSensor(overrides: Partial<PlaceableItem> = {}): PlaceableItem {
  return {
    id: "laptop-1",
    kind: "furniture",
    floor_id: "floor-1",
    room_id: "r1",
    catalog_id: "laptop",
    x: 1.2,
    y: 2,
    z: 0,
    rotation_rad: 0,
    width_m: 0.25,
    depth_m: 0.25,
    height_m: 0.4,
    color: "#fef08a",
    can_place_flowers: false,
    can_wall_mount: false,
    label: "Desk Lamp",
    metadata: { bulb: "warm" },
    ...overrides,
  };
}

function createManualTimers() {
  let nextId = 1;
  const tasks = new Map<number, () => void>();
  return {
    setTimer: (cb: () => void, _ms: number) => {
      const id = nextId++;
      tasks.set(id, cb);
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: (id: ReturnType<typeof setTimeout>) => {
      tasks.delete(id as unknown as number);
    },
    runAll: () => {
      const pending = [...tasks.entries()];
      tasks.clear();
      for (const [, cb] of pending) {
        cb();
      }
    },
    size: () => tasks.size,
  };
}

describe("getNudgeDelta", () => {
  it("returns 0.1 m steps for Arrow keys", () => {
    expect(getNudgeDelta(key("ArrowLeft"))).toEqual({ x: -NUDGE_STEP_M, y: 0 });
    expect(getNudgeDelta(key("ArrowRight"))).toEqual({ x: NUDGE_STEP_M, y: 0 });
    expect(getNudgeDelta(key("ArrowUp"))).toEqual({ x: 0, y: -NUDGE_STEP_M });
    expect(getNudgeDelta(key("ArrowDown"))).toEqual({ x: 0, y: NUDGE_STEP_M });
  });

  it("returns 0.01 m steps when Shift is held", () => {
    expect(getNudgeDelta(key("ArrowLeft", { shiftKey: true }))).toEqual({
      x: -NUDGE_FINE_STEP_M,
      y: 0,
    });
    expect(getNudgeDelta(key("ArrowDown", { shiftKey: true }))).toEqual({
      x: 0,
      y: NUDGE_FINE_STEP_M,
    });
  });

  it("returns null for non-arrow keys and modified chords", () => {
    expect(getNudgeDelta(key("a"))).toBeNull();
    expect(getNudgeDelta(key("Enter"))).toBeNull();
    expect(getNudgeDelta(key("ArrowLeft", { ctrlKey: true }))).toBeNull();
    expect(getNudgeDelta(key("ArrowRight", { metaKey: true }))).toBeNull();
    expect(getNudgeDelta(key("ArrowUp", { altKey: true }))).toBeNull();
  });
});

describe("computeNudgedFlowerPosition", () => {
  it("rounds coordinates to 0.001 m", () => {
    const pos = computeNudgedFlowerPosition({
      flower: { x: 0.1234, y: 0.2, z: 0 },
      dx: 0.1,
      dy: 0.1,
      shiftKey: false,
      placeables: [],
    });
    expect(pos).toEqual({ x: 0.223, y: 0.3, z: 0 });
  });

  it("snaps onto supporting furniture and resets to 0 when nudged off", () => {
    const table = makeTable({ x: 2, y: 2, width_m: 1, depth_m: 1, height_m: 0.75 });
    const onto = computeNudgedFlowerPosition({
      flower: { x: 1.45, y: 2, z: 0 },
      dx: 0.1,
      dy: 0,
      shiftKey: false,
      placeables: [table],
    });
    expect(onto).toEqual({ x: 1.55, y: 2, z: 0.75 });

    const off = computeNudgedFlowerPosition({
      flower: { x: 1.55, y: 2, z: 0.75 },
      dx: -0.1,
      dy: 0,
      shiftKey: false,
      placeables: [table],
    });
    expect(off).toEqual({ x: 1.45, y: 2, z: 0 });
  });

  it("skips furniture surface snap when Shift is held", () => {
    const table = makeTable({ x: 2, y: 2, width_m: 1, depth_m: 1, height_m: 0.75 });
    const onto = computeNudgedFlowerPosition({
      flower: { x: 1.49, y: 2, z: 0 },
      dx: 0.01,
      dy: 0,
      shiftKey: true,
      placeables: [table],
    });
    expect(onto).toEqual({ x: 1.5, y: 2, z: 0 });

    const off = computeNudgedFlowerPosition({
      flower: { x: 1.5, y: 2, z: 0.75 },
      dx: -0.01,
      dy: 0,
      shiftKey: true,
      placeables: [table],
    });
    expect(off).toEqual({ x: 1.49, y: 2, z: 0.75 });
  });

  it("preserves manual elevation when moving across empty floor", () => {
    const pos = computeNudgedFlowerPosition({
      flower: { x: 5, y: 5, z: 1.2 },
      dx: 0.1,
      dy: 0,
      shiftKey: false,
      placeables: [],
    });
    expect(pos).toEqual({ x: 5.1, y: 5, z: 1.2 });
  });
});

describe("computeNudgedPlaceablePosition", () => {
  it("snaps tabletop items onto supporting furniture only when Shift is not held", () => {
    const table = makeTable({ x: 2, y: 2, width_m: 1, depth_m: 1, height_m: 0.75 });
    const lamp = makeSensor({ x: 1.45, y: 2, z: 0 });

    const snapped = computeNudgedPlaceablePosition({
      item: lamp,
      dx: 0.1,
      dy: 0,
      shiftKey: false,
      placeables: [table, lamp],
    });
    expect(snapped).toEqual({ x: 1.55, y: 2, z: 0.75 });

    const skipped = computeNudgedPlaceablePosition({
      item: lamp,
      dx: 0.1,
      dy: 0,
      shiftKey: true,
      placeables: [table, lamp],
    });
    expect(skipped).toEqual({ x: 1.55, y: 2, z: 0 });
  });
});

describe("payload preservation", () => {
  it("preserves all flower fields when building a nudged upsert input", () => {
    const flower = makeFlower();
    const payload = buildNudgedFlowerInput(flower, { x: 1.1, y: 2, z: 0 });
    expect(payload).toMatchObject({
      flower_id: "f1",
      floor_id: "floor-1",
      name: "Monstera",
      species: "Monstera deliciosa",
      x: 1.1,
      y: 2,
      z: 0,
      diameter_m: 0.4,
      height_m: 0.85,
      watering_interval_days: 7,
      adaptive_watering_enabled: true,
      auto_water_detection_enabled: true,
      due_soon_hours: 24,
      moisture_entity_id: "sensor.soil_1",
      moisture_low_threshold: 30,
      care_info: {
        summary: "Bright indirect light",
        language: "en",
        updated_at: "2026-01-01T00:00:00Z",
        source: "manual",
      },
      nfc_tag_id: "nfc-tag-1",
      plant_archetype: "broadleaf",
      pot_style: "classic",
      pot_color: "#b45309",
    });
  });

  it("preserves all furniture fields when building a nudged upsert input", () => {
    const table = makeTable();
    const payload = buildNudgedPlaceableInput(table, { x: 2.1, y: 2, z: 0 });
    expect(payload).toMatchObject({
      placeable_id: "table-1",
      kind: "furniture",
      floor_id: "floor-1",
      catalog_id: "coffee_table",
      x: 2.1,
      y: 2,
      z: 0,
      rotation_rad: 0,
      width_m: 1.0,
      depth_m: 1.0,
      height_m: 0.75,
      color: "#8b5a2b",
      can_place_flowers: true,
      can_wall_mount: false,
      label: "Oak Table",
      metadata: { custom: "keep-me" },
    });
  });
});

describe("createEditorNudgeController", () => {
  it("accumulates rapid key repeats and saves once when flushed", async () => {
    const timers = createManualTimers();
    const flower = makeFlower({ x: 1, y: 2, z: 0 });
    const savedInputs: UpsertFlowerInput[] = [];
    const previewPositions: Array<{ x: number; y: number }> = [];

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [],
      onUpsertFlower: async (input) => {
        savedInputs.push(input);
        return { ...flower, x: input.x, y: input.y, z: input.z ?? 0 };
      },
      onPreview: (entry) => previewPositions.push({ x: entry.x, y: entry.y }),
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    expect(controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" })).toBe(true);
    expect(controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" })).toBe(true);
    expect(controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" })).toBe(true);
    expect(controller.nudge(key("ArrowUp", { shiftKey: true }), { kind: "flower", id: "f1" })).toBe(
      true,
    );

    expect(previewPositions).toEqual([
      { x: 1.1, y: 2 },
      { x: 1.2, y: 2 },
      { x: 1.3, y: 2 },
      { x: 1.3, y: 1.99 },
    ]);
    expect(savedInputs).toHaveLength(0);
    expect(timers.size()).toBe(1);

    timers.runAll();
    await Promise.resolve();

    expect(savedInputs).toHaveLength(1);
    expect(savedInputs[0]?.x).toBe(1.3);
    expect(savedInputs[0]?.y).toBe(1.99);
    expect(savedInputs[0]?.nfc_tag_id).toBe("nfc-tag-1");
  });

  it("serializes overlapping saves and preserves steps pressed while in flight", async () => {
    const timers = createManualTimers();
    let flower = makeFlower({ x: 1, y: 2, z: 0 });
    const pendingResolvers: Array<(f: Flower | null) => void> = [];
    const savedInputs: UpsertFlowerInput[] = [];

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [],
      onUpsertFlower: (input) => {
        savedInputs.push(input);
        return new Promise<Flower | null>((resolve) => {
          pendingResolvers.push((res) => {
            if (res) flower = res;
            resolve(res);
          });
        });
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    timers.runAll();
    expect(savedInputs).toHaveLength(1);
    expect(savedInputs[0]?.x).toBe(1.1);

    // Press ArrowRight twice while save #1 is still in flight
    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    timers.runAll();
    // Still only 1 in-flight request
    expect(savedInputs).toHaveLength(1);

    // Resolve save #1; follow-up save #2 fires immediately with accumulated position 1.3
    pendingResolvers[0]!({ ...flower, x: 1.1 });
    await Promise.resolve();
    await Promise.resolve();

    expect(savedInputs).toHaveLength(2);
    expect(savedInputs[1]?.x).toBe(1.3);

    pendingResolvers[1]!({ ...flower, x: 1.3 });
    await Promise.resolve();
  });

  it("flushes previous item when nudging a different item and ignores non-nudgable selections", async () => {
    const timers = createManualTimers();
    const flower = makeFlower({ id: "f1", x: 1, y: 2, z: 0 });
    const table = makeTable({ id: "table-1", x: 3, y: 3, z: 0 });
    const flowerSaves: UpsertFlowerInput[] = [];
    const placeableSaves: UpsertPlaceableInput[] = [];

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [table],
      onUpsertFlower: async (input) => {
        flowerSaves.push(input);
        return { ...flower, x: input.x, y: input.y, z: input.z ?? 0 };
      },
      onUpsertPlaceable: async (input) => {
        placeableSaves.push(input);
        return { ...table, x: input.x, y: input.y, z: input.z ?? 0 };
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    expect(controller.nudge(key("ArrowRight"), null)).toBe(false);
    expect(controller.nudge(key("ArrowRight"), { kind: "wall", id: "w1" })).toBe(false);
    expect(controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" })).toBe(true);
    expect(controller.nudge(key("ArrowDown"), { kind: "furniture", id: "table-1" })).toBe(true);

    await Promise.resolve();
    expect(flowerSaves).toHaveLength(1);
    expect(flowerSaves[0]?.x).toBe(1.1);

    timers.runAll();
    await Promise.resolve();
    expect(placeableSaves).toHaveLength(1);
    expect(placeableSaves[0]?.y).toBe(3.1);
  });

  it("calls onRevert when save fails or returns null", async () => {
    const timers = createManualTimers();
    const flower = makeFlower({ x: 1, y: 2, z: 0 });
    const onRevert = vi.fn();

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [],
      onUpsertFlower: async () => null,
      onRevert,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    timers.runAll();
    await Promise.resolve();
    await Promise.resolve();

    expect(onRevert).toHaveBeenCalledTimes(1);
    expect(onRevert.mock.calls[0]?.[0]).toMatchObject({ kind: "flower", id: "f1", x: 1.1 });
  });

  it("discards pending nudge on cancel without saving", () => {
    const timers = createManualTimers();
    const flower = makeFlower({ x: 1, y: 2, z: 0 });
    const onUpsertFlower = vi.fn(async () => flower);

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [],
      onUpsertFlower,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    expect(controller.hasPending()).toBe(true);
    controller.cancel();
    expect(controller.hasPending()).toBe(false);
    timers.runAll();
    expect(onUpsertFlower).not.toHaveBeenCalled();
  });

  it("queues distinct items in FIFO order when a save is in flight (F1)", async () => {
    const timers = createManualTimers();
    const flower = makeFlower({ id: "f1", x: 1, y: 2, z: 0 });
    const table = makeTable({ id: "table-1", x: 3, y: 3, z: 0 });
    const flowerResolvers: Array<(f: Flower | null) => void> = [];
    const savedOrder: string[] = [];

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [table],
      onUpsertFlower: (input) => {
        savedOrder.push(`flower:${input.flower_id}:${input.x}`);
        return new Promise<Flower | null>((resolve) => {
          flowerResolvers.push(resolve);
        });
      },
      onUpsertPlaceable: async (input) => {
        savedOrder.push(`furniture:${input.placeable_id}:${input.y}`);
        return { ...table, x: input.x, y: input.y, z: input.z ?? 0 };
      },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    // Start save #1 for flower f1
    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    timers.runAll();
    expect(savedOrder).toEqual(["flower:f1:1.1"]);

    // While save #1 is in flight, nudge table-1 and then nudge f1 again
    controller.nudge(key("ArrowDown"), { kind: "furniture", id: "table-1" });
    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    timers.runAll();
    expect(savedOrder).toEqual(["flower:f1:1.1"]);

    // Resolve save #1 -> table-1 flushes next, then f1 follow-up flushes
    flowerResolvers[0]!({ ...flower, x: 1.1 });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(savedOrder).toEqual(["flower:f1:1.1", "furniture:table-1:3.1", "flower:f1:1.2"]);

    flowerResolvers[1]!({ ...flower, x: 1.2 });
    await controller.whenIdle();
  });

  it("updates follow-up base record after save #1 succeeds so failure #2 reverts to persisted position (F3)", async () => {
    const timers = createManualTimers();
    const flower = makeFlower({ id: "f1", x: 1, y: 2, z: 0 });
    const resolvers: Array<(f: Flower | null) => void> = [];
    const onRevert = vi.fn();

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [],
      onUpsertFlower: () =>
        new Promise<Flower | null>((resolve) => {
          resolvers.push(resolve);
        }),
      onRevert,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    timers.runAll();
    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });

    // Save #1 succeeds with x: 1.1
    resolvers[0]!({ ...flower, x: 1.1 });
    await Promise.resolve();
    await Promise.resolve();

    // Save #2 fails -> should revert to persisted x: 1.1, not original 1.0
    resolvers[1]!(null);
    await controller.whenIdle();

    expect(onRevert).toHaveBeenCalledTimes(1);
    expect(onRevert.mock.calls[0]?.[0]).toMatchObject({
      kind: "flower",
      id: "f1",
      baseFlower: { x: 1.1 },
    });
  });

  it("revertPending reverts previews and clears unsaved nudges without saving (F2)", () => {
    const timers = createManualTimers();
    const flower = makeFlower({ id: "f1", x: 1, y: 2, z: 0 });
    const onRevert = vi.fn();
    const onUpsertFlower = vi.fn(async () => flower);

    const controller = createEditorNudgeController({
      getFlowers: () => [flower],
      getPlaceables: () => [],
      onUpsertFlower,
      onRevert,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    expect(controller.revertPending()).toBe(false);
    controller.nudge(key("ArrowRight"), { kind: "flower", id: "f1" });
    expect(controller.revertPending()).toBe(true);
    expect(onRevert).toHaveBeenCalledTimes(1);
    expect(controller.hasPending()).toBe(false);
    timers.runAll();
    expect(onUpsertFlower).not.toHaveBeenCalled();
  });
});
