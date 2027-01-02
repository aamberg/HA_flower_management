/**
 * Pure keyboard nudge math and rapid-repeat accumulator for the 2D Floorplan Editor.
 *
 * Arrow keys nudge the selected flower or furniture item by 0.1 m (0.01 m with Shift),
 * rounded to 0.001 m, independent of gridSnap. Rapid key repeats accumulate on the
 * pending position and serialize saves so fast holds never lose steps or spam
 * overlapping requests.
 */

import type {
  Flower,
  PlaceableItem,
  UpsertFlowerInput,
  UpsertPlaceableInput,
} from "../../api/types";
import { getFurnitureItem } from "../../furniture/catalog";
import { computeSnappedFlowerZ, computeSnappedPlaceableZ } from "../../geometry/furnitureSnap";
import { roundMeters } from "../../geometry/planarGraph";
import type { Point2D } from "../../geometry/pointInPolygon";
import { flowerToUpsertInput, placeableToUpsertInput } from "../../state/editorHistory";
import type { EditorSelection } from "./InspectorPanel";

export const NUDGE_STEP_M = 0.1;
export const NUDGE_FINE_STEP_M = 0.01;
export const NUDGE_FLUSH_DELAY_MS = 120;

export interface NudgeKeyLike {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

export interface NudgedPosition {
  x: number;
  y: number;
  z: number;
}

export type PendingNudge =
  | {
      kind: "flower";
      id: string;
      x: number;
      y: number;
      z: number;
      baseFlower: Flower;
      input: UpsertFlowerInput;
    }
  | {
      kind: "furniture";
      id: string;
      x: number;
      y: number;
      z: number;
      baseItem: PlaceableItem;
      input: UpsertPlaceableInput;
    };

/**
 * Return the world-space delta `(dx, dy)` for an Arrow key event, or `null` if
 * the key should not nudge (non-Arrow key or Ctrl/Meta/Alt modifier held).
 */
export function getNudgeDelta(e: NudgeKeyLike): Point2D | null {
  if (e.ctrlKey || e.metaKey || e.altKey) {
    return null;
  }
  const step = e.shiftKey ? NUDGE_FINE_STEP_M : NUDGE_STEP_M;
  switch (e.key) {
    case "ArrowLeft":
      return { x: -step, y: 0 };
    case "ArrowRight":
      return { x: step, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -step };
    case "ArrowDown":
      return { x: 0, y: step };
    default:
      return null;
  }
}

export function computeNudgedFlowerPosition(params: {
  flower: Pick<Flower, "x" | "y" | "z">;
  dx: number;
  dy: number;
  shiftKey: boolean;
  placeables: readonly PlaceableItem[];
}): NudgedPosition {
  const { flower, dx, dy, shiftKey, placeables } = params;
  const nextX = roundMeters(flower.x + dx);
  const nextY = roundMeters(flower.y + dy);
  const nextZ = shiftKey
    ? flower.z
    : computeSnappedFlowerZ({
        prevX: flower.x,
        prevY: flower.y,
        prevZ: flower.z,
        nextX,
        nextY,
        placeables,
      });
  return { x: nextX, y: nextY, z: nextZ };
}

export function computeNudgedPlaceablePosition(params: {
  item: Pick<PlaceableItem, "id" | "catalog_id" | "x" | "y" | "z">;
  dx: number;
  dy: number;
  shiftKey: boolean;
  placeables: readonly PlaceableItem[];
}): NudgedPosition {
  const { item, dx, dy, shiftKey, placeables } = params;
  const nextX = roundMeters(item.x + dx);
  const nextY = roundMeters(item.y + dy);
  const catalog = getFurnitureItem(item.catalog_id);
  const nextZ = computeSnappedPlaceableZ({
    item,
    nextX,
    nextY,
    placeables,
    snapToFurnitureSurface: Boolean(catalog?.snapToFurnitureSurface) && !shiftKey,
    wallSnapped: false,
  });
  return { x: nextX, y: nextY, z: nextZ };
}

export function buildNudgedFlowerInput(flower: Flower, pos: NudgedPosition): UpsertFlowerInput {
  const base = flowerToUpsertInput(flower);
  return {
    ...base,
    x: pos.x,
    y: pos.y,
    z: pos.z,
  };
}

export function buildNudgedPlaceableInput(
  item: PlaceableItem,
  pos: NudgedPosition,
): UpsertPlaceableInput {
  const base = placeableToUpsertInput(item);
  return {
    ...base,
    x: pos.x,
    y: pos.y,
    z: pos.z,
  };
}

export interface EditorNudgeControllerOptions {
  getFlowers: () => readonly Flower[];
  getPlaceables: () => readonly PlaceableItem[];
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  onUpsertPlaceable?: (input: UpsertPlaceableInput) => Promise<PlaceableItem | null>;
  onPreview?: (entry: PendingNudge) => void;
  onRevert?: (entry: PendingNudge) => void;
  isMounted?: () => boolean;
  flushDelayMs?: number;
  setTimer?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}

export interface EditorNudgeController {
  nudge: (e: NudgeKeyLike, selection: EditorSelection) => boolean;
  flush: () => void;
  cancel: () => void;
  dispose: () => void;
  hasPending: () => boolean;
}

function getBasePending(
  pending: PendingNudge | null,
  lastSent: PendingNudge | null,
  kind: "flower" | "furniture",
  id: string,
): PendingNudge | null {
  if (pending && pending.kind === kind && pending.id === id) {
    return pending;
  }
  if (lastSent && lastSent.kind === kind && lastSent.id === id) {
    return lastSent;
  }
  return null;
}

export function createEditorNudgeController(
  options: EditorNudgeControllerOptions,
): EditorNudgeController {
  const flushDelayMs = options.flushDelayMs ?? NUDGE_FLUSH_DELAY_MS;
  const setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));
  const isMounted = options.isMounted ?? (() => true);

  let pending: PendingNudge | null = null;
  let lastSent: PendingNudge | null = null;
  let inFlight = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const stopTimer = () => {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  };

  const scheduleFlush = () => {
    stopTimer();
    timerId = setTimer(() => {
      timerId = null;
      flush();
    }, flushDelayMs);
  };

  const handleSaveSettled = (saved: boolean, sent: PendingNudge) => {
    inFlight = false;
    lastSent = null;
    if (!saved) {
      const hasFollowUpForSame =
        pending !== null && pending.kind === sent.kind && pending.id === sent.id;
      if (hasFollowUpForSame) {
        pending = null;
      }
      if (isMounted()) {
        options.onRevert?.(sent);
      }
      if (pending !== null && isMounted()) {
        flush();
      }
      return;
    }
    if (pending !== null) {
      flush();
    }
  };

  const flush = () => {
    stopTimer();
    if (!pending || inFlight) {
      return;
    }
    const toSave = pending;
    pending = null;
    lastSent = toSave;
    inFlight = true;

    const promise =
      toSave.kind === "flower"
        ? options.onUpsertFlower(toSave.input).then((res) => res !== null)
        : options.onUpsertPlaceable
          ? options.onUpsertPlaceable(toSave.input).then((res) => res !== null)
          : Promise.resolve(false);

    void promise
      .then((ok) => {
        handleSaveSettled(ok, toSave);
      })
      .catch(() => {
        handleSaveSettled(false, toSave);
      });
  };

  const nudgeFlower = (flowerId: string, delta: Point2D, shiftKey: boolean): boolean => {
    const flower = options.getFlowers().find((f) => f.id === flowerId);
    if (!flower) return false;
    if (pending && (pending.kind !== "flower" || pending.id !== flowerId)) {
      flush();
    }
    const base = getBasePending(pending, lastSent, "flower", flowerId);
    const prev = base ? { x: base.x, y: base.y, z: base.z } : flower;
    const pos = computeNudgedFlowerPosition({
      flower: prev,
      dx: delta.x,
      dy: delta.y,
      shiftKey,
      placeables: options.getPlaceables(),
    });
    const entry: PendingNudge = {
      kind: "flower",
      id: flowerId,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      baseFlower: base?.kind === "flower" ? base.baseFlower : flower,
      input: buildNudgedFlowerInput(flower, pos),
    };
    pending = entry;
    options.onPreview?.(entry);
    scheduleFlush();
    return true;
  };

  const nudgeFurniture = (itemId: string, delta: Point2D, shiftKey: boolean): boolean => {
    if (!options.onUpsertPlaceable) return false;
    const item = options.getPlaceables().find((p) => p.id === itemId && p.kind === "furniture");
    if (!item) return false;
    if (pending && (pending.kind !== "furniture" || pending.id !== itemId)) {
      flush();
    }
    const base = getBasePending(pending, lastSent, "furniture", itemId);
    const prev = base
      ? { id: item.id, catalog_id: item.catalog_id, x: base.x, y: base.y, z: base.z }
      : item;
    const pos = computeNudgedPlaceablePosition({
      item: prev,
      dx: delta.x,
      dy: delta.y,
      shiftKey,
      placeables: options.getPlaceables(),
    });
    const entry: PendingNudge = {
      kind: "furniture",
      id: itemId,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      baseItem: base?.kind === "furniture" ? base.baseItem : item,
      input: buildNudgedPlaceableInput(item, pos),
    };
    pending = entry;
    options.onPreview?.(entry);
    scheduleFlush();
    return true;
  };

  const nudge = (e: NudgeKeyLike, selection: EditorSelection): boolean => {
    if (!selection || (selection.kind !== "flower" && selection.kind !== "furniture")) {
      return false;
    }
    const delta = getNudgeDelta(e);
    if (!delta) {
      return false;
    }
    return selection.kind === "flower"
      ? nudgeFlower(selection.id, delta, e.shiftKey)
      : nudgeFurniture(selection.id, delta, e.shiftKey);
  };

  const cancel = () => {
    stopTimer();
    pending = null;
  };

  const dispose = () => {
    flush();
    stopTimer();
  };

  return {
    nudge,
    flush,
    cancel,
    dispose,
    hasPending: () => pending !== null,
  };
}
