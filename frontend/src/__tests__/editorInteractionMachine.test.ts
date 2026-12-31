import { describe, expect, it, vi } from "vitest";
import type { Flower, PlaceableItem } from "../api/types";
import {
  createEditorInteractionMachine,
  formatFlowerNodeTransform,
  formatFurnitureNodeTransform,
} from "../components/editor/editorInteractionMachine";
import {
  getInteractionPointerId,
  type InteractionState,
  isPointerDragInteraction,
  shouldRenderInteraction,
} from "../components/editor/editorInteractionTypes";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower-1",
    data_version: 1,
    floor_id: "floor-1",
    room_id: null,
    zone_id: null,
    name: "Monstera",
    x: 1.5,
    y: 2.0,
    z: 0,
    diameter_m: 0.35,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeFurniture(overrides: Partial<PlaceableItem> = {}): PlaceableItem {
  return {
    id: "furn-1",
    kind: "furniture",
    floor_id: "floor-1",
    room_id: null,
    catalog_id: "wall_shelf",
    x: 2.0,
    y: 3.0,
    z: 1.2,
    rotation_rad: Math.PI / 2,
    width_m: 1.0,
    depth_m: 0.3,
    height_m: 0.05,
    can_place_flowers: true,
    can_wall_mount: true,
    metadata: {},
    ...overrides,
  };
}

function createHarness() {
  const renderHistory: InteractionState[] = [];
  const capturedPointers: number[] = [];
  const releasedPointers: number[] = [];
  const restoredPans: Array<{ x: number; y: number }> = [];
  const restoredPinches: Array<{ pan: { x: number; y: number }; zoom: number }> = [];
  const onCancelExtra = vi.fn();

  let nextRafId = 1;
  const rafQueue = new Map<number, () => void>();
  const scheduleRaf = vi.fn((cb: () => void) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  });
  const cancelRaf = vi.fn((id: number) => {
    rafQueue.delete(id);
  });
  const flushRaf = () => {
    const entries = Array.from(rafQueue.entries());
    rafQueue.clear();
    for (const [, cb] of entries) {
      cb();
    }
  };

  const machine = createEditorInteractionMachine({
    onRenderStateChange: (s) => renderHistory.push(s),
    getLiveScale: () => 80,
    capturePointer: (id) => capturedPointers.push(id),
    releasePointer: (id) => releasedPointers.push(id),
    restorePan: (pan) => restoredPans.push(pan),
    restorePinchViewport: (pan, zoom) => restoredPinches.push({ pan, zoom }),
    onCancelExtra,
    scheduleRaf,
    cancelRaf,
  });

  return {
    machine,
    renderHistory,
    capturedPointers,
    releasedPointers,
    restoredPans,
    restoredPinches,
    onCancelExtra,
    scheduleRaf,
    cancelRaf,
    rafQueue,
    flushRaf,
  };
}

describe("editorInteractionTypes predicates", () => {
  it("classifies pointer drags vs click/idle modes accurately", () => {
    expect(isPointerDragInteraction({ kind: "idle" })).toBe(false);
    expect(
      isPointerDragInteraction({ kind: "wallChain", anchor: { x: 0, y: 0 }, typedLength: "" }),
    ).toBe(false);
    expect(isPointerDragInteraction({ kind: "zonePoly", points: [{ x: 0, y: 0 }] })).toBe(false);

    expect(
      isPointerDragInteraction({ kind: "dragVertex", pointerId: 1, vertexId: "v1", x: 1, y: 2 }),
    ).toBe(true);
    expect(
      getInteractionPointerId({ kind: "dragVertex", pointerId: 42, vertexId: "v1", x: 1, y: 2 }),
    ).toBe(42);
    expect(
      shouldRenderInteraction({
        kind: "dragFurniture",
        pointerId: 1,
        item: makeFurniture(),
        node: null,
        started: true,
        pointerType: "mouse",
        isSnappedRender: false,
        x: 2,
        y: 3,
        rotationRad: 0,
        offsetX: 0,
        offsetY: 0,
        startClientX: 0,
        startClientY: 0,
      }),
    ).toBe(false);
  });
});

describe("createEditorInteractionMachine", () => {
  it("enforces mutual exclusivity: starting a new drag cancels and restores the prior drag", () => {
    const h = createHarness();
    const flower = makeFlower({ x: 1, y: 2 });
    const flowerNode = { setAttribute: vi.fn() };

    h.machine.beginInteraction({
      kind: "dragFlower",
      pointerId: 10,
      flower,
      node: flowerNode,
      started: true,
      pointerType: "mouse",
      x: 4,
      y: 5,
      startClientX: 100,
      startClientY: 100,
    });
    expect(h.capturedPointers).toEqual([10]);

    // Queue a rAF for the flower drag, then start a middle-click pan before rAF fires
    const staleRafFn = vi.fn();
    h.machine.scheduleDragRaf(staleRafFn);

    h.machine.beginInteraction({
      kind: "pan",
      pointerId: 11,
      startScreenX: 50,
      startScreenY: 60,
      origPanX: 10,
      origPanY: 20,
    });

    expect(h.machine.getState().kind).toBe("pan");
    expect(h.cancelRaf).toHaveBeenCalledTimes(1);
    expect(flowerNode.setAttribute).toHaveBeenCalledWith(
      "transform",
      formatFlowerNodeTransform(1, 2, 80),
    );
    expect(h.releasedPointers).toEqual([10]);
    expect(h.capturedPointers).toEqual([10, 11]);

    // Flushing rAF must NOT run the cancelled flower drag callback
    h.flushRaf();
    expect(staleRafFn).not.toHaveBeenCalled();

    // Finishing commits ONLY the active pan
    const finished = h.machine.finishInteraction(11);
    expect(finished.kind).toBe("pan");
    expect(h.machine.getState().kind).toBe("idle");
    expect(h.releasedPointers).toEqual([10, 11]);
  });

  it("cancelInteraction clears all transient drag modes, rAFs, pointers, and imperative DOM transforms", () => {
    const h = createHarness();
    const item = makeFurniture({ x: 2, y: 3, rotation_rad: Math.PI / 2 });
    const furnNode = { setAttribute: vi.fn() };

    h.machine.activePointers.set(1, { x: 10, y: 10 });
    h.machine.beginInteraction({
      kind: "dragFurniture",
      pointerId: 7,
      item,
      node: furnNode,
      started: true,
      pointerType: "pen",
      isSnappedRender: true,
      x: 5,
      y: 6,
      rotationRad: 0,
      snappedWallId: "wall-1",
      offsetX: 0,
      offsetY: 0,
      startClientX: 0,
      startClientY: 0,
    });
    expect(h.renderHistory.at(-1)?.kind).toBe("dragFurniture");

    const queuedCallback = vi.fn();
    h.machine.scheduleDragRaf(queuedCallback);

    h.machine.cancelInteraction();

    expect(h.machine.getState().kind).toBe("idle");
    expect(h.renderHistory.at(-1)?.kind).toBe("idle");
    expect(h.machine.activePointers.size).toBe(0);
    expect(h.releasedPointers).toContain(7);
    expect(h.releasedPointers).toContain(1);
    expect(h.onCancelExtra).toHaveBeenCalledTimes(1);
    expect(furnNode.setAttribute).toHaveBeenCalledWith(
      "transform",
      formatFurnitureNodeTransform(2, 3, Math.PI / 2, 80),
    );

    h.flushRaf();
    expect(queuedCallback).not.toHaveBeenCalled();
  });

  it("restores pan and pinch viewports on cancelInteraction", () => {
    const h = createHarness();

    h.machine.beginInteraction({
      kind: "pan",
      pointerId: 3,
      startScreenX: 0,
      startScreenY: 0,
      origPanX: 120,
      origPanY: 85,
    });
    h.machine.cancelInteraction();
    expect(h.restoredPans).toEqual([{ x: 120, y: 85 }]);

    h.machine.beginInteraction(
      {
        kind: "pinch",
        pointerIds: [4, 5],
        startP1: { x: 0, y: 0 },
        startP2: { x: 100, y: 0 },
        startPan: { x: 40, y: 50 },
        startZoom: 1.25,
      },
      { preserveTouchPointers: true },
    );
    expect(h.capturedPointers).toEqual([3, 4, 5]);
    h.machine.cancelInteraction();
    expect(h.restoredPinches).toEqual([{ pan: { x: 40, y: 50 }, zoom: 1.25 }]);
    expect(h.releasedPointers).toEqual([3, 4, 5]);
  });

  it("immediately clears wall-snapped React render state when furniture leaves wall-snap", () => {
    const h = createHarness();
    const item = makeFurniture();

    h.machine.beginInteraction({
      kind: "dragFurniture",
      pointerId: 2,
      item,
      node: null,
      started: false,
      pointerType: "mouse",
      isSnappedRender: false,
      x: item.x,
      y: item.y,
      rotationRad: item.rotation_rad,
      offsetX: 0,
      offsetY: 0,
      startClientX: 0,
      startClientY: 0,
    });
    // Imperative start emits no React render state changes
    expect(h.renderHistory).toHaveLength(0);

    // Snap to a wall -> deferred React render updates draggingFurniture
    const snapped: Extract<InteractionState, { kind: "dragFurniture" }> = {
      kind: "dragFurniture",
      pointerId: 2,
      item,
      node: null,
      started: true,
      pointerType: "mouse",
      isSnappedRender: true,
      x: 4.0,
      y: 0.15,
      rotationRad: 0,
      snappedWallId: "w-1",
      offsetX: 0,
      offsetY: 0,
      startClientX: 0,
      startClientY: 0,
    };
    h.machine.updateInteraction(snapped, { deferRender: true });
    h.flushRaf();
    expect(h.renderHistory).toHaveLength(1);
    expect(h.renderHistory[0]?.kind).toBe("dragFurniture");

    // Drag away from wall -> immediately clears React draggingFurniture to idle
    h.machine.updateInteraction({
      ...snapped,
      x: 4.0,
      y: 2.0,
      rotationRad: item.rotation_rad,
      snappedWallId: undefined,
      isSnappedRender: false,
    });
    expect(h.renderHistory).toHaveLength(2);
    expect(h.renderHistory[1]?.kind).toBe("idle");

    // Further unsnapped moves do NOT cause redundant React renders
    h.machine.updateInteraction({
      ...snapped,
      x: 4.2,
      y: 2.2,
      rotationRad: item.rotation_rad,
      snappedWallId: undefined,
      isSnappedRender: false,
    });
    expect(h.renderHistory).toHaveLength(2);
  });

  it("cancels queued deferRender rAF on finishInteraction so state is never resurrected", () => {
    const h = createHarness();

    h.machine.beginInteraction({
      kind: "dragVertex",
      pointerId: 9,
      vertexId: "v1",
      x: 0,
      y: 0,
    });
    expect(h.renderHistory).toHaveLength(1);

    // Move vertex with deferRender: true (queues rAF)
    h.machine.updateInteraction(
      { kind: "dragVertex", pointerId: 9, vertexId: "v1", x: 3.5, y: 4.5 },
      { deferRender: true },
    );

    // Pointerup happens BEFORE rAF fires
    const finished = h.machine.finishInteraction(9);
    expect(finished).toEqual({
      kind: "dragVertex",
      pointerId: 9,
      vertexId: "v1",
      x: 3.5,
      y: 4.5,
    });
    expect(h.machine.getState().kind).toBe("idle");
    expect(h.renderHistory.at(-1)?.kind).toBe("idle");

    // Flushing rAF must NOT resurrect dragVertex
    h.flushRaf();
    expect(h.renderHistory.at(-1)?.kind).toBe("idle");
  });

  it("guards async placements against double-clicks and invalidates on cancel/floor switch", () => {
    const h = createHarness();

    const first = h.machine.beginAsyncPlacement();
    expect(first).not.toBeNull();
    expect(h.machine.isAsyncPlacementValid(first!)).toBe(true);

    // Rapid second click while first is in-flight is blocked
    expect(h.machine.beginAsyncPlacement()).toBeNull();

    // Cancelling (Escape / floor switch / tool switch / Undo) invalidates the in-flight request
    h.machine.cancelInteraction();
    expect(h.machine.isAsyncPlacementValid(first!)).toBe(false);

    // A new placement can now begin cleanly
    const second = h.machine.beginAsyncPlacement();
    expect(second).not.toBeNull();
    expect(h.machine.isAsyncPlacementValid(second!)).toBe(true);

    // Old .finally() calling endAsyncPlacement(first.token) must not clobber second
    h.machine.endAsyncPlacement(first!.token);
    expect(h.machine.isAsyncPlacementValid(second!)).toBe(true);
    expect(h.machine.beginAsyncPlacement()).toBeNull();

    // Completing second unlocks placements again
    h.machine.endAsyncPlacement(second!.token);
    expect(h.machine.beginAsyncPlacement()).not.toBeNull();
  });
});
