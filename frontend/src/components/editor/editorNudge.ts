/**
 * Pure keyboard nudge math and rapid-repeat accumulator for the 2D Floorplan Editor.
 *
 * Arrow keys nudge the selected flower or furniture item by 0.1 m (0.01 m with Shift),
 * rounded to 0.001 m, independent of gridSnap. Rapid key repeats accumulate on the
 * pending queue (FIFO across items, coalesced per item) and serialize saves so fast
 * holds never lose steps or spam overlapping requests.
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

type SaveResult =
  | { ok: true; kind: "flower"; saved: Flower }
  | { ok: true; kind: "furniture"; saved: PlaceableItem }
  | { ok: false };

function entryKey(kind: "flower" | "furniture", id: string): string {
  return `${kind}:${id}`;
}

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
  cancel: (target?: { kind: "flower" | "furniture"; id: string }) => void;
  revertPending: () => boolean;
  whenIdle: () => Promise<void>;
  dispose: () => void;
  hasPending: () => boolean;
  isInFlight: () => boolean;
}

export function createEditorNudgeController(
  options: EditorNudgeControllerOptions,
): EditorNudgeController {
  const flushDelayMs = options.flushDelayMs ?? NUDGE_FLUSH_DELAY_MS;
  const setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));
  const isMounted = options.isMounted ?? (() => true);

  // FIFO queue keyed by `${kind}:${id}` so repeated nudges on the same item
  // coalesce in place without ever dropping another item's queued nudge.
  const pendingQueue = new Map<string, PendingNudge>();
  let lastSent: PendingNudge | null = null;
  let inFlight = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let idleWaiters: Array<() => void> = [];

  const stopTimer = () => {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  };

  const resolveIdleWaiters = () => {
    if (inFlight || pendingQueue.size > 0) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) {
      resolve();
    }
  };

  const getBasePending = (kind: "flower" | "furniture", id: string): PendingNudge | null => {
    const queued = pendingQueue.get(entryKey(kind, id));
    if (queued) {
      return queued;
    }
    if (lastSent && lastSent.kind === kind && lastSent.id === id) {
      return lastSent;
    }
    return null;
  };

  const scheduleFlush = () => {
    stopTimer();
    timerId = setTimer(() => {
      timerId = null;
      flush();
    }, flushDelayMs);
  };

  const handleSaveSettled = (result: SaveResult, sent: PendingNudge) => {
    inFlight = false;
    lastSent = null;
    const key = entryKey(sent.kind, sent.id);

    if (!result.ok) {
      pendingQueue.delete(key);
      if (isMounted()) {
        options.onRevert?.(sent);
      }
    } else {
      const followUp = pendingQueue.get(key);
      if (followUp) {
        if (result.kind === "flower" && followUp.kind === "flower") {
          pendingQueue.set(key, { ...followUp, baseFlower: result.saved });
        } else if (result.kind === "furniture" && followUp.kind === "furniture") {
          pendingQueue.set(key, { ...followUp, baseItem: result.saved });
        }
      }
    }

    if (pendingQueue.size > 0) {
      flush();
    } else {
      resolveIdleWaiters();
    }
  };

  const flush = () => {
    stopTimer();
    if (pendingQueue.size === 0 || inFlight) {
      return;
    }
    const first = pendingQueue.entries().next();
    if (first.done) {
      return;
    }
    const [key, toSave] = first.value;
    pendingQueue.delete(key);
    lastSent = toSave;
    inFlight = true;

    const promise: Promise<SaveResult> =
      toSave.kind === "flower"
        ? options
            .onUpsertFlower(toSave.input)
            .then(
              (saved): SaveResult => (saved ? { ok: true, kind: "flower", saved } : { ok: false }),
            )
        : options.onUpsertPlaceable
          ? options
              .onUpsertPlaceable(toSave.input)
              .then(
                (saved): SaveResult =>
                  saved ? { ok: true, kind: "furniture", saved } : { ok: false },
              )
          : Promise.resolve<SaveResult>({ ok: false });

    void promise
      .then((result) => {
        handleSaveSettled(result, toSave);
      })
      .catch(() => {
        handleSaveSettled({ ok: false }, toSave);
      });
  };

  const enqueueDifferentItemCheck = (nextKey: string) => {
    if (pendingQueue.size > 0 && !pendingQueue.has(nextKey) && !inFlight) {
      flush();
    }
  };

  const nudgeFlower = (flowerId: string, delta: Point2D, shiftKey: boolean): boolean => {
    const flower = options.getFlowers().find((f) => f.id === flowerId);
    if (!flower) return false;
    const key = entryKey("flower", flowerId);
    enqueueDifferentItemCheck(key);
    const base = getBasePending("flower", flowerId);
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
    pendingQueue.set(key, entry);
    options.onPreview?.(entry);
    scheduleFlush();
    return true;
  };

  const nudgeFurniture = (itemId: string, delta: Point2D, shiftKey: boolean): boolean => {
    if (!options.onUpsertPlaceable) return false;
    const item = options.getPlaceables().find((p) => p.id === itemId && p.kind === "furniture");
    if (!item) return false;
    const key = entryKey("furniture", itemId);
    enqueueDifferentItemCheck(key);
    const base = getBasePending("furniture", itemId);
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
    pendingQueue.set(key, entry);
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

  const cancel = (target?: { kind: "flower" | "furniture"; id: string }) => {
    if (target) {
      pendingQueue.delete(entryKey(target.kind, target.id));
      if (pendingQueue.size === 0) {
        stopTimer();
        resolveIdleWaiters();
      }
      return;
    }
    stopTimer();
    pendingQueue.clear();
    resolveIdleWaiters();
  };

  const revertPending = (): boolean => {
    if (pendingQueue.size === 0) {
      return false;
    }
    stopTimer();
    const reverted = [...pendingQueue.values()];
    pendingQueue.clear();
    if (isMounted()) {
      for (const entry of reverted) {
        options.onRevert?.(entry);
      }
    }
    resolveIdleWaiters();
    return true;
  };

  const whenIdle = (): Promise<void> => {
    if (!inFlight && pendingQueue.size === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      idleWaiters.push(resolve);
    });
  };

  const dispose = () => {
    flush();
    stopTimer();
  };

  return {
    nudge,
    flush,
    cancel,
    revertPending,
    whenIdle,
    dispose,
    hasPending: () => pendingQueue.size > 0,
    isInFlight: () => inFlight,
  };
}
