import type { Flower, PlaceableItem, WallOpening } from "../../api/types";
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
