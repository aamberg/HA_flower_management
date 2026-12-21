/**
 * Pure 3D wall cutaway math (meters, zero DOM or Three.js imports).
 *
 * Coordinate convention:
 * - 2D floorplan (x, y) maps directly to Three.js XZ plane (x, 0, y).
 * - Camera horizontal position in 2D space is { x: cam.x, y: cam.z }.
 */

import type { Floor, Room } from "../api/types";
import {
  getRoomPolygon,
  pointInPolygonPoints,
  polygonSignedArea,
  type Point2D,
} from "./pointInPolygon";

export const DEFAULT_WALL_HEIGHT_RATIO = 0.8;
export const CUTAWAY_WALL_HEIGHT_RATIO = 0.3;
export const FRONT_DOT_THRESHOLD = 0.15;
export const CUTAWAY_DAMPING_RATE = 10;

export type WallCutawayMode = "auto" | "all_low";

/**
 * Compute the unit outward normal of a boundary wall relative to `room` in 2D (x, y) space.
 *
 * Works reliably for convex rooms, non-convex (L-shaped) rooms, and shared interior walls
 * regardless of whether the WallSegment's start/end order matches the room's vertex winding.
 */
export function computeRoomWallOutwardNormal(
  floor: Floor,
  room: Room,
  wallId: string,
): Point2D | null {
  const wall = floor.walls[wallId];
  if (!wall) return null;
  const a = floor.vertices[wall.start_vertex_id];
  const b = floor.vertices[wall.end_vertex_id];
  if (!a || !b) return null;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;

  const polygon = getRoomPolygon(room, floor.vertices);
  if (polygon.length < 3) return null;

  // Candidate unit normals perpendicular to the wall segment (avoid -0)
  const cleanZero = (n: number): number => (n === 0 ? 0 : n);
  const n1: Point2D = { x: cleanZero(dy / len), y: cleanZero(-dx / len) };
  const n2: Point2D = { x: cleanZero(-dy / len), y: cleanZero(dx / len) };

  // Primary check: probe a tiny offset on each side of the wall midpoint against the room polygon.
  // This handles shared interior walls and non-convex (L-shaped) rooms accurately.
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  const eps = Math.min(0.01, len * 0.1);

  const probe1Inside = pointInPolygonPoints(
    { x: midX + n1.x * eps, y: midY + n1.y * eps },
    polygon,
  );
  const probe2Inside = pointInPolygonPoints(
    { x: midX + n2.x * eps, y: midY + n2.y * eps },
    polygon,
  );

  if (!probe1Inside && probe2Inside) {
    return n1;
  }
  if (!probe2Inside && probe1Inside) {
    return n2;
  }

  // Fallback: derive outward normal from room polygon edge order & signed area.
  const vIds = room.vertex_ids;
  const nVerts = vIds.length;
  const windingSign = polygonSignedArea(polygon) >= 0 ? 1 : -1;

  for (let i = 0; i < nVerts; i++) {
    const uId = vIds[i]!;
    const vId = vIds[(i + 1) % nVerts]!;
    if (uId === wall.start_vertex_id && vId === wall.end_vertex_id) {
      return { x: n1.x * windingSign, y: n1.y * windingSign };
    }
    if (uId === wall.end_vertex_id && vId === wall.start_vertex_id) {
      return { x: n2.x * windingSign, y: n2.y * windingSign };
    }
  }

  return n1;
}

/**
 * Determine whether a specific wall of `room` is front-facing toward `cameraXZ`.
 *
 * A wall is front-facing iff dot(n_out, normalize(camXZ - wallMidXZ)) > FRONT_DOT_THRESHOLD.
 */
export function isWallFrontFacing(
  floor: Floor,
  room: Room,
  wallId: string,
  cameraXZ: Point2D,
  dotThreshold: number = FRONT_DOT_THRESHOLD,
): boolean {
  const wall = floor.walls[wallId];
  if (!wall) return false;
  const a = floor.vertices[wall.start_vertex_id];
  const b = floor.vertices[wall.end_vertex_id];
  if (!a || !b) return false;

  const outward = computeRoomWallOutwardNormal(floor, room, wallId);
  if (!outward) return false;

  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  const toCamX = cameraXZ.x - midX;
  const toCamY = cameraXZ.y - midY;
  const toCamLen = Math.hypot(toCamX, toCamY);
  if (toCamLen < 1e-6) return false;

  const dot = (outward.x * toCamX + outward.y * toCamY) / toCamLen;
  return dot > dotThreshold;
}

/**
 * Compute target height ratios (`0.80` default or `0.30` cutaway) for every wall on `floor`.
 */
export function computeWallTargetRatios(
  floor: Floor,
  activeRoomId: string | null,
  cameraXZ: Point2D,
  mode: WallCutawayMode = "auto",
): Record<string, number> {
  const ratios: Record<string, number> = {};

  if (mode === "all_low") {
    for (const wallId of Object.keys(floor.walls)) {
      ratios[wallId] = CUTAWAY_WALL_HEIGHT_RATIO;
    }
    return ratios;
  }

  for (const wallId of Object.keys(floor.walls)) {
    ratios[wallId] = DEFAULT_WALL_HEIGHT_RATIO;
  }

  if (!activeRoomId) {
    return ratios;
  }

  const activeRoom = floor.rooms[activeRoomId];
  if (!activeRoom) {
    return ratios;
  }

  for (const wallId of activeRoom.wall_ids) {
    if (isWallFrontFacing(floor, activeRoom, wallId, cameraXZ)) {
      ratios[wallId] = CUTAWAY_WALL_HEIGHT_RATIO;
    }
  }

  return ratios;
}

/**
 * Compute target height ratios for corner pillars at each vertex.
 *
 * Each vertex pillar scales to the minimum target ratio of all walls incident to it,
 * preventing tall pillar stubs from sticking up next to lowered cutaway walls.
 */
export function computePillarTargetRatios(
  floor: Floor,
  wallRatios: Record<string, number>,
): Record<string, number> {
  const pillarRatios: Record<string, number> = {};

  for (const wall of Object.values(floor.walls)) {
    const ratio = wallRatios[wall.id] ?? DEFAULT_WALL_HEIGHT_RATIO;
    for (const vertexId of [wall.start_vertex_id, wall.end_vertex_id]) {
      const prev = pillarRatios[vertexId];
      pillarRatios[vertexId] = prev === undefined ? ratio : Math.min(prev, ratio);
    }
  }

  return pillarRatios;
}

/**
 * Frame-rate-independent exponential damping for smooth wall height transitions.
 */
export function dampHeightRatio(
  current: number,
  target: number,
  dtSeconds: number,
  rate: number = CUTAWAY_DAMPING_RATE,
): number {
  const clampedDt = Math.max(0, Math.min(dtSeconds, 0.1));
  const next = current + (target - current) * (1 - Math.exp(-rate * clampedDt));
  return Math.abs(target - next) < 1e-4 ? target : next;
}
