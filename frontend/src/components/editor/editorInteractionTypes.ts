import type { FloorBlueprint, Flower, PlaceableItem, WallOpening } from "../../api/types";
import type { Point2D } from "../../geometry/pointInPolygon";

export interface RectDragState {
  start: Point2D;
  current: Point2D;
}

export interface ZoneVertexDragState {
  zoneId: string;
  index: number;
  points: Point2D[];
}

export interface ZoneBodyDragState {
  zoneId: string;
  origPoints: Point2D[];
  startWorld: Point2D;
  points: Point2D[];
}

export interface PanDragState {
  startScreenX: number;
  startScreenY: number;
  origPanX: number;
  origPanY: number;
}

export interface FlowerDragState {
  flower: Flower;
  x: number;
  y: number;
  startClientX: number;
  startClientY: number;
}

export interface BlueprintDragState {
  blueprint: FloorBlueprint;
  offsetX: number;
  offsetY: number;
  grabOffsetX: number;
  grabOffsetY: number;
  startClientX: number;
  startClientY: number;
}

export type BlueprintCalibrationState =
  | { kind: "calibrateBlueprint"; step: "pickingA" }
  | { kind: "calibrateBlueprint"; step: "pickingB"; pointA: Point2D }
  | {
      kind: "calibrateBlueprint";
      step: "confirm";
      pointA: Point2D;
      pointB: Point2D;
      draggingEndpoint: "A" | "B" | null;
      dragPointerId: number | null;
    };

export interface FurnitureDragState {
  item: PlaceableItem;
  x: number;
  y: number;
  rotationRad: number;
  snappedWallId?: string;
  offsetX: number;
  offsetY: number;
  startClientX: number;
  startClientY: number;
}

export interface FurnitureRotateState {
  item: PlaceableItem;
  rotationRad: number;
}

export interface VertexDragState {
  vertexId: string;
  x: number;
  y: number;
}

export interface OpeningDragState {
  wallId: string;
  openingId: string;
  origOffset: number;
  currentOffset: number;
}

export interface OpeningPreviewState {
  wallId: string;
  opening: WallOpening;
  valid: boolean;
}

export interface PinchGestureState {
  pointerIds: [number, number];
  startP1: Point2D;
  startP2: Point2D;
  startPan: Point2D;
  startZoom: number;
}

export interface ImperativeTransformTarget {
  setAttribute(name: string, value: string): void;
}

export type InteractionState =
  | { kind: "idle" }
  | ({ kind: "pinch"; resumeCalibration?: BlueprintCalibrationState } & PinchGestureState)
  | ({
      kind: "pan";
      pointerId: number | null;
      resumeCalibration?: BlueprintCalibrationState;
    } & PanDragState)
  | BlueprintCalibrationState
  | { kind: "wallChain"; anchor: Point2D; typedLength: string }
  | ({ kind: "roomRect"; pointerId: number | null } & RectDragState)
  | ({ kind: "zoneRect"; pointerId: number | null } & RectDragState)
  | { kind: "zonePoly"; points: Point2D[] }
  | ({ kind: "dragZoneVertex"; pointerId: number | null } & ZoneVertexDragState)
  | ({ kind: "dragZoneBody"; pointerId: number | null } & ZoneBodyDragState)
  | ({ kind: "dragOpening"; pointerId: number | null } & OpeningDragState)
  | ({ kind: "dragVertex"; pointerId: number | null } & VertexDragState)
  | ({
      kind: "dragFlower";
      pointerId: number | null;
      node: ImperativeTransformTarget | null;
      started: boolean;
      pointerType: string;
    } & FlowerDragState)
  | ({
      kind: "dragBlueprint";
      pointerId: number | null;
      node: ImperativeTransformTarget | null;
      started: boolean;
      pointerType: string;
    } & BlueprintDragState)
  | ({
      kind: "dragFurniture";
      pointerId: number | null;
      node: ImperativeTransformTarget | null;
      started: boolean;
      pointerType: string;
      /** True while React is rendering this drag (wall-snapped preview). */
      isSnappedRender: boolean;
    } & FurnitureDragState)
  | ({ kind: "rotateFurniture"; pointerId: number | null } & FurnitureRotateState);

export const IDLE_INTERACTION_STATE: InteractionState = { kind: "idle" };

export function isPointerDragInteraction(state: InteractionState): boolean {
  switch (state.kind) {
    case "pinch":
    case "pan":
    case "roomRect":
    case "zoneRect":
    case "dragZoneVertex":
    case "dragZoneBody":
    case "dragOpening":
    case "dragVertex":
    case "dragFlower":
    case "dragBlueprint":
    case "dragFurniture":
    case "rotateFurniture":
      return true;
    case "calibrateBlueprint":
      return state.step === "confirm" && state.draggingEndpoint !== null;
    case "idle":
    case "wallChain":
    case "zonePoly":
      return false;
  }
}

export function getInteractionPointerId(state: InteractionState): number | null {
  switch (state.kind) {
    case "pan":
    case "roomRect":
    case "zoneRect":
    case "dragZoneVertex":
    case "dragZoneBody":
    case "dragOpening":
    case "dragVertex":
    case "dragFlower":
    case "dragBlueprint":
    case "dragFurniture":
    case "rotateFurniture":
      return state.pointerId;
    case "calibrateBlueprint":
      return state.step === "confirm" ? state.dragPointerId : null;
    case "idle":
    case "pinch":
    case "wallChain":
    case "zonePoly":
      return null;
  }
}

export function shouldRenderInteraction(state: InteractionState): boolean {
  switch (state.kind) {
    case "wallChain":
    case "roomRect":
    case "zoneRect":
    case "zonePoly":
    case "dragZoneVertex":
    case "dragZoneBody":
    case "dragOpening":
    case "dragVertex":
    case "rotateFurniture":
    case "calibrateBlueprint":
      return true;
    case "dragFurniture":
      return state.isSnappedRender;
    case "idle":
    case "pinch":
    case "pan":
    case "dragFlower":
    case "dragBlueprint":
      return false;
  }
}
