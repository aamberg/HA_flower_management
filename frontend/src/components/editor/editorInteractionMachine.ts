import type { FloorBlueprint, Flower, PlaceableItem } from "../../api/types";
import type { Point2D } from "../../geometry/pointInPolygon";
import {
  getInteractionPointerId,
  IDLE_INTERACTION_STATE,
  type ImperativeTransformTarget,
  type InteractionState,
  shouldRenderInteraction,
} from "./editorInteractionTypes";

export function formatFlowerNodeTransform(x: number, y: number, liveScale: number): string {
  return `translate(${x * liveScale}, ${y * liveScale})`;
}

export function formatBlueprintNodeTransform(
  offsetX: number,
  offsetY: number,
  liveScale: number,
): string {
  return `translate(${offsetX * liveScale}, ${offsetY * liveScale})`;
}

export function formatFurnitureNodeTransform(
  x: number,
  y: number,
  rotationRad: number,
  liveScale: number,
): string {
  const rotDeg = (rotationRad * 180) / Math.PI;
  return `translate(${x * liveScale}, ${y * liveScale}) rotate(${rotDeg}) scale(${liveScale})`;
}

export function restoreFlowerNodeTransform(
  node: ImperativeTransformTarget | null,
  flower: Pick<Flower, "x" | "y">,
  liveScale: number,
): void {
  node?.setAttribute("transform", formatFlowerNodeTransform(flower.x, flower.y, liveScale));
}

export function restoreBlueprintNodeTransform(
  node: ImperativeTransformTarget | null,
  blueprint: Pick<FloorBlueprint, "offset_x_m" | "offset_y_m">,
  liveScale: number,
): void {
  node?.setAttribute(
    "transform",
    formatBlueprintNodeTransform(blueprint.offset_x_m, blueprint.offset_y_m, liveScale),
  );
}

export function restoreFurnitureNodeTransform(
  node: ImperativeTransformTarget | null,
  item: Pick<PlaceableItem, "x" | "y" | "rotation_rad">,
  liveScale: number,
): void {
  node?.setAttribute(
    "transform",
    formatFurnitureNodeTransform(item.x, item.y, item.rotation_rad, liveScale),
  );
}

export interface AsyncPlacementGuard {
  token: number;
  epoch: number;
}

export interface EditorInteractionMachineOptions {
  onRenderStateChange: (renderState: InteractionState) => void;
  getLiveScale: () => number;
  capturePointer: (pointerId: number) => void;
  releasePointer: (pointerId: number) => void;
  restorePan: (pan: Point2D) => void;
  restorePinchViewport: (pan: Point2D, zoom: number) => void;
  onCancelExtra?: () => void;
  scheduleRaf?: (callback: () => void) => number;
  cancelRaf?: (id: number) => void;
}

export interface BeginInteractionOptions {
  /** Keep tracked touch pointers when transitioning into a 2-finger pinch. */
  preserveTouchPointers?: boolean;
  /** Skip restoring pan to origPan when handing off directly from pan to pinch. */
  skipRestorePan?: boolean;
}

export interface UpdateInteractionOptions {
  /** Update machine state synchronously, but coalesce the React render update in rAF. */
  deferRender?: boolean;
}

export interface EditorInteractionMachine {
  readonly activePointers: Map<number, Point2D>;
  getState: () => InteractionState;
  scheduleDragRaf: (action: () => void) => void;
  cancelPendingRaf: () => void;
  beginInteraction: (next: InteractionState, options?: BeginInteractionOptions) => void;
  updateInteraction: (next: InteractionState, options?: UpdateInteractionOptions) => void;
  finishInteraction: (releasedPointerId?: number | null) => InteractionState;
  cancelInteraction: () => void;
  beginAsyncPlacement: () => AsyncPlacementGuard | null;
  isAsyncPlacementValid: (guard: AsyncPlacementGuard) => boolean;
  endAsyncPlacement: (token: number) => void;
  invalidateAsyncPlacements: () => void;
  dispose: () => void;
}

export function createEditorInteractionMachine({
  onRenderStateChange,
  getLiveScale,
  capturePointer,
  releasePointer,
  restorePan,
  restorePinchViewport,
  onCancelExtra,
  scheduleRaf = (cb) => requestAnimationFrame(cb),
  cancelRaf = (id) => cancelAnimationFrame(id),
}: EditorInteractionMachineOptions): EditorInteractionMachine {
  let state: InteractionState = IDLE_INTERACTION_STATE;
  let lastRenderedKind: InteractionState["kind"] = "idle";
  const activePointers = new Map<number, Point2D>();

  let pendingRafId: number | null = null;
  let pendingRafAction: (() => void) | null = null;

  let placementEpoch = 0;
  let nextPlacementToken = 0;
  let activePlacementToken: number | null = null;

  const cancelPendingRaf = () => {
    if (pendingRafId !== null) {
      cancelRaf(pendingRafId);
      pendingRafId = null;
    }
    pendingRafAction = null;
  };

  const scheduleDragRaf = (action: () => void) => {
    pendingRafAction = action;
    if (pendingRafId === null) {
      pendingRafId = scheduleRaf(() => {
        pendingRafId = null;
        const fn = pendingRafAction;
        pendingRafAction = null;
        fn?.();
      });
    }
  };

  const syncRenderState = (next: InteractionState) => {
    const projected = shouldRenderInteraction(next)
      ? next
      : (next.kind === "pan" || next.kind === "pinch") && next.resumeCalibration
        ? next.resumeCalibration
        : IDLE_INTERACTION_STATE;
    if (projected.kind === "idle" && lastRenderedKind === "idle") {
      return;
    }
    lastRenderedKind = projected.kind;
    onRenderStateChange(projected);
  };

  const restoreImperativeEffects = (
    prev: InteractionState,
    options?: { skipRestorePan?: boolean },
  ) => {
    switch (prev.kind) {
      case "dragFlower":
        restoreFlowerNodeTransform(prev.node, prev.flower, getLiveScale());
        break;
      case "dragBlueprint":
        restoreBlueprintNodeTransform(prev.node, prev.blueprint, getLiveScale());
        break;
      case "dragFurniture":
        restoreFurnitureNodeTransform(prev.node, prev.item, getLiveScale());
        break;
      case "pan":
        if (!options?.skipRestorePan) {
          restorePan({ x: prev.origPanX, y: prev.origPanY });
        }
        break;
      case "pinch":
        restorePinchViewport(prev.startPan, prev.startZoom);
        break;
      default:
        break;
    }
  };

  const releaseInteractionPointers = (prev: InteractionState, exceptPointerId?: number | null) => {
    if (prev.kind === "pinch") {
      for (const id of prev.pointerIds) {
        if (id !== exceptPointerId) {
          releasePointer(id);
        }
      }
      return;
    }
    const prevId = getInteractionPointerId(prev);
    if (prevId !== null && prevId !== exceptPointerId) {
      releasePointer(prevId);
    }
  };

  const beginInteraction = (next: InteractionState, options?: BeginInteractionOptions) => {
    const prev = state;
    const nextPointerId = getInteractionPointerId(next);

    if (prev.kind !== "idle") {
      cancelPendingRaf();
      restoreImperativeEffects(prev, { skipRestorePan: options?.skipRestorePan });
      if (!options?.preserveTouchPointers) {
        releaseInteractionPointers(prev, nextPointerId);
      }
    }

    state = next;

    if (next.kind === "pinch") {
      capturePointer(next.pointerIds[0]);
      capturePointer(next.pointerIds[1]);
    } else if (nextPointerId !== null) {
      capturePointer(nextPointerId);
    }

    syncRenderState(next);
  };

  const updateInteraction = (next: InteractionState, options?: UpdateInteractionOptions) => {
    const prevPointerId = getInteractionPointerId(state);
    const nextPointerId = getInteractionPointerId(next);
    if (prevPointerId !== null && prevPointerId !== nextPointerId) {
      releasePointer(prevPointerId);
    }
    if (nextPointerId !== null && nextPointerId !== prevPointerId) {
      capturePointer(nextPointerId);
    }
    state = next;
    if (options?.deferRender) {
      scheduleDragRaf(() => {
        syncRenderState(state);
      });
    } else {
      syncRenderState(next);
    }
  };

  const finishInteraction = (releasedPointerId?: number | null): InteractionState => {
    cancelPendingRaf();
    const prev = state;
    const resumed =
      (prev.kind === "pan" || prev.kind === "pinch") && prev.resumeCalibration
        ? prev.resumeCalibration
        : IDLE_INTERACTION_STATE;
    state = resumed;

    if (prev.kind === "pinch") {
      if (releasedPointerId !== undefined && releasedPointerId !== null) {
        releasePointer(releasedPointerId);
      }
    } else {
      const prevId = getInteractionPointerId(prev);
      if (prevId !== null) {
        releasePointer(prevId);
      } else if (releasedPointerId !== undefined && releasedPointerId !== null) {
        releasePointer(releasedPointerId);
      }
    }

    syncRenderState(resumed);
    return prev;
  };

  const invalidateAsyncPlacements = () => {
    placementEpoch += 1;
    activePlacementToken = null;
  };

  const cancelInteraction = () => {
    cancelPendingRaf();
    invalidateAsyncPlacements();

    const prev = state;
    state = IDLE_INTERACTION_STATE;

    restoreImperativeEffects(prev);
    releaseInteractionPointers(prev);

    for (const pointerId of activePointers.keys()) {
      releasePointer(pointerId);
    }
    activePointers.clear();

    syncRenderState(IDLE_INTERACTION_STATE);
    onCancelExtra?.();
  };

  const beginAsyncPlacement = (): AsyncPlacementGuard | null => {
    if (activePlacementToken !== null) {
      return null;
    }
    nextPlacementToken += 1;
    activePlacementToken = nextPlacementToken;
    return { token: nextPlacementToken, epoch: placementEpoch };
  };

  const isAsyncPlacementValid = (guard: AsyncPlacementGuard): boolean => {
    return guard.epoch === placementEpoch && activePlacementToken === guard.token;
  };

  const endAsyncPlacement = (token: number) => {
    if (activePlacementToken === token) {
      activePlacementToken = null;
    }
  };

  const dispose = () => {
    cancelPendingRaf();
    invalidateAsyncPlacements();
    activePointers.clear();
    state = IDLE_INTERACTION_STATE;
  };

  return {
    activePointers,
    getState: () => state,
    scheduleDragRaf,
    cancelPendingRaf,
    beginInteraction,
    updateInteraction,
    finishInteraction,
    cancelInteraction,
    beginAsyncPlacement,
    isAsyncPlacementValid,
    endAsyncPlacement,
    invalidateAsyncPlacements,
    dispose,
  };
}
