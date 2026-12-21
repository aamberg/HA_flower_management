/**
 * Pure 2D polygon and segment geometry helpers (meters, zero DOM/Three.js imports).
 */

import type { Floor, Room, Vertex2D } from "../api/types";

export interface Point2D {
  x: number;
  y: number;
}

export interface BoundingBox2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function distance2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Compute perpendicular distance and projection parameter t in [0, 1]
 * from point p to segment a -> b.
 */
export function projectPointToSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D,
): { distance: number; t: number; closest: Point2D } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return {
      distance: Math.hypot(p.x - a.x, p.y - a.y),
      t: 0,
      closest: { x: a.x, y: a.y },
    };
  }
  const rawT = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const closest = { x: a.x + t * dx, y: a.y + t * dy };
  return {
    distance: Math.hypot(p.x - closest.x, p.y - closest.y),
    t,
    closest,
  };
}

/**
 * Ray-casting point-in-polygon test.
 * Matches custom_components/flower_management/status.py::point_in_polygon.
 */
export function pointInPolygon(
  x: number,
  y: number,
  polygon: ReadonlyArray<readonly [number, number]>,
): boolean {
  const n = polygon.length;
  if (n < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = polygon[i]!;
    const pj = polygon[j]!;
    const xi = pi[0];
    const yi = pi[1];
    const xj = pj[0];
    const yj = pj[1];
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInPolygonPoints(
  p: Point2D,
  polygon: ReadonlyArray<Point2D>,
): boolean {
  const n = polygon.length;
  if (n < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = polygon[i]!;
    const pj = polygon[j]!;
    const intersects =
      pi.y > p.y !== pj.y > p.y &&
      p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y) + pi.x;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Compute signed area of a simple polygon using the Shoelace formula.
 * Positive values indicate CCW winding in mathematical (x, y) coordinates.
 */
export function polygonSignedArea(polygon: ReadonlyArray<Point2D>): number {
  const n = polygon.length;
  if (n < 3) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % n]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function polygonArea(polygon: ReadonlyArray<Point2D>): number {
  return Math.abs(polygonSignedArea(polygon));
}

export function polygonCentroid(polygon: ReadonlyArray<Point2D>): Point2D {
  const n = polygon.length;
  if (n === 0) {
    return { x: 0, y: 0 };
  }
  const signedArea = polygonSignedArea(polygon);
  if (Math.abs(signedArea) < 1e-9) {
    let sx = 0;
    let sy = 0;
    for (const p of polygon) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / n, y: sy / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % n]!;
    const cross = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const factor = 1 / (6 * signedArea);
  return { x: cx * factor, y: cy * factor };
}

export function polygonBoundingBox(
  polygon: ReadonlyArray<Point2D>,
): BoundingBox2D {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function getRoomPolygon(
  room: Room,
  vertices: Record<string, Vertex2D>,
): Point2D[] {
  const polygon: Point2D[] = [];
  for (const vid of room.vertex_ids) {
    const v = vertices[vid];
    if (!v) {
      return [];
    }
    polygon.push({ x: v.x, y: v.y });
  }
  return polygon;
}

/**
 * Deterministic overlap score in [0, 1] between two simple polygons (convex or concave)
 * used to preserve room IDs and names across wall edits.
 */
export function computePolygonOverlapScore(
  polyA: ReadonlyArray<Point2D>,
  polyB: ReadonlyArray<Point2D>,
): number {
  if (polyA.length < 3 || polyB.length < 3) {
    return 0;
  }
  const boxA = polygonBoundingBox(polyA);
  const boxB = polygonBoundingBox(polyB);
  const interMinX = Math.max(boxA.minX, boxB.minX);
  const interMinY = Math.max(boxA.minY, boxB.minY);
  const interMaxX = Math.min(boxA.maxX, boxB.maxX);
  const interMaxY = Math.min(boxA.maxY, boxB.maxY);

  if (interMaxX <= interMinX || interMaxY <= interMinY) {
    return 0;
  }

  const unionMinX = Math.min(boxA.minX, boxB.minX);
  const unionMinY = Math.min(boxA.minY, boxB.minY);
  const unionMaxX = Math.max(boxA.maxX, boxB.maxX);
  const unionMaxY = Math.max(boxA.maxY, boxB.maxY);

  const grid = 12;
  const stepX = (unionMaxX - unionMinX) / grid;
  const stepY = (unionMaxY - unionMinY) / grid;

  let insideBoth = 0;
  let insideEither = 0;
  for (let gx = 0; gx < grid; gx++) {
    const sx = unionMinX + (gx + 0.5) * stepX;
    for (let gy = 0; gy < grid; gy++) {
      const sy = unionMinY + (gy + 0.5) * stepY;
      const inA = pointInPolygonPoints({ x: sx, y: sy }, polyA);
      const inB = pointInPolygonPoints({ x: sx, y: sy }, polyB);
      if (inA && inB) insideBoth += 1;
      if (inA || inB) insideEither += 1;
    }
  }

  const iou = insideEither > 0 ? insideBoth / insideEither : 0;
  const centroidA = polygonCentroid(polyA);
  const centroidB = polygonCentroid(polyB);
  const centroidBonus =
    (pointInPolygonPoints(centroidA, polyB) ? 0.15 : 0) +
    (pointInPolygonPoints(centroidB, polyA) ? 0.15 : 0);

  return Math.min(1, iou + centroidBonus);
}

/**
 * Return the room_id on the given floor that contains (x, y), or null.
 * Matches custom_components/flower_management/status.py::find_room_for_point.
 */
export function findRoomForPoint(
  x: number,
  y: number,
  floor: Pick<Floor, "vertices" | "rooms">,
): string | null {
  for (const [roomId, room] of Object.entries(floor.rooms)) {
    const polygon: [number, number][] = [];
    let valid = true;
    for (const vid of room.vertex_ids) {
      const vertex = floor.vertices[vid];
      if (!vertex) {
        valid = false;
        break;
      }
      polygon.push([vertex.x, vertex.y]);
    }
    if (valid && polygon.length >= 3 && pointInPolygon(x, y, polygon)) {
      return roomId;
    }
  }
  return null;
}
