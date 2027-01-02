/**
 * Pure per-floor 10-step Undo / Redo history engine for the 2D Floorplan Editor.
 *
 * Covers floorplan geometry/metadata (walls, vertices, rooms, openings, zones),
 * furniture/placeables, and flowers (add/move/resize/rename/delete). Rapid edits
 * to the same target within COALESCE_WINDOW_MS collapse into a single undo step.
 */

import type {
  Floor,
  Flower,
  PlaceableItem,
  SaveFloorplanInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
} from "../api/types";

export const MAX_EDITOR_HISTORY = 10;
export const COALESCE_WINDOW_MS = 600;

export type EditorHistoryEntry =
  | {
      kind: "floorplan";
      floorId: string;
      before: SaveFloorplanInput;
      after: SaveFloorplanInput;
      coalesceKey: string;
      timestamp: number;
    }
  | {
      kind: "flower_upsert";
      floorId: string;
      flowerId: string;
      /** null when the flower was newly created by this action. */
      before: UpsertFlowerInput | null;
      after: UpsertFlowerInput;
      coalesceKey: string;
      timestamp: number;
    }
  | {
      kind: "flower_delete";
      floorId: string;
      flowerId: string;
      before: UpsertFlowerInput;
      coalesceKey: string;
      timestamp: number;
    }
  | {
      kind: "placeable_upsert";
      floorId: string;
      placeableId: string;
      /** null when the placeable was newly created by this action. */
      before: UpsertPlaceableInput | null;
      after: UpsertPlaceableInput;
      coalesceKey: string;
      timestamp: number;
    }
  | {
      kind: "placeable_delete";
      floorId: string;
      placeableId: string;
      before: UpsertPlaceableInput;
      coalesceKey: string;
      timestamp: number;
    };

export interface FloorHistoryStack {
  past: EditorHistoryEntry[];
  future: EditorHistoryEntry[];
}

export type EditorHistoryState = Record<string, FloorHistoryStack>;

export function cloneSnapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function floorToSaveInput(floor: Floor): SaveFloorplanInput {
  return cloneSnapshot({
    floor_id: floor.id,
    vertices: floor.vertices,
    walls: floor.walls,
    rooms: floor.rooms,
    zones: floor.zones ?? {},
    north_angle_deg: floor.north_angle_deg ?? 0,
  });
}

export function flowerToUpsertInput(flower: Flower): UpsertFlowerInput {
  return cloneSnapshot({
    flower_id: flower.id,
    floor_id: flower.floor_id,
    name: flower.name,
    species: flower.species ?? null,
    x: flower.x,
    y: flower.y,
    z: flower.z,
    diameter_m: flower.diameter_m,
    height_m: flower.height_m ?? null,
    watering_interval_days: flower.watering_interval_days,
    adaptive_watering_enabled: Boolean(flower.adaptive_watering_enabled),
    auto_water_detection_enabled: Boolean(flower.auto_water_detection_enabled),
    due_soon_hours: flower.due_soon_hours,
    moisture_entity_id: flower.moisture_entity_id,
    moisture_low_threshold: flower.moisture_low_threshold,
    care_info: flower.care_info,
    nfc_tag_id: flower.nfc_tag_id ?? null,
    plant_archetype: flower.plant_archetype ?? null,
    pot_style: flower.pot_style ?? null,
    pot_color: flower.pot_color ?? null,
  });
}

export function placeableToUpsertInput(item: PlaceableItem): UpsertPlaceableInput {
  return cloneSnapshot({
    placeable_id: item.id,
    kind: item.kind,
    floor_id: item.floor_id,
    catalog_id: item.catalog_id ?? null,
    x: item.x,
    y: item.y,
    z: item.z ?? 0,
    rotation_rad: item.rotation_rad,
    width_m: item.width_m,
    depth_m: item.depth_m,
    height_m: item.height_m,
    color: item.color ?? null,
    can_place_flowers: item.can_place_flowers,
    can_wall_mount: item.can_wall_mount,
    label: item.label ?? null,
    metadata: item.metadata ?? {},
  });
}

export function createEmptyEditorHistory(): EditorHistoryState {
  return {};
}

function getStack(state: EditorHistoryState, floorId: string): FloorHistoryStack {
  return state[floorId] ?? { past: [], future: [] };
}

/**
 * Push a new reversible action onto a floor's undo stack.
 * Clears redo stack, coalesces rapid repeated edits to the same key within
 * COALESCE_WINDOW_MS, and enforces MAX_EDITOR_HISTORY.
 */
export function pushHistoryEntry(
  state: EditorHistoryState,
  entry: EditorHistoryEntry,
  maxHistory: number = MAX_EDITOR_HISTORY,
  coalesceWindowMs: number = COALESCE_WINDOW_MS,
): EditorHistoryState {
  const stack = getStack(state, entry.floorId);
  const top = stack.past[stack.past.length - 1];

  const canCoalesce =
    top !== undefined &&
    top.kind === entry.kind &&
    (entry.kind === "floorplan" ||
      entry.kind === "flower_upsert" ||
      entry.kind === "placeable_upsert") &&
    top.coalesceKey === entry.coalesceKey &&
    entry.timestamp - top.timestamp >= 0 &&
    entry.timestamp - top.timestamp <= coalesceWindowMs;

  let nextPast: EditorHistoryEntry[];
  if (canCoalesce && top) {
    const merged: EditorHistoryEntry =
      entry.kind === "floorplan" && top.kind === "floorplan"
        ? { ...top, after: entry.after, timestamp: entry.timestamp }
        : entry.kind === "flower_upsert" && top.kind === "flower_upsert"
          ? { ...top, after: entry.after, timestamp: entry.timestamp }
          : entry.kind === "placeable_upsert" && top.kind === "placeable_upsert"
            ? { ...top, after: entry.after, timestamp: entry.timestamp }
            : entry;
    nextPast = [...stack.past.slice(0, -1), merged];
  } else {
    nextPast = [...stack.past, entry];
  }

  if (nextPast.length > maxHistory) {
    nextPast = nextPast.slice(nextPast.length - maxHistory);
  }

  return {
    ...state,
    [entry.floorId]: {
      past: nextPast,
      future: [],
    },
  };
}

export function undoHistory(
  state: EditorHistoryState,
  floorId: string,
): { nextState: EditorHistoryState; entry: EditorHistoryEntry | null } {
  const stack = getStack(state, floorId);
  if (stack.past.length === 0) {
    return { nextState: state, entry: null };
  }
  const entry = stack.past[stack.past.length - 1]!;
  return {
    entry,
    nextState: {
      ...state,
      [floorId]: {
        past: stack.past.slice(0, -1),
        future: [entry, ...stack.future],
      },
    },
  };
}

export function redoHistory(
  state: EditorHistoryState,
  floorId: string,
): { nextState: EditorHistoryState; entry: EditorHistoryEntry | null } {
  const stack = getStack(state, floorId);
  if (stack.future.length === 0) {
    return { nextState: state, entry: null };
  }
  const entry = stack.future[0]!;
  return {
    entry,
    nextState: {
      ...state,
      [floorId]: {
        past: [...stack.past, entry],
        future: stack.future.slice(1),
      },
    },
  };
}

export function canUndoFloor(state: EditorHistoryState, floorId: string): boolean {
  return (state[floorId]?.past.length ?? 0) > 0;
}

export function canRedoFloor(state: EditorHistoryState, floorId: string): boolean {
  return (state[floorId]?.future.length ?? 0) > 0;
}
