import type {
  ComputedFlowerStatus,
  Floor,
  WallSegment,
} from "../../api/types";
import { roundMeters } from "../../geometry/planarGraph";
import {
  type Point2D,
  distance2D,
  projectPointToSegment,
} from "../../geometry/pointInPolygon";

export const BASE_PX_PER_METER = 80;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4.0;
export const VERTEX_SNAP_PX = 12;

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

export function snapCoord(value: number, gridSnap: boolean, fine: boolean): number {
  if (!gridSnap) return roundMeters(value);
  const step = fine ? 0.01 : 0.1;
  return roundMeters(Math.round(value / step) * step);
}

export function statusStrokeVar(
  state: ComputedFlowerStatus["state"] | undefined,
): string {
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
    Math.min(
      availW / (worldW * BASE_PX_PER_METER),
      availH / (worldH * BASE_PX_PER_METER),
      1.35,
    ),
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

export function computeGridLines(
  viewport: ViewportSize,
  zoom: number,
  scale: number,
  pan: Point2D,
  screenToWorld: (sx: number, sy: number) => Point2D,
): GridLines {
  const topLeft = screenToWorld(0, 0);
  const bottomRight = screenToWorld(viewport.width, viewport.height);
  const minorStep = zoom >= 0.7 ? 0.2 : 0.5;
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
  const {
    sx,
    sy,
    shiftKey,
    gridSnap,
    vertices,
    screenToWorld,
    worldToScreen,
    ignoreVertexId,
  } = params;
  const raw = screenToWorld(sx, sy);

  // 1. Check screen-space vertex snap (12 px)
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
    const thicknessPx = Math.max(
      4,
      (wall.thickness_m ?? floor.wall_thickness_m) * scale,
    );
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
