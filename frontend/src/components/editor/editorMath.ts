import {
  BLUEPRINT_MAX_METERS_PER_PX,
  BLUEPRINT_MAX_OFFSET_M,
  BLUEPRINT_MIN_METERS_PER_PX,
  BLUEPRINT_MIN_OFFSET_M,
} from "../../api/mock/blueprint";
import type { ComputedFlowerStatus, Floor, FloorBlueprint, WallSegment } from "../../api/types";
import { roundMeters } from "../../geometry/planarGraph";
import { type Point2D, distance2D, projectPointToSegment } from "../../geometry/pointInPolygon";

export const BASE_PX_PER_METER = 80;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4.0;
export const VERTEX_SNAP_PX = 12;
export const CALIBRATION_MIN_METERS = 0.1;
export const CALIBRATION_MAX_METERS = 200.0;
export const CALIBRATION_MIN_WORLD_DIST_M = 0.005;

export const SHOW_DIM_PILLS_MIN_ZOOM = 0.55;
export const SHOW_ELEVATION_BADGES_MIN_ZOOM = 0.55;
export const SHOW_FLOWER_LABELS_MIN_ZOOM = 0.45;

export interface EditorLod {
  showDimPills: boolean;
  showElevationBadges: boolean;
  showFlowerLabels: boolean;
}

export interface AxisRulerLabels {
  stepM: number;
  verticals: Array<{ x: number; screenX: number }>;
  horizontals: Array<{ y: number; screenY: number }>;
}

export interface PinchTransformResult {
  zoom: number;
  pan: Point2D;
  gestureRatio: number;
  gestureTx: number;
  gestureTy: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface GridLines {
  verticals: Array<{ x: number; screenX: number; major: boolean }>;
  horizontals: Array<{ y: number; screenY: number; major: boolean }>;
}

export interface NearestWallOpeningHit {
  wall: WallSegment;
  start: Point2D;
  end: Point2D;
  wallLen: number;
  offsetM: number;
  pxDist: number;
}

export function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

export function computeEditorLod(zoom: number): EditorLod {
  return {
    showDimPills: zoom >= SHOW_DIM_PILLS_MIN_ZOOM,
    showElevationBadges: zoom >= SHOW_ELEVATION_BADGES_MIN_ZOOM,
    showFlowerLabels: zoom >= SHOW_FLOWER_LABELS_MIN_ZOOM,
  };
}

export function computePinchTransform(
  startP1: Point2D,
  startP2: Point2D,
  currP1: Point2D,
  currP2: Point2D,
  startPan: Point2D,
  startZoom: number,
): PinchTransformResult {
  const startDist = Math.hypot(startP2.x - startP1.x, startP2.y - startP1.y);
  const currDist = Math.hypot(currP2.x - currP1.x, currP2.y - currP1.y);
  const safeStartZoom = Math.max(MIN_ZOOM, startZoom);
  const rawZoom = startDist > 1e-4 ? safeStartZoom * (currDist / startDist) : safeStartZoom;
  const zoom = clampZoom(rawZoom);
  const gestureRatio = zoom / safeStartZoom;

  const startMidX = (startP1.x + startP2.x) / 2;
  const startMidY = (startP1.y + startP2.y) / 2;
  const currMidX = (currP1.x + currP2.x) / 2;
  const currMidY = (currP1.y + currP2.y) / 2;

  const panX = currMidX - (startMidX - startPan.x) * gestureRatio;
  const panY = currMidY - (startMidY - startPan.y) * gestureRatio;

  return {
    zoom,
    pan: { x: panX, y: panY },
    gestureRatio,
    gestureTx: panX,
    gestureTy: panY,
  };
}

export function computeAxisRulerLabels(
  viewport: ViewportSize,
  scale: number,
  pan: Point2D,
): AxisRulerLabels {
  const stepM = scale >= 40 ? 1 : scale >= 22 ? 2 : 5;
  const minWorldX = -pan.x / scale;
  const maxWorldX = (viewport.width - pan.x) / scale;
  const minWorldY = -pan.y / scale;
  const maxWorldY = (viewport.height - pan.y) / scale;

  const startX = Math.floor(minWorldX / stepM) * stepM;
  const endX = Math.ceil(maxWorldX / stepM) * stepM;
  const startY = Math.floor(minWorldY / stepM) * stepM;
  const endY = Math.ceil(maxWorldY / stepM) * stepM;

  const verticals: AxisRulerLabels["verticals"] = [];
  const horizontals: AxisRulerLabels["horizontals"] = [];

  for (let x = startX; x <= endX; x += stepM) {
    const screenX = x * scale + pan.x;
    if (screenX >= -20 && screenX <= viewport.width + 20) {
      verticals.push({ x, screenX });
    }
  }
  for (let y = startY; y <= endY; y += stepM) {
    const screenY = y * scale + pan.y;
    if (screenY >= -20 && screenY <= viewport.height + 20) {
      horizontals.push({ y, screenY });
    }
  }

  return { stepM, verticals, horizontals };
}

export function snapCoord(value: number, gridSnap: boolean, fine: boolean): number {
  if (!gridSnap) return roundMeters(value);
  const step = fine ? 0.01 : 0.1;
  return roundMeters(Math.round(value / step) * step);
}

export function statusStrokeVar(state: ComputedFlowerStatus["state"] | undefined): string {
  if (state === "overdue") return "var(--fm-status-overdue)";
  if (state === "due_soon") return "var(--fm-status-due)";
  if (state === "ok") return "var(--fm-status-ok)";
  return "var(--fm-status-unknown)";
}

export function computeFitViewport(
  vertices: Floor["vertices"],
  viewport: ViewportSize,
): { zoom: number; pan: Point2D } {
  const verts = Object.values(vertices);
  if (verts.length === 0) {
    return {
      zoom: 1.0,
      pan: {
        x: Math.round(viewport.width * 0.2),
        y: Math.round(viewport.height * 0.2),
      },
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of verts) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
  }
  const worldW = Math.max(2, maxX - minX);
  const worldH = Math.max(2, maxY - minY);
  const pad = 72;
  const availW = Math.max(200, viewport.width - pad * 2);
  const availH = Math.max(200, viewport.height - pad * 2);
  const nextZoom = clampZoom(
    Math.min(availW / (worldW * BASE_PX_PER_METER), availH / (worldH * BASE_PX_PER_METER), 1.35),
  );
  const nextScale = BASE_PX_PER_METER * nextZoom;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    zoom: nextZoom,
    pan: {
      x: viewport.width / 2 - cx * nextScale,
      y: viewport.height / 2 - cy * nextScale,
    },
  };
}

export const MIN_MINOR_GRID_PX = 4;

export function computeMinorGridStepM(zoom: number, scale: number, fineSnap = false): number {
  const normalStep = zoom >= 0.7 ? 0.2 : 0.5;
  if (!fineSnap) return normalStep;
  const fineStep = normalStep / 2;
  return fineStep * scale >= MIN_MINOR_GRID_PX ? fineStep : normalStep;
}

export function computeGridLines(
  viewport: ViewportSize,
  zoom: number,
  scale: number,
  pan: Point2D,
  screenToWorld: (sx: number, sy: number) => Point2D,
  fineSnap = false,
): GridLines {
  const topLeft = screenToWorld(0, 0);
  const bottomRight = screenToWorld(viewport.width, viewport.height);
  const minorStep = computeMinorGridStepM(zoom, scale, fineSnap);
  const minX = Math.floor(topLeft.x) - 1;
  const maxX = Math.ceil(bottomRight.x) + 1;
  const minY = Math.floor(topLeft.y) - 1;
  const maxY = Math.ceil(bottomRight.y) + 1;

  const verticals: GridLines["verticals"] = [];
  const horizontals: GridLines["horizontals"] = [];

  for (let x = minX; x <= maxX; x = Math.round((x + minorStep) * 100) / 100) {
    const major = Math.abs(x - Math.round(x)) < 1e-4;
    verticals.push({ x, screenX: x * scale + pan.x, major });
  }
  for (let y = minY; y <= maxY; y = Math.round((y + minorStep) * 100) / 100) {
    const major = Math.abs(y - Math.round(y)) < 1e-4;
    horizontals.push({ y, screenY: y * scale + pan.y, major });
  }
  return { verticals, horizontals };
}

export function resolveSnappedPointOnFloor(params: {
  sx: number;
  sy: number;
  shiftKey: boolean;
  gridSnap: boolean;
  vertices: Floor["vertices"];
  screenToWorld: (sx: number, sy: number) => Point2D;
  worldToScreen: (wx: number, wy: number) => Point2D;
  ignoreVertexId?: string;
}): Point2D {
  const { sx, sy, shiftKey, gridSnap, vertices, screenToWorld, worldToScreen, ignoreVertexId } =
    params;
  const raw = screenToWorld(sx, sy);

  // 1. Check screen-space vertex snap (12 px) unless Shift fine-snap mode is active
  if (!shiftKey) {
    let closestVert: Point2D | null = null;
    let closestPx = VERTEX_SNAP_PX;
    for (const v of Object.values(vertices)) {
      if (v.id === ignoreVertexId) continue;
      const sv = worldToScreen(v.x, v.y);
      const pxDist = Math.hypot(sv.x - sx, sv.y - sy);
      if (pxDist <= closestPx) {
        closestPx = pxDist;
        closestVert = { x: v.x, y: v.y };
      }
    }
    if (closestVert) return closestVert;
  }

  // 2. Grid snap (0.1 m default, 0.01 m with Shift)
  return {
    x: snapCoord(raw.x, gridSnap, shiftKey),
    y: snapCoord(raw.y, gridSnap, shiftKey),
  };
}

export function findNearestWallForOpening(params: {
  sx: number;
  sy: number;
  fine: boolean;
  gridSnap: boolean;
  floor: Floor;
  scale: number;
  screenToWorld: (sx: number, sy: number) => Point2D;
}): NearestWallOpeningHit | null {
  const { sx, sy, fine, gridSnap, floor, scale, screenToWorld } = params;
  const rawWorld = screenToWorld(sx, sy);
  let best: NearestWallOpeningHit | null = null;

  for (const wall of Object.values(floor.walls)) {
    const a = floor.vertices[wall.start_vertex_id];
    const b = floor.vertices[wall.end_vertex_id];
    if (!a || !b) continue;
    const wallLen = distance2D(a, b);
    if (wallLen < 0.2) continue;
    const proj = projectPointToSegment(rawWorld, a, b);
    const pxDist = proj.distance * scale;
    const thicknessPx = Math.max(4, (wall.thickness_m ?? floor.wall_thickness_m) * scale);
    const maxDist = Math.max(thicknessPx / 2 + 14, 22);
    if (pxDist <= maxDist && (!best || pxDist < best.pxDist)) {
      const rawOffset = proj.t * wallLen;
      best = {
        wall,
        start: a,
        end: b,
        wallLen,
        offsetM: snapCoord(rawOffset, gridSnap, fine),
        pxDist,
      };
    }
  }
  return best;
}

export interface BlueprintCalibrationResult {
  meters_per_px: number;
  offset_x_m: number;
  offset_y_m: number;
  scaleFactor: number;
  clamped: boolean;
}

/**
 * Compute new blueprint `meters_per_px` and `(offset_x_m, offset_y_m)` so that
 * the segment `(pointA, pointB)` scales to `realDistanceM` while keeping the
 * blueprint pixel underneath `pointA` anchored at the exact same world coordinate.
 *
 * Works identically for all rotations (0°/90°/180°/270°) because center-relative
 * scaling cancels the `size / 2` terms in `offset' = pointA - s * (pointA - offset)`.
 */
export function computeBlueprintCalibration(
  blueprint: Pick<
    FloorBlueprint,
    "meters_per_px" | "offset_x_m" | "offset_y_m" | "width_px" | "height_px" | "rotation_deg"
  >,
  pointA: Point2D,
  pointB: Point2D,
  realDistanceM: number,
): BlueprintCalibrationResult | null {
  if (
    !Number.isFinite(realDistanceM) ||
    realDistanceM < CALIBRATION_MIN_METERS ||
    realDistanceM > CALIBRATION_MAX_METERS
  ) {
    return null;
  }
  if (!Number.isFinite(blueprint.meters_per_px) || blueprint.meters_per_px <= 0) {
    return null;
  }
  const dWorld = distance2D(pointA, pointB);
  if (!Number.isFinite(dWorld) || dWorld < CALIBRATION_MIN_WORLD_DIST_M) {
    return null;
  }

  const rawMpp = blueprint.meters_per_px * (realDistanceM / dWorld);
  const mppClamped = rawMpp < BLUEPRINT_MIN_METERS_PER_PX || rawMpp > BLUEPRINT_MAX_METERS_PER_PX;
  const clampedMpp = Math.max(
    BLUEPRINT_MIN_METERS_PER_PX,
    Math.min(BLUEPRINT_MAX_METERS_PER_PX, rawMpp),
  );
  const metersPerPx = Number(clampedMpp.toFixed(6));
  const scaleFactor = metersPerPx / blueprint.meters_per_px;

  const rawOffsetX = pointA.x - scaleFactor * (pointA.x - blueprint.offset_x_m);
  const rawOffsetY = pointA.y - scaleFactor * (pointA.y - blueprint.offset_y_m);
  const offsetClamped =
    rawOffsetX < BLUEPRINT_MIN_OFFSET_M ||
    rawOffsetX > BLUEPRINT_MAX_OFFSET_M ||
    rawOffsetY < BLUEPRINT_MIN_OFFSET_M ||
    rawOffsetY > BLUEPRINT_MAX_OFFSET_M;
  const offsetX = roundMeters(
    Math.max(BLUEPRINT_MIN_OFFSET_M, Math.min(BLUEPRINT_MAX_OFFSET_M, rawOffsetX)),
  );
  const offsetY = roundMeters(
    Math.max(BLUEPRINT_MIN_OFFSET_M, Math.min(BLUEPRINT_MAX_OFFSET_M, rawOffsetY)),
  );

  return {
    meters_per_px: metersPerPx,
    offset_x_m: offsetX,
    offset_y_m: offsetY,
    scaleFactor,
    clamped: mppClamped || offsetClamped,
  };
}
