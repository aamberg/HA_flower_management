/**
 * Pure geometry helpers for rotated-rectangle furniture containment and
 * flower-on-top elevation (`z`) snapping.
 *
 * Zero DOM or Three.js imports so unit tests stay fast and deterministic.
 */

import type { Floor, PlaceableItem } from "../api/types";
import { projectPointToSegment } from "./pointInPolygon";

export const HEIGHT_MATCH_EPS_M = 0.005;
const CONTAINMENT_EPS_M = 0.001;
export const DEFAULT_WALL_SNAP_RADIUS_M = 0.35;

/** Top resting surface elevation of a placeable item (`z + height_m`). */
export function getFurnitureSurfaceZ(
  item: Pick<PlaceableItem, "z" | "height_m">,
): number {
  return Number(((item.z ?? 0) + item.height_m).toFixed(3));
}

/** Transform a world-space 2D point `(px, py)` into a furniture item's local frame. */
export function worldToFurnitureLocal(
  px: number,
  py: number,
  item: Pick<PlaceableItem, "x" | "y" | "rotation_rad">,
): { x: number; y: number } {
  const dx = px - item.x;
  const dy = py - item.y;
  const c = Math.cos(-item.rotation_rad);
  const s = Math.sin(-item.rotation_rad);
  return {
    x: dx * c - dy * s,
    y: dx * s + dy * c,
  };
}

/** Return true if `(px, py)` lies inside a placeable item's rotated footprint. */
export function isPointInFurniture(
  px: number,
  py: number,
  item: Pick<PlaceableItem, "x" | "y" | "rotation_rad" | "width_m" | "depth_m">,
  eps: number = CONTAINMENT_EPS_M,
): boolean {
  const local = worldToFurnitureLocal(px, py, item);
  return (
    Math.abs(local.x) <= item.width_m / 2 + eps &&
    Math.abs(local.y) <= item.depth_m / 2 + eps
  );
}

/**
 * Find the tallest flower-safe furniture item covering `(px, py)`.
 * Only considers `kind === "furniture"` items with `can_place_flowers === true`.
 */
export function findSupportingFurniture(
  px: number,
  py: number,
  placeables: readonly PlaceableItem[],
  excludeId?: string,
): PlaceableItem | null {
  let best: PlaceableItem | null = null;
  for (const item of placeables) {
    if (excludeId && item.id === excludeId) {
      continue;
    }
    if (item.kind !== "furniture" || !item.can_place_flowers) {
      continue;
    }
    if (!isPointInFurniture(px, py, item)) {
      continue;
    }
    if (
      best === null ||
      getFurnitureSurfaceZ(item) > getFurnitureSurfaceZ(best)
    ) {
      best = item;
    }
  }
  return best;
}

/**
 * Compute initial elevation (`z`) when placing a new furniture/placeable item.
 * Tabletop electronics snap onto the tallest underlying flat surface; otherwise
 * falls back to `defaultElevationM ?? 0`.
 */
export function computePlacedPlaceableZ(params: {
  x: number;
  y: number;
  placeables: readonly PlaceableItem[];
  defaultElevationM?: number;
  snapToFurnitureSurface?: boolean;
  wallSnapped?: boolean;
}): number {
  const {
    x,
    y,
    placeables,
    defaultElevationM = 0,
    snapToFurnitureSurface = false,
    wallSnapped = false,
  } = params;
  if (snapToFurnitureSurface && !wallSnapped) {
    const support = findSupportingFurniture(x, y, placeables);
    if (support) {
      return getFurnitureSurfaceZ(support);
    }
  }
  return Number(defaultElevationM.toFixed(3));
}

/**
 * Compute elevation (`z`) when dragging an existing tabletop placeable item.
 * Mirrors flower-on-top snapping while excluding the dragged item itself.
 */
export function computeSnappedPlaceableZ(params: {
  item: Pick<PlaceableItem, "id" | "x" | "y" | "z">;
  nextX: number;
  nextY: number;
  placeables: readonly PlaceableItem[];
  snapToFurnitureSurface?: boolean;
  wallSnapped?: boolean;
}): number {
  const {
    item,
    nextX,
    nextY,
    placeables,
    snapToFurnitureSurface = false,
    wallSnapped = false,
  } = params;
  const prevZ = item.z ?? 0;
  if (!snapToFurnitureSurface || wallSnapped) {
    return prevZ;
  }
  const nextSupport = findSupportingFurniture(nextX, nextY, placeables, item.id);
  if (nextSupport) {
    return getFurnitureSurfaceZ(nextSupport);
  }
  const prevSupport = findSupportingFurniture(item.x, item.y, placeables, item.id);
  if (
    prevSupport &&
    Math.abs(prevZ - getFurnitureSurfaceZ(prevSupport)) <= HEIGHT_MATCH_EPS_M
  ) {
    return 0.0;
  }
  return prevZ;
}

/** Compute initial elevation (`z`) when placing a new flower at `(x, y)`. */
export function computePlacedFlowerZ(
  x: number,
  y: number,
  placeables: readonly PlaceableItem[],
): number {
  const support = findSupportingFurniture(x, y, placeables);
  return support ? getFurnitureSurfaceZ(support) : 0.0;
}

/**
 * Compute elevation (`z`) when dragging an existing flower from `(prevX, prevY, prevZ)`
 * to `(nextX, nextY)`.
 *
 * Rules:
 * - Dropping onto a `can_place_flowers: true` furniture item snaps `z` to the
 *   tallest overlapping furniture item's `height_m`.
 * - Dragging off onto empty floor resets `z` to `0.0` ONLY if `prevZ` previously
 *   matched the supporting furniture's `height_m` (preserving custom manual `z`).
 */
export function computeSnappedFlowerZ(params: {
  prevX: number;
  prevY: number;
  prevZ: number;
  nextX: number;
  nextY: number;
  placeables: readonly PlaceableItem[];
}): number {
  const { prevX, prevY, prevZ, nextX, nextY, placeables } = params;
  const nextSupport = findSupportingFurniture(nextX, nextY, placeables);
  if (nextSupport) {
    return getFurnitureSurfaceZ(nextSupport);
  }
  const prevSupport = findSupportingFurniture(prevX, prevY, placeables);
  if (
    prevSupport &&
    Math.abs(prevZ - getFurnitureSurfaceZ(prevSupport)) <= HEIGHT_MATCH_EPS_M
  ) {
    return 0.0;
  }
  return prevZ;
}

/**
 * Return true when a flower at `(x, y, z)` is resting flush on top of a
 * flower-safe furniture item (used by 3D view to ground its shadow
 * and hide the vertical floor guide line).
 */
export function isFlowerRestingOnFurniture(
  x: number,
  y: number,
  z: number,
  placeables: readonly PlaceableItem[],
): PlaceableItem | null {
  const support = findSupportingFurniture(x, y, placeables);
  if (!support) {
    return null;
  }
  return Math.abs(z - getFurnitureSurfaceZ(support)) <= HEIGHT_MATCH_EPS_M
    ? support
    : null;
}

export interface WallSnapResult {
  snapped: boolean;
  wallId?: string;
  x: number;
  y: number;
  rotation_rad?: number;
}

/**
 * Magnetically snap a wall-mountable item flush against the nearest wall face.
 *
 * - Picks the wall face side matching `(x, y)` relative to the wall centerline.
 * - Positions the item's center at `wallThickness/2 + depth_m/2` off the wall centerline.
 * - Rotates so the item's local back (`-Y`) rests flush against the wall and its
 *   front (`+Y`) faces outward into the room.
 */
export function snapFurnitureToWall(params: {
  x: number;
  y: number;
  depth_m: number;
  floor: Floor;
  snapRadiusM?: number;
}): WallSnapResult {
  const {
    x,
    y,
    depth_m,
    floor,
    snapRadiusM = DEFAULT_WALL_SNAP_RADIUS_M,
  } = params;

  let best: WallSnapResult | null = null;
  let bestDist = Infinity;

  for (const wall of Object.values(floor.walls)) {
    const a = floor.vertices[wall.start_vertex_id];
    const b = floor.vertices[wall.end_vertex_id];
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) continue;

    const proj = projectPointToSegment({ x, y }, a, b);
    const thickness = wall.thickness_m ?? floor.wall_thickness_m ?? 0.15;
    const maxDist = snapRadiusM + thickness / 2;
    if (proj.distance > maxDist || proj.distance >= bestDist) {
      continue;
    }

    // Unit tangent along wall & candidate outward normal
    const tx = dx / len;
    const ty = dy / len;
    let nx = -ty;
    let ny = tx;

    // Orient normal toward the side the cursor/item is on
    const relX = x - proj.closest.x;
    const relY = y - proj.closest.y;
    if (relX * nx + relY * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    const offset = thickness / 2 + depth_m / 2;
    const snapX = Number((proj.closest.x + nx * offset).toFixed(3));
    const snapY = Number((proj.closest.y + ny * offset).toFixed(3));
    // Local +Y (front) should align with (nx, ny); local -Y (back) sits on the wall
    const rotationRad = normalizeAngleRad(Math.atan2(ny, nx) - Math.PI / 2);

    bestDist = proj.distance;
    best = {
      snapped: true,
      wallId: wall.id,
      x: snapX,
      y: snapY,
      rotation_rad: rotationRad,
    };
  }

  return best ?? { snapped: false, x, y };
}

/** Normalize an angle in radians into `(-PI, PI]`. */
export function normalizeAngleRad(rad: number): number {
  let out = rad % (Math.PI * 2);
  if (out > Math.PI) out -= Math.PI * 2;
  if (out <= -Math.PI) out += Math.PI * 2;
  return Number(out.toFixed(4));
}

/** Snap an angle in radians to the given degree increment (default 15°). */
export function snapAngleRad(rad: number, stepDeg: number = 15): number {
  const stepRad = (stepDeg * Math.PI) / 180;
  return normalizeAngleRad(Math.round(rad / stepRad) * stepRad);
}
