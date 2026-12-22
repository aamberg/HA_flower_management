/**
 * Pure 3D wall cutaway math (meters, zero DOM or Three.js imports).
 *
 * Coordinate convention:
 * - 2D floorplan (x, y) maps directly to Three.js XZ plane (x, 0, y).
 * - Camera horizontal position in 2D space is { x: cam.x, y: cam.z }.
 *
 * Cutaway rule (global camera-facing):
 * - Exterior walls (1 adjacent room) cut to 30% when their outward normal faces the camera
 *   (`dot(n_out, toCam) > FRONT_DOT_THRESHOLD`); back exterior walls remain at 80%.
 * - Shared interior walls (2+ rooms) and freestanding walls (0 rooms) cut to 30% whenever
 *   either face points toward the camera (`|dot(n, toCam)| > FRONT_DOT_THRESHOLD`), staying
 *   at 80% only when nearly edge-on to the camera view.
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
export const CUTAWAY_DAMPING_RATE = 14;
export const CUTAWAY_SNAP_EPSILON = 0.002;

export type WallCutawayMode = "auto" | "all_low";

export interface CachedWallCutaway {
  id: string;
  startVertexId: string;
  endVertexId: string;
  midX: number;
  midY: number;
  /** Outward normals facing away from adjacent rooms (1 for exterior, 2 opposite for shared/freestanding). */
  outwardNormals: readonly Point2D[];
}

export interface FloorCutawayCache {
  walls: readonly CachedWallCutaway[];
  vertexIds: readonly string[];
}

function cleanZero(n: number): number {
  return n === 0 ? 0 : n;
}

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
 * Precompute static wall midpoints, outward normals, and vertex topology once per floorplan.
 *
 * Eliminates per-frame polygon allocations and point-in-polygon probes during 3D orbiting.
 */
export function buildFloorCutawayCache(floor: Floor): FloorCutawayCache {
  const roomsByWall = new Map<string, Room[]>();
  for (const room of Object.values(floor.rooms)) {
    for (const wallId of room.wall_ids) {
      let list = roomsByWall.get(wallId);
      if (!list) {
        list = [];
        roomsByWall.set(wallId, list);
      }
      list.push(room);
    }
  }

  const walls: CachedWallCutaway[] = [];
  const vertexSet = new Set<string>();

  for (const wall of Object.values(floor.walls)) {
    const a = floor.vertices[wall.start_vertex_id];
    const b = floor.vertices[wall.end_vertex_id];
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;

    const n1: Point2D = { x: cleanZero(dy / len), y: cleanZero(-dx / len) };
    const n2: Point2D = { x: cleanZero(-dy / len), y: cleanZero(dx / len) };

    const adjacentRooms = roomsByWall.get(wall.id);
    let outwardNormals: readonly Point2D[];
    if (adjacentRooms && adjacentRooms.length === 1) {
      const outward = computeRoomWallOutwardNormal(
        floor,
        adjacentRooms[0]!,
        wall.id,
      );
      outwardNormals = outward ? [outward] : [n1, n2];
    } else {
      // Shared interior wall (2+ rooms) or freestanding divider wall (0 rooms):
      // cut away whenever either side faces the camera (staying tall only when edge-on).
      outwardNormals = [n1, n2];
    }

    walls.push({
      id: wall.id,
      startVertexId: wall.start_vertex_id,
      endVertexId: wall.end_vertex_id,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
      outwardNormals,
    });
    vertexSet.add(wall.start_vertex_id);
    vertexSet.add(wall.end_vertex_id);
  }

  return {
    walls,
    vertexIds: Array.from(vertexSet),
  };
}

/**
 * Zero-allocation cutaway target solver using a precomputed `FloorCutawayCache`.
 *
 * Writes wall height targets into `outWallTargets` and pillar minimum targets into `outPillarTargets`.
 */
export function computeWallTargetsFromCache(
  cache: FloorCutawayCache,
  cameraXZ: Point2D,
  mode: WallCutawayMode,
  outWallTargets: Map<string, number>,
  outPillarTargets: Map<string, number>,
  dotThreshold: number = FRONT_DOT_THRESHOLD,
): void {
  outWallTargets.clear();
  outPillarTargets.clear();

  if (mode === "all_low") {
    for (let i = 0; i < cache.walls.length; i++) {
      outWallTargets.set(cache.walls[i]!.id, CUTAWAY_WALL_HEIGHT_RATIO);
    }
    for (let i = 0; i < cache.vertexIds.length; i++) {
      outPillarTargets.set(cache.vertexIds[i]!, CUTAWAY_WALL_HEIGHT_RATIO);
    }
    return;
  }

  for (let i = 0; i < cache.vertexIds.length; i++) {
    outPillarTargets.set(cache.vertexIds[i]!, DEFAULT_WALL_HEIGHT_RATIO);
  }

  for (let i = 0; i < cache.walls.length; i++) {
    const w = cache.walls[i]!;
    const toCamX = cameraXZ.x - w.midX;
    const toCamY = cameraXZ.y - w.midY;
    const toCamLen = Math.hypot(toCamX, toCamY);

    let isFront = false;
    if (toCamLen >= 1e-6) {
      const invLen = 1 / toCamLen;
      const normals = w.outwardNormals;
      for (let j = 0; j < normals.length; j++) {
        const n = normals[j]!;
        const dot = (n.x * toCamX + n.y * toCamY) * invLen;
        if (dot > dotThreshold) {
          isFront = true;
          break;
        }
      }
    }

    const ratio = isFront
      ? CUTAWAY_WALL_HEIGHT_RATIO
      : DEFAULT_WALL_HEIGHT_RATIO;
    outWallTargets.set(w.id, ratio);

    if (ratio < (outPillarTargets.get(w.startVertexId) ?? DEFAULT_WALL_HEIGHT_RATIO)) {
      outPillarTargets.set(w.startVertexId, ratio);
    }
    if (ratio < (outPillarTargets.get(w.endVertexId) ?? DEFAULT_WALL_HEIGHT_RATIO)) {
      outPillarTargets.set(w.endVertexId, ratio);
    }
  }
}

/**
 * Compute target height ratios (`0.80` default or `0.30` cutaway) for every wall on `floor`.
 */
export function computeWallTargetRatios(
  floor: Floor,
  cameraXZ: Point2D,
  mode: WallCutawayMode = "auto",
): Record<string, number> {
  const cache = buildFloorCutawayCache(floor);
  const wallMap = new Map<string, number>();
  const pillarMap = new Map<string, number>();
  computeWallTargetsFromCache(cache, cameraXZ, mode, wallMap, pillarMap);

  const ratios: Record<string, number> = {};
  for (const [wallId, ratio] of wallMap.entries()) {
    ratios[wallId] = ratio;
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
  return Math.abs(target - next) < CUTAWAY_SNAP_EPSILON ? target : next;
}
