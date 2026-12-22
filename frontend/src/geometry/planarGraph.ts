/**
 * Pure planar floorplan graph engine: vertex snapping, T-junction & crossing-wall
 * splitting, deduplication, exact meter wall length editing, CCW minimal bounded
 * cycle extraction, and overlap-based stable room identity matching.
 *
 * Strictly pure TypeScript with zero DOM or Three.js imports.
 * All coordinates and dimensions are in meters (rounded to 0.001 m).
 */

import type { Room, Vertex2D, WallSegment } from "../api/types";
import {
  type Point2D,
  computePolygonOverlapScore,
  distance2D,
  getRoomPolygon,
  polygonSignedArea,
  projectPointToSegment,
} from "./pointInPolygon";
import {
  clampOpeningsToWallLength,
  splitOpeningsForWallSegment,
} from "./wallOpenings";

export const SNAP_EPSILON_M = 0.02;
export const MIN_ROOM_AREA_M2 = 0.05;
const PARALLEL_EPS = 1e-6;
const ORTHO_EPS = 0.01;

export interface FloorplanGraph {
  vertices: Record<string, Vertex2D>;
  walls: Record<string, WallSegment>;
  rooms: Record<string, Room>;
}

export interface ExtractedRoomCycle {
  vertex_ids: string[];
  wall_ids: string[];
  polygon: Point2D[];
  area_m2: number;
}

export interface SetWallLengthOptions {
  /** Which endpoint(s) move when resizing the wall (default: "end"). */
  anchor?: "start" | "end" | "center";
  /**
   * When true (default), if the wall belongs to a 4-vertex orthogonal room,
   * also shift the adjacent orthogonal corner so the room stays rectangular.
   */
  keepRectangleAligned?: boolean;
}

export function roundMeters(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function makeNextId(prefix: string, existing: Record<string, unknown>): string {
  let n = Object.keys(existing).length + 1;
  while (existing[`${prefix}_${n}`] !== undefined) {
    n += 1;
  }
  return `${prefix}_${n}`;
}

function undirectedEdgeKey(u: string, v: string): string {
  return u < v ? `${u}|${v}` : `${v}|${u}`;
}

function segmentIntersection(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  d: Point2D,
): Point2D | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < PARALLEL_EPS) {
    return null;
  }
  const qpX = c.x - a.x;
  const qpY = c.y - a.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;

  const eps = 1e-4;
  if (t > eps && t < 1 - eps && u > eps && u < 1 - eps) {
    return {
      x: roundMeters(a.x + t * rX),
      y: roundMeters(a.y + t * rY),
    };
  }
  return null;
}

/**
 * Snap/merge vertices within `snapEpsilon` meters, split walls at crossing
 * intersections and T-junctions, deduplicate walls, and prune orphaned vertices.
 */
export function normalizePlanarGraph(
  verticesInput: Record<string, Vertex2D>,
  wallsInput: Record<string, WallSegment>,
  snapEpsilon: number = SNAP_EPSILON_M,
): { vertices: Record<string, Vertex2D>; walls: Record<string, WallSegment> } {
  // 1. Clone and round vertex coordinates to 0.001 m
  const vertices: Record<string, Vertex2D> = {};
  for (const [id, v] of Object.entries(verticesInput)) {
    const vid = v.id || id;
    vertices[vid] = { id: vid, x: roundMeters(v.x), y: roundMeters(v.y) };
  }

  let walls: WallSegment[] = Object.values(wallsInput).map((w) => ({ ...w }));

  // Helper: merge vertices within snapEpsilon (preserving earlier vertex IDs)
  const mergeNearbyVertices = () => {
    const ids = Object.keys(vertices);
    const remap = new Map<string, string>();
    const kept: string[] = [];

    for (const id of ids) {
      const v = vertices[id]!;
      let matched: string | null = null;
      for (const kid of kept) {
        if (distance2D(v, vertices[kid]!) <= snapEpsilon) {
          matched = kid;
          break;
        }
      }
      if (matched) {
        remap.set(id, matched);
        delete vertices[id];
      } else {
        remap.set(id, id);
        kept.push(id);
      }
    }

    walls = walls
      .map((w) => ({
        ...w,
        start_vertex_id: remap.get(w.start_vertex_id) ?? w.start_vertex_id,
        end_vertex_id: remap.get(w.end_vertex_id) ?? w.end_vertex_id,
      }))
      .filter(
        (w) =>
          vertices[w.start_vertex_id] !== undefined &&
          vertices[w.end_vertex_id] !== undefined &&
          w.start_vertex_id !== w.end_vertex_id,
      );
  };

  mergeNearbyVertices();

  // 2. Detect proper crossing wall-wall intersections and insert intersection vertices
  const wallCount = walls.length;
  for (let i = 0; i < wallCount; i++) {
    const w1 = walls[i]!;
    const a = vertices[w1.start_vertex_id];
    const b = vertices[w1.end_vertex_id];
    if (!a || !b) continue;

    for (let j = i + 1; j < wallCount; j++) {
      const w2 = walls[j]!;
      if (
        w1.start_vertex_id === w2.start_vertex_id ||
        w1.start_vertex_id === w2.end_vertex_id ||
        w1.end_vertex_id === w2.start_vertex_id ||
        w1.end_vertex_id === w2.end_vertex_id
      ) {
        continue;
      }
      const c = vertices[w2.start_vertex_id];
      const d = vertices[w2.end_vertex_id];
      if (!c || !d) continue;

      const hit = segmentIntersection(a, b, c, d);
      if (hit) {
        let existingId: string | null = null;
        for (const v of Object.values(vertices)) {
          if (distance2D(v, hit) <= snapEpsilon) {
            existingId = v.id;
            break;
          }
        }
        if (!existingId) {
          const newId = makeNextId("v", vertices);
          vertices[newId] = { id: newId, x: hit.x, y: hit.y };
        }
      }
    }
  }

  // 3. Split any wall whose interior contains an existing vertex (T-junctions & overlaps)
  const splitWalls: WallSegment[] = [];
  const usedWallIds: Record<string, true> = {};
  for (const w of walls) {
    usedWallIds[w.id] = true;
  }

  for (const wall of walls) {
    const start = vertices[wall.start_vertex_id];
    const end = vertices[wall.end_vertex_id];
    if (!start || !end) continue;

    const interiorHits: Array<{ vertexId: string; t: number }> = [];
    for (const candidate of Object.values(vertices)) {
      if (
        candidate.id === wall.start_vertex_id ||
        candidate.id === wall.end_vertex_id
      ) {
        continue;
      }
      const proj = projectPointToSegment(candidate, start, end);
      if (
        proj.distance <= snapEpsilon &&
        proj.t > 0 &&
        proj.t < 1 &&
        distance2D(candidate, start) > snapEpsilon &&
        distance2D(candidate, end) > snapEpsilon
      ) {
        interiorHits.push({ vertexId: candidate.id, t: proj.t });
      }
    }

    if (interiorHits.length === 0) {
      splitWalls.push(wall);
      continue;
    }

    interiorHits.sort((a, b) => a.t - b.t);
    const wallLen = distance2D(start, end);
    const chain = [
      wall.start_vertex_id,
      ...interiorHits.map((h) => h.vertexId),
      wall.end_vertex_id,
    ];
    const chainDistances = [
      0,
      ...interiorHits.map((h) => h.t * wallLen),
      wallLen,
    ];
    for (let i = 0; i < chain.length - 1; i++) {
      const segId = i === 0 ? wall.id : makeNextId("w", usedWallIds);
      usedWallIds[segId] = true;
      const childOpenings = splitOpeningsForWallSegment(
        wall.openings,
        chainDistances[i]!,
        chainDistances[i + 1]!,
      );
      splitWalls.push({
        id: segId,
        start_vertex_id: chain[i]!,
        end_vertex_id: chain[i + 1]!,
        ...(wall.thickness_m !== undefined
          ? { thickness_m: roundMeters(wall.thickness_m) }
          : {}),
        ...(wall.color !== undefined ? { color: wall.color } : {}),
        ...(childOpenings.length > 0 ? { openings: childOpenings } : {}),
      });
    }
  }

  // 4. Deduplicate undirected edges and drop degenerate zero-length walls
  const wallsOut: Record<string, WallSegment> = {};
  const seenEdges = new Set<string>();
  for (const wall of splitWalls) {
    if (wall.start_vertex_id === wall.end_vertex_id) continue;
    const start = vertices[wall.start_vertex_id];
    const end = vertices[wall.end_vertex_id];
    if (!start || !end) continue;
    if (distance2D(start, end) < snapEpsilon) continue;

    const edgeKey = undirectedEdgeKey(wall.start_vertex_id, wall.end_vertex_id);
    if (seenEdges.has(edgeKey)) continue;
    seenEdges.add(edgeKey);

    let wallId = wall.id;
    if (!wallId || wallsOut[wallId]) {
      wallId = makeNextId("w", wallsOut);
    }
    const wallLen = distance2D(start, end);
    const clampedOpenings = clampOpeningsToWallLength(wall.openings, wallLen);
    wallsOut[wallId] = {
      id: wallId,
      start_vertex_id: wall.start_vertex_id,
      end_vertex_id: wall.end_vertex_id,
      ...(wall.thickness_m !== undefined
        ? { thickness_m: roundMeters(wall.thickness_m) }
        : {}),
      ...(wall.color !== undefined ? { color: wall.color } : {}),
      ...(clampedOpenings.length > 0 ? { openings: clampedOpenings } : {}),
    };
  }

  // 5. Prune orphaned vertices not referenced by any remaining wall
  const referencedVertices = new Set<string>();
  for (const wall of Object.values(wallsOut)) {
    referencedVertices.add(wall.start_vertex_id);
    referencedVertices.add(wall.end_vertex_id);
  }
  const verticesOut: Record<string, Vertex2D> = {};
  for (const vid of referencedVertices) {
    const v = vertices[vid];
    if (v) {
      verticesOut[vid] = v;
    }
  }

  return { vertices: verticesOut, walls: wallsOut };
}

/**
 * Extract all minimal bounded rooms (CCW cycles with positive signed area),
 * excluding the unbounded outer face and ignoring dangling filaments.
 */
export function extractRoomCycles(
  vertices: Record<string, Vertex2D>,
  walls: Record<string, WallSegment>,
): ExtractedRoomCycle[] {
  // Build undirected adjacency and iteratively prune degree < 2 filaments
  const edgeToWallId = new Map<string, string>();
  const adjacency = new Map<string, Set<string>>();

  for (const wall of Object.values(walls)) {
    const u = wall.start_vertex_id;
    const v = wall.end_vertex_id;
    if (!vertices[u] || !vertices[v] || u === v) continue;
    edgeToWallId.set(undirectedEdgeKey(u, v), wall.id);
    if (!adjacency.has(u)) adjacency.set(u, new Set());
    if (!adjacency.has(v)) adjacency.set(v, new Set());
    adjacency.get(u)!.add(v);
    adjacency.get(v)!.add(u);
  }

  // Prune degree-1 dead ends so filaments inside rooms don't pollute cycles
  const queue: string[] = [];
  for (const [vid, neighbors] of adjacency.entries()) {
    if (neighbors.size < 2) {
      queue.push(vid);
    }
  }
  while (queue.length > 0) {
    const vid = queue.pop()!;
    const neighbors = adjacency.get(vid);
    if (!neighbors) continue;
    for (const nb of neighbors) {
      const nbSet = adjacency.get(nb);
      if (!nbSet) continue;
      nbSet.delete(vid);
      if (nbSet.size === 1) {
        queue.push(nb);
      }
    }
    adjacency.delete(vid);
  }

  // Sort outgoing half-edges at each vertex by angle atan2(dy, dx) ascending
  const sortedOutgoing = new Map<string, string[]>();
  const halfEdges: Array<[string, string]> = [];

  for (const [u, neighbors] of adjacency.entries()) {
    if (neighbors.size < 2) continue;
    const origin = vertices[u]!;
    const sorted = Array.from(neighbors).sort((a, b) => {
      const va = vertices[a]!;
      const vb = vertices[b]!;
      const angleA = Math.atan2(va.y - origin.y, va.x - origin.x);
      const angleB = Math.atan2(vb.y - origin.y, vb.x - origin.x);
      return angleA - angleB;
    });
    sortedOutgoing.set(u, sorted);
    for (const v of sorted) {
      halfEdges.push([u, v]);
    }
  }

  const visited = new Set<string>();
  const seenCycles = new Set<string>();
  const rooms: ExtractedRoomCycle[] = [];
  const maxSteps = halfEdges.length + 2;

  for (const [startU, startV] of halfEdges) {
    const startKey = `${startU}->${startV}`;
    if (visited.has(startKey)) continue;

    const cycleVertices: string[] = [];
    const cycleHalfEdges: string[] = [];
    let currU = startU;
    let currV = startV;
    let closed = false;

    for (let step = 0; step < maxSteps; step++) {
      const heKey = `${currU}->${currV}`;
      if (visited.has(heKey)) {
        break;
      }
      visited.add(heKey);
      cycleHalfEdges.push(heKey);
      cycleVertices.push(currU);

      const outgoing = sortedOutgoing.get(currV);
      if (!outgoing || outgoing.length < 2) {
        break;
      }
      const twinIndex = outgoing.indexOf(currU);
      if (twinIndex === -1) {
        break;
      }
      // Turn to previous outgoing half-edge to trace minimal CCW bounded faces
      const nextIndex = (twinIndex - 1 + outgoing.length) % outgoing.length;
      const nextW = outgoing[nextIndex]!;
      currU = currV;
      currV = nextW;

      if (currU === startU && currV === startV) {
        closed = true;
        break;
      }
    }

    if (!closed || cycleVertices.length < 3) {
      continue;
    }

    // Reject non-simple cycles (repeated vertices)
    if (new Set(cycleVertices).size !== cycleVertices.length) {
      continue;
    }

    const polygon = cycleVertices.map((vid) => {
      const v = vertices[vid]!;
      return { x: v.x, y: v.y };
    });

    // Keep only positive-area (CCW minimal bounded) faces; outer face has negative area
    const signedArea = polygonSignedArea(polygon);
    if (signedArea <= MIN_ROOM_AREA_M2) {
      continue;
    }

    // Canonicalize starting vertex for deterministic deduplication
    let minIdx = 0;
    for (let i = 1; i < cycleVertices.length; i++) {
      if (cycleVertices[i]! < cycleVertices[minIdx]!) {
        minIdx = i;
      }
    }
    const canonicalVertices = [
      ...cycleVertices.slice(minIdx),
      ...cycleVertices.slice(0, minIdx),
    ];
    const canonicalKey = canonicalVertices.join(",");
    if (seenCycles.has(canonicalKey)) {
      continue;
    }
    seenCycles.add(canonicalKey);

    const wallIds: string[] = [];
    for (let i = 0; i < canonicalVertices.length; i++) {
      const a = canonicalVertices[i]!;
      const b = canonicalVertices[(i + 1) % canonicalVertices.length]!;
      const wid = edgeToWallId.get(undirectedEdgeKey(a, b));
      if (wid) {
        wallIds.push(wid);
      }
    }

    rooms.push({
      vertex_ids: canonicalVertices,
      wall_ids: wallIds,
      polygon: canonicalVertices.map((vid) => ({
        x: vertices[vid]!.x,
        y: vertices[vid]!.y,
      })),
      area_m2: Math.round(signedArea * 1000) / 1000,
    });
  }

  return rooms;
}

/**
 * Match newly extracted CCW room cycles to previous rooms by maximum polygon
 * overlap / centroid containment so room IDs, names, and colors stay stable.
 */
export function matchRooms(
  extracted: ExtractedRoomCycle[],
  previousRooms: Record<string, Room>,
  previousVertices: Record<string, Vertex2D>,
): Record<string, Room> {
  const prevEntries = Object.values(previousRooms)
    .map((room) => ({
      room,
      polygon: getRoomPolygon(room, previousVertices),
    }))
    .filter((entry) => entry.polygon.length >= 3);

  const candidates: Array<{
    newIdx: number;
    prevRoom: Room;
    score: number;
  }> = [];

  for (let i = 0; i < extracted.length; i++) {
    const cycle = extracted[i]!;
    for (const prev of prevEntries) {
      const score = computePolygonOverlapScore(cycle.polygon, prev.polygon);
      if (score > 0.1) {
        candidates.push({ newIdx: i, prevRoom: prev.room, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const assignedNew = new Map<number, Room>();
  const usedPrevIds = new Set<string>();
  for (const cand of candidates) {
    if (assignedNew.has(cand.newIdx) || usedPrevIds.has(cand.prevRoom.id)) {
      continue;
    }
    assignedNew.set(cand.newIdx, cand.prevRoom);
    usedPrevIds.add(cand.prevRoom.id);
  }

  const roomsOut: Record<string, Room> = {};

  // Pass 1: preserve matched room IDs first so newly generated IDs cannot collide
  for (let i = 0; i < extracted.length; i++) {
    const cycle = extracted[i]!;
    const matched = assignedNew.get(i);
    if (matched) {
      roomsOut[matched.id] = {
        id: matched.id,
        name: matched.name,
        vertex_ids: cycle.vertex_ids,
        wall_ids: cycle.wall_ids,
        ...(matched.floor_color !== undefined
          ? { floor_color: matched.floor_color }
          : {}),
        ...(matched.temperature_entity_id !== undefined
          ? { temperature_entity_id: matched.temperature_entity_id }
          : {}),
        ...(matched.humidity_entity_id !== undefined
          ? { humidity_entity_id: matched.humidity_entity_id }
          : {}),
      };
    }
  }

  // Pass 2: assign fresh non-colliding IDs to newly created rooms
  for (let i = 0; i < extracted.length; i++) {
    if (assignedNew.has(i)) continue;
    const cycle = extracted[i]!;
    const roomId = makeNextId("room", roomsOut);
    const roomNumber = Object.keys(roomsOut).length + 1;
    roomsOut[roomId] = {
      id: roomId,
      name: `Room ${roomNumber}`,
      vertex_ids: cycle.vertex_ids,
      wall_ids: cycle.wall_ids,
    };
  }

  return roomsOut;
}

/**
 * Rebuild normalized planar graph + extracted rooms while preserving existing room identities.
 */
export function rebuildFloorplanGraph(
  verticesInput: Record<string, Vertex2D>,
  wallsInput: Record<string, WallSegment>,
  previousRooms: Record<string, Room> = {},
  previousVertices: Record<string, Vertex2D> = verticesInput,
): FloorplanGraph {
  const { vertices, walls } = normalizePlanarGraph(verticesInput, wallsInput);
  const cycles = extractRoomCycles(vertices, walls);
  const rooms = matchRooms(cycles, previousRooms, previousVertices);
  return { vertices, walls, rooms };
}

/**
 * Add a wall segment between `start` and `end` (in meters), applying snapping,
 * T-junction/crossing splitting, deduplication, and stable room re-extraction.
 */
export function addWall(
  graph: FloorplanGraph,
  start: Point2D,
  end: Point2D,
  options?: { thickness_m?: number },
): FloorplanGraph {
  const s = { x: roundMeters(start.x), y: roundMeters(start.y) };
  const e = { x: roundMeters(end.x), y: roundMeters(end.y) };
  if (distance2D(s, e) < SNAP_EPSILON_M) {
    return graph;
  }

  const nextVertices: Record<string, Vertex2D> = {};
  for (const [id, v] of Object.entries(graph.vertices)) {
    nextVertices[id] = { ...v };
  }
  const nextWalls: Record<string, WallSegment> = {};
  for (const [id, w] of Object.entries(graph.walls)) {
    nextWalls[id] = { ...w };
  }

  const startId = makeNextId("v", nextVertices);
  nextVertices[startId] = { id: startId, x: s.x, y: s.y };
  const endId = makeNextId("v", nextVertices);
  nextVertices[endId] = { id: endId, x: e.x, y: e.y };

  const wallId = makeNextId("w", nextWalls);
  nextWalls[wallId] = {
    id: wallId,
    start_vertex_id: startId,
    end_vertex_id: endId,
    ...(options?.thickness_m !== undefined
      ? { thickness_m: roundMeters(options.thickness_m) }
      : {}),
  };

  return rebuildFloorplanGraph(
    nextVertices,
    nextWalls,
    graph.rooms,
    graph.vertices,
  );
}

/**
 * Add a rectangular room at top-left (x, y) with exact meter dimensions widthM x depthM.
 * Optionally sets the newly created room's name.
 */
export function addRectangularRoom(
  graph: FloorplanGraph,
  x: number,
  y: number,
  widthM: number,
  depthM: number,
  name?: string,
): FloorplanGraph {
  const w = Math.abs(roundMeters(widthM));
  const d = Math.abs(roundMeters(depthM));
  if (w < SNAP_EPSILON_M || d < SNAP_EPSILON_M) {
    return graph;
  }
  const x0 = roundMeters(Math.min(x, x + widthM));
  const y0 = roundMeters(Math.min(y, y + depthM));
  const x1 = roundMeters(x0 + w);
  const y1 = roundMeters(y0 + d);

  const prevRoomIds = new Set(Object.keys(graph.rooms));

  let next = addWall(graph, { x: x0, y: y0 }, { x: x1, y: y0 });
  next = addWall(next, { x: x1, y: y0 }, { x: x1, y: y1 });
  next = addWall(next, { x: x1, y: y1 }, { x: x0, y: y1 });
  next = addWall(next, { x: x0, y: y1 }, { x: x0, y: y0 });

  if (name && name.trim()) {
    const trimmed = name.trim();
    const addedRooms = Object.values(next.rooms).filter(
      (r) => !prevRoomIds.has(r.id),
    );
    if (addedRooms.length === 1) {
      const targetRoom = addedRooms[0]!;
      next = {
        ...next,
        rooms: {
          ...next.rooms,
          [targetRoom.id]: { ...targetRoom, name: trimmed },
        },
      };
    }
  }

  return next;
}

export function getWallLength(
  graph: Pick<FloorplanGraph, "vertices" | "walls">,
  wallId: string,
): number | null {
  const wall = graph.walls[wallId];
  if (!wall) return null;
  const start = graph.vertices[wall.start_vertex_id];
  const end = graph.vertices[wall.end_vertex_id];
  if (!start || !end) return null;
  return roundMeters(distance2D(start, end));
}

/**
 * Compute an endpoint at exact `lengthM` meters from `start` along the angle toward `cursor`.
 */
export function computePointAtLengthAndAngle(
  start: Point2D,
  cursor: Point2D,
  lengthM: number,
): Point2D {
  const dx = cursor.x - start.x;
  const dy = cursor.y - start.y;
  const dist = Math.hypot(dx, dy);
  const ux = dist > 1e-9 ? dx / dist : 1;
  const uy = dist > 1e-9 ? dy / dist : 0;
  return {
    x: roundMeters(start.x + ux * lengthM),
    y: roundMeters(start.y + uy * lengthM),
  };
}

/**
 * Resize a selected wall to an exact meter length.
 *
 * When `keepRectangleAligned` is true (default), if the wall is one side of a
 * 4-vertex axis-aligned rectangular room, the parallel opposite corner is also
 * shifted by the same delta so the room remains a clean rectangle.
 */
export function setWallLength(
  graph: FloorplanGraph,
  wallId: string,
  targetLengthM: number,
  options?: SetWallLengthOptions,
): FloorplanGraph {
  const wall = graph.walls[wallId];
  if (!wall || !Number.isFinite(targetLengthM) || targetLengthM < SNAP_EPSILON_M) {
    return graph;
  }
  const start = graph.vertices[wall.start_vertex_id];
  const end = graph.vertices[wall.end_vertex_id];
  if (!start || !end) return graph;

  const currentLen = distance2D(start, end);
  if (currentLen < 1e-6) return graph;

  const ux = (end.x - start.x) / currentLen;
  const uy = (end.y - start.y) / currentLen;
  const deltaLen = targetLengthM - currentLen;
  const anchor = options?.anchor ?? "start";
  const keepRect = options?.keepRectangleAligned ?? true;

  const nextVertices: Record<string, Vertex2D> = {};
  for (const [id, v] of Object.entries(graph.vertices)) {
    nextVertices[id] = { ...v };
  }

  let movedVertexId: string | null = null;
  let shiftX = 0;
  let shiftY = 0;

  if (anchor === "start") {
    shiftX = ux * deltaLen;
    shiftY = uy * deltaLen;
    movedVertexId = wall.end_vertex_id;
    nextVertices[movedVertexId] = {
      id: movedVertexId,
      x: roundMeters(end.x + shiftX),
      y: roundMeters(end.y + shiftY),
    };
  } else if (anchor === "end") {
    shiftX = -ux * deltaLen;
    shiftY = -uy * deltaLen;
    movedVertexId = wall.start_vertex_id;
    nextVertices[movedVertexId] = {
      id: movedVertexId,
      x: roundMeters(start.x + shiftX),
      y: roundMeters(start.y + shiftY),
    };
  } else {
    const halfShiftX = ux * (deltaLen / 2);
    const halfShiftY = uy * (deltaLen / 2);
    nextVertices[wall.start_vertex_id] = {
      id: wall.start_vertex_id,
      x: roundMeters(start.x - halfShiftX),
      y: roundMeters(start.y - halfShiftY),
    };
    nextVertices[wall.end_vertex_id] = {
      id: wall.end_vertex_id,
      x: roundMeters(end.x + halfShiftX),
      y: roundMeters(end.y + halfShiftY),
    };
  }

  // Keep 4-vertex orthogonal rectangular rooms aligned when moving a single corner
  if (keepRect && movedVertexId) {
    const isHorizontal = Math.abs(uy) < ORTHO_EPS;
    const isVertical = Math.abs(ux) < ORTHO_EPS;
    if (isHorizontal || isVertical) {
      const movedOrigin = graph.vertices[movedVertexId]!;
      for (const room of Object.values(graph.rooms)) {
        if (room.vertex_ids.length !== 4 || !room.wall_ids.includes(wallId)) {
          continue;
        }
        for (const vid of room.vertex_ids) {
          if (vid === wall.start_vertex_id || vid === wall.end_vertex_id) {
            continue;
          }
          const v = graph.vertices[vid];
          if (!v) continue;
          const aligned = isHorizontal
            ? Math.abs(v.x - movedOrigin.x) < ORTHO_EPS
            : Math.abs(v.y - movedOrigin.y) < ORTHO_EPS;
          if (aligned) {
            nextVertices[vid] = {
              id: vid,
              x: roundMeters(v.x + shiftX),
              y: roundMeters(v.y + shiftY),
            };
          }
        }
      }
    }
  }

  return rebuildFloorplanGraph(
    nextVertices,
    graph.walls,
    graph.rooms,
    graph.vertices,
  );
}

export function moveVertex(
  graph: FloorplanGraph,
  vertexId: string,
  x: number,
  y: number,
): FloorplanGraph {
  if (!graph.vertices[vertexId]) {
    return graph;
  }
  const nextVertices: Record<string, Vertex2D> = {};
  for (const [id, v] of Object.entries(graph.vertices)) {
    nextVertices[id] =
      id === vertexId
        ? { id, x: roundMeters(x), y: roundMeters(y) }
        : { ...v };
  }
  return rebuildFloorplanGraph(
    nextVertices,
    graph.walls,
    graph.rooms,
    graph.vertices,
  );
}

export function deleteWall(
  graph: FloorplanGraph,
  wallId: string,
): FloorplanGraph {
  if (!graph.walls[wallId]) {
    return graph;
  }
  const nextWalls: Record<string, WallSegment> = {};
  for (const [id, w] of Object.entries(graph.walls)) {
    if (id !== wallId) {
      nextWalls[id] = { ...w };
    }
  }
  return rebuildFloorplanGraph(
    graph.vertices,
    nextWalls,
    graph.rooms,
    graph.vertices,
  );
}

export function renameRoom(
  graph: FloorplanGraph,
  roomId: string,
  name: string,
): FloorplanGraph {
  const existing = graph.rooms[roomId];
  const trimmed = name.trim();
  if (!existing || !trimmed) {
    return graph;
  }
  return {
    ...graph,
    rooms: {
      ...graph.rooms,
      [roomId]: { ...existing, name: trimmed },
    },
  };
}
