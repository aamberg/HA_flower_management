/**
 * Pure geometry helpers for rotated-rectangle furniture containment and
 * flower-on-top elevation (`z`) snapping.
 *
 * Zero DOM or Three.js imports so unit tests stay fast and deterministic.
 */

import type { PlaceableItem } from "../api/types";

export const HEIGHT_MATCH_EPS_M = 0.005;
const CONTAINMENT_EPS_M = 0.001;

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
): PlaceableItem | null {
  let best: PlaceableItem | null = null;
  for (const item of placeables) {
    if (item.kind !== "furniture" || !item.can_place_flowers) {
      continue;
    }
    if (!isPointInFurniture(px, py, item)) {
      continue;
    }
    if (best === null || item.height_m > best.height_m) {
      best = item;
    }
  }
  return best;
}

/** Compute initial elevation (`z`) when placing a new flower at `(x, y)`. */
export function computePlacedFlowerZ(
  x: number,
  y: number,
  placeables: readonly PlaceableItem[],
): number {
  const support = findSupportingFurniture(x, y, placeables);
  return support ? support.height_m : 0.0;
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
    return nextSupport.height_m;
  }
  const prevSupport = findSupportingFurniture(prevX, prevY, placeables);
  if (
    prevSupport &&
    Math.abs(prevZ - prevSupport.height_m) <= HEIGHT_MATCH_EPS_M
  ) {
    return 0.0;
  }
  return prevZ;
}

/**
 * Return true when a flower at `(x, y, z)` is resting flush on top of a
 * flower-safe furniture item (used by 3D/Pixel views to ground its shadow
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
  return Math.abs(z - support.height_m) <= HEIGHT_MATCH_EPS_M ? support : null;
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
