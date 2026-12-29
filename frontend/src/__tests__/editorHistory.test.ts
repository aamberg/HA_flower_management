import { describe, expect, it } from "vitest";
import {
  canRedoFloor,
  canUndoFloor,
  COALESCE_WINDOW_MS,
  createEmptyEditorHistory,
  type EditorHistoryEntry,
  floorToSaveInput,
  flowerToUpsertInput,
  MAX_EDITOR_HISTORY,
  pushHistoryEntry,
  redoHistory,
  undoHistory,
} from "../state/editorHistory";
import { MockApiClient } from "../api/MockApiClient";
import { normalizeNorthAngleDeg } from "../api/status";
import type { Floor, SaveFloorplanInput, UpsertFlowerInput } from "../api/types";

function makeFloorplanInput(floorId: string, wallId: string): SaveFloorplanInput {
  return {
    floor_id: floorId,
    vertices: {},
    walls: {
      [wallId]: {
        id: wallId,
        start_vertex_id: "v1",
        end_vertex_id: "v2",
      },
    },
    rooms: {},
    zones: {},
  };
}

function makeFlowerInput(id: string, diameter: number): UpsertFlowerInput {
  return {
    flower_id: id,
    floor_id: "floor_1",
    name: "Monstera",
    x: 1,
    y: 1,
    z: 0,
    diameter_m: diameter,
  };
}

describe("editorHistory", () => {
  it("supports undo and redo transitions cleanly", () => {
    let state = createEmptyEditorHistory();
    expect(canUndoFloor(state, "floor_1")).toBe(false);
    expect(canRedoFloor(state, "floor_1")).toBe(false);

    const e1: EditorHistoryEntry = {
      kind: "floorplan",
      floorId: "floor_1",
      before: makeFloorplanInput("floor_1", "w0"),
      after: makeFloorplanInput("floor_1", "w1"),
      coalesceKey: "floorplan:floor_1",
      timestamp: 1000,
    };
    state = pushHistoryEntry(state, e1);
    expect(canUndoFloor(state, "floor_1")).toBe(true);
    expect(canRedoFloor(state, "floor_1")).toBe(false);

    const undone = undoHistory(state, "floor_1");
    expect(undone.entry).toEqual(e1);
    state = undone.nextState;
    expect(canUndoFloor(state, "floor_1")).toBe(false);
    expect(canRedoFloor(state, "floor_1")).toBe(true);

    const redone = redoHistory(state, "floor_1");
    expect(redone.entry).toEqual(e1);
    state = redone.nextState;
    expect(canUndoFloor(state, "floor_1")).toBe(true);
    expect(canRedoFloor(state, "floor_1")).toBe(false);
  });

  it("caps history per floor at MAX_EDITOR_HISTORY (10)", () => {
    let state = createEmptyEditorHistory();
    for (let i = 0; i < MAX_EDITOR_HISTORY + 5; i++) {
      state = pushHistoryEntry(state, {
        kind: "flower_upsert",
        floorId: "floor_1",
        flowerId: `f_${i}`,
        before: makeFlowerInput(`f_${i}`, 0.3),
        after: makeFlowerInput(`f_${i}`, 0.5),
        coalesceKey: `flower:f_${i}`,
        timestamp: 1000 + i * 2000,
      });
    }

    expect(state.floor_1?.past).toHaveLength(MAX_EDITOR_HISTORY);
    expect(state.floor_1?.past[0]?.coalesceKey).toBe("flower:f_5");
  });

  it("clears redo stack when a new edit is pushed", () => {
    let state = createEmptyEditorHistory();
    state = pushHistoryEntry(state, {
      kind: "flower_upsert",
      floorId: "floor_1",
      flowerId: "f1",
      before: makeFlowerInput("f1", 0.3),
      after: makeFlowerInput("f1", 0.4),
      coalesceKey: "flower:f1",
      timestamp: 1000,
    });
    state = undoHistory(state, "floor_1").nextState;
    expect(canRedoFloor(state, "floor_1")).toBe(true);

    state = pushHistoryEntry(state, {
      kind: "flower_upsert",
      floorId: "floor_1",
      flowerId: "f2",
      before: null,
      after: makeFlowerInput("f2", 0.35),
      coalesceKey: "flower:f2",
      timestamp: 5000,
    });
    expect(canRedoFloor(state, "floor_1")).toBe(false);
  });

  it("coalesces rapid repeated edits to the same key within 600ms", () => {
    let state = createEmptyEditorHistory();
    state = pushHistoryEntry(state, {
      kind: "flower_upsert",
      floorId: "floor_1",
      flowerId: "f1",
      before: makeFlowerInput("f1", 0.3),
      after: makeFlowerInput("f1", 0.35),
      coalesceKey: "flower:f1",
      timestamp: 1000,
    });
    state = pushHistoryEntry(state, {
      kind: "flower_upsert",
      floorId: "floor_1",
      flowerId: "f1",
      before: makeFlowerInput("f1", 0.35),
      after: makeFlowerInput("f1", 0.55),
      coalesceKey: "flower:f1",
      timestamp: 1000 + COALESCE_WINDOW_MS - 100,
    });

    expect(state.floor_1?.past).toHaveLength(1);
    const top = state.floor_1!.past[0]!;
    expect(top.kind).toBe("flower_upsert");
    if (top.kind === "flower_upsert") {
      expect(top.before?.diameter_m).toBe(0.3);
      expect(top.after.diameter_m).toBe(0.55);
    }

    // Outside coalescing window creates a new entry
    state = pushHistoryEntry(state, {
      kind: "flower_upsert",
      floorId: "floor_1",
      flowerId: "f1",
      before: makeFlowerInput("f1", 0.55),
      after: makeFlowerInput("f1", 0.7),
      coalesceKey: "flower:f1",
      timestamp: 1000 + COALESCE_WINDOW_MS * 3,
    });
    expect(state.floor_1?.past).toHaveLength(2);
  });

  it("isolates undo/redo stacks per floor", () => {
    let state = createEmptyEditorHistory();
    state = pushHistoryEntry(state, {
      kind: "floorplan",
      floorId: "floor_1",
      before: makeFloorplanInput("floor_1", "w0"),
      after: makeFloorplanInput("floor_1", "w1"),
      coalesceKey: "floorplan:floor_1",
      timestamp: 1000,
    });

    expect(canUndoFloor(state, "floor_1")).toBe(true);
    expect(canUndoFloor(state, "floor_2")).toBe(false);
  });

  it("normalizes and captures north_angle_deg in floor snapshots and MockApiClient", async () => {
    expect(normalizeNorthAngleDeg(undefined)).toBe(0);
    expect(normalizeNorthAngleDeg(Number.NaN)).toBe(0);
    expect(normalizeNorthAngleDeg(360)).toBe(0);
    expect(normalizeNorthAngleDeg(359.99)).toBe(0);
    expect(normalizeNorthAngleDeg(-90)).toBe(270);
    expect(normalizeNorthAngleDeg(45.26)).toBe(45.3);
    expect(normalizeNorthAngleDeg(405)).toBe(45);

    const floor: Floor = {
      id: "floor_1",
      name: "Ground",
      order: 0,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      north_angle_deg: 135,
      vertices: {},
      walls: {},
      rooms: {},
      zones: {},
    };
    expect(floorToSaveInput(floor).north_angle_deg).toBe(135);

    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();
    const f0 = initial.data.floors[0]!;
    expect(f0.north_angle_deg).toBe(0);

    const updated = await client.saveFloorplan({
      floor_id: f0.id,
      vertices: f0.vertices,
      walls: f0.walls,
      rooms: f0.rooms,
      zones: f0.zones,
      north_angle_deg: -45,
    });
    expect(updated.data.floors[0]!.north_angle_deg).toBe(315);

    // Omitting north_angle_deg preserves existing angle
    const preserved = await client.saveFloorplan({
      floor_id: f0.id,
      vertices: f0.vertices,
      walls: f0.walls,
      rooms: f0.rooms,
      zones: f0.zones,
    });
    expect(preserved.data.floors[0]!.north_angle_deg).toBe(315);
  });

  it("undoes and redoes 2D Inspector plant appearance edits cleanly", async () => {
    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();
    const floorId = initial.data.floors[0]!.id;
    const { flower } = await client.upsertFlower({
      floor_id: floorId,
      name: "Inspector Fern",
      x: 1.5,
      y: 1.5,
      diameter_m: 0.35,
    });

    let history = createEmptyEditorHistory();
    const before = flowerToUpsertInput(flower);
    const updated = await client.upsertFlower({
      ...before,
      plant_archetype: "palm_fern",
      pot_style: "ribbed",
      pot_color: "#8ea18f",
    });
    const after = flowerToUpsertInput(updated.flower);

    history = pushHistoryEntry(history, {
      kind: "flower_upsert",
      floorId,
      flowerId: flower.id,
      before,
      after,
      coalesceKey: `flower:${flower.id}`,
      timestamp: 1000,
    });

    const undone = undoHistory(history, floorId);
    expect(undone.entry?.kind).toBe("flower_upsert");
    if (undone.entry?.kind === "flower_upsert" && undone.entry.before) {
      const restored = await client.upsertFlower(undone.entry.before);
      expect(restored.flower.plant_archetype).toBeUndefined();
      expect(restored.flower.pot_style).toBeUndefined();
      expect(restored.flower.pot_color).toBeUndefined();
    }

    const redone = redoHistory(undone.nextState, floorId);
    expect(redone.entry?.kind).toBe("flower_upsert");
    if (redone.entry?.kind === "flower_upsert") {
      const reapplied = await client.upsertFlower(redone.entry.after);
      expect(reapplied.flower.plant_archetype).toBe("palm_fern");
      expect(reapplied.flower.pot_style).toBe("ribbed");
      expect(reapplied.flower.pot_color).toBe("#8ea18f");
    }
  });
});
