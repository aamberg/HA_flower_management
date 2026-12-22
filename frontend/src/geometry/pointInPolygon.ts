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

/**
 * Return the zone_id on the given floor that contains (x, y), or null.
 * Uses a deterministic smallest-area tie-breaker matching
 * custom_components/flower_management/status.py::find_zone_for_point.
 */
export function findZoneForPoint(
  x: number,
  y: number,
  floor: Partial<Pick<Floor, "zones">>,
): string | null {
  const zones = floor.zones;
  if (!zones) {
    return null;
  }
  const matches: Array<{ area: number; id: string }> = [];
  for (const [zoneId, zone] of Object.entries(zones)) {
    if (!zone || !Array.isArray(zone.points) || zone.points.length < 3) {
      continue;
    }
    if (pointInPolygonPoints({ x, y }, zone.points)) {
      matches.push({ area: polygonArea(zone.points), id: zoneId });
    }
  }
  if (matches.length === 0) {
    return null;
  }
  matches.sort((a, b) => a.area - b.area || a.id.localeCompare(b.id));
  return matches[0]!.id;
}

function orientation(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/**
 * Return true if open segment (a1, a2) properly crosses open segment (b1, b2)
 * (excluding shared endpoints and purely collinear touching).
 */
export function segmentsProperlyIntersect(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
  eps = 1e-9,
): boolean {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);
  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

/**
 * Return true if a closed simple polygon has any self-intersecting edges.
 */
export function hasPolygonSelfIntersection(
  polygon: ReadonlyArray<Point2D>,
): boolean {
  const n = polygon.length;
  if (n < 4) {
    return false;
  }
  for (let i = 0; i < n; i++) {
    const a1 = polygon[i]!;
    const a2 = polygon[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      // Skip adjacent closing edge pair (0, n-1)
      if (i === 0 && j === n - 1) {
        continue;
      }
      const b1 = polygon[j]!;
      const b2 = polygon[(j + 1) % n]!;
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Return true if two simple polygons have overlapping interior area
 * (edge-touching / shared boundaries are allowed).
 */
export function polygonsOverlap(
  polyA: ReadonlyArray<Point2D>,
  polyB: ReadonlyArray<Point2D>,
): boolean {
  if (polyA.length < 3 || polyB.length < 3) {
    return false;
  }
  const boxA = polygonBoundingBox(polyA);
  const boxB = polygonBoundingBox(polyB);
  const eps = 1e-6;
  if (
    boxA.maxX <= boxB.minX + eps ||
    boxB.maxX <= boxA.minX + eps ||
    boxA.maxY <= boxB.minY + eps ||
    boxB.maxY <= boxA.minY + eps
  ) {
    return false;
  }

  // 1. Any properly crossing edges mean overlapping interiors
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i]!;
    const a2 = polyA[(i + 1) % polyA.length]!;
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j]!;
      const b2 = polyB[(j + 1) % polyB.length]!;
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }

  // 2. Check vertices strictly inside the other polygon (containment / overlap)
  const isPointStrictlyInside = (
    p: Point2D,
    poly: ReadonlyArray<Point2D>,
  ): boolean => {
    for (let i = 0; i < poly.length; i++) {
      const { distance } = projectPointToSegment(
        p,
        poly[i]!,
        poly[(i + 1) % poly.length]!,
      );
      if (distance < 1e-5) {
        return false;
      }
    }
    return pointInPolygonPoints(p, poly);
  };

  for (const p of polyA) {
    if (isPointStrictlyInside(p, polyB)) return true;
  }
  for (const p of polyB) {
    if (isPointStrictlyInside(p, polyA)) return true;
  }

  // 3. Check edge midpoints and centroids (handles identical / collinear-inscribed polygons)
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i]!;
    const a2 = polyA[(i + 1) % polyA.length]!;
    const mid = { x: (a1.x + a2.x) / 2, y: (a1.y + a2.y) / 2 };
    if (isPointStrictlyInside(mid, polyB)) return true;
  }
  for (let j = 0; j < polyB.length; j++) {
    const b1 = polyB[j]!;
    const b2 = polyB[(j + 1) % polyB.length]!;
    const mid = { x: (b1.x + b2.x) / 2, y: (b1.y + b2.y) / 2 };
    if (isPointStrictlyInside(mid, polyA)) return true;
  }

  if (isPointStrictlyInside(polygonCentroid(polyA), polyB)) return true;
  if (isPointStrictlyInside(polygonCentroid(polyB), polyA)) return true;

  return false;
}

/**
 * Return the set of room IDs on a floor that contain (or overlap) at least one zone.
 * Used to hide an enclosing room's 3D/Pixel label when zones subdivide it.
 */
export function getRoomsContainingZones(
  floor: Pick<Floor, "vertices" | "rooms" | "zones">,
): Set<string> {
  const result = new Set<string>();
  const zones = Object.values(floor.zones ?? {});
  if (zones.length === 0) {
    return result;
  }
  for (const [roomId, room] of Object.entries(floor.rooms)) {
    const roomPoly = getRoomPolygon(room, floor.vertices);
    if (roomPoly.length < 3) continue;
    for (const zone of zones) {
      if (!zone.points || zone.points.length < 3) continue;
      const zoneCenter = polygonCentroid(zone.points);
      if (
        pointInPolygonPoints(zoneCenter, roomPoly) ||
        polygonsOverlap(zone.points, roomPoly)
      ) {
        result.add(roomId);
        break;
      }
    }
  }
  return result;
}
