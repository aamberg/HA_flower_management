/**
 * Pure 3D seasonal daily sunlight estimator for plants.
 *
 * Strictly zero DOM and zero Three.js imports so it runs identically in Node
 * (Vitest) and the browser.
 *
 * Coordinate convention (matching HA Flower Management):
 * - 2D floorplan `(x, y)` maps directly to 3D `(x, 0, y)`.
 * - Vertical height is `+Y` (`0` = floor, `wall_height_m` = ceiling).
 * - Solar direction points FROM the plant canopy TOWARD the sun.
 */

import type {
  Floor,
  Flower,
  HomeLocation,
  OpeningStateReading,
  PlaceableItem,
  PlantLightLevel,
  PlantSunlightEstimate,
} from "../api/types";
import { getRoomPolygon, pointInPolygonPoints, type Point2D } from "./pointInPolygon";
import {
  buildDateAtLocalMinutes,
  computeSolarPosition,
  solarPositionToLightDirection,
  type Vec3,
} from "./sunPosition";
import { resolveOpeningDimensions, resolveOpeningIsOpen } from "./wallOpenings";

export const SUNLIGHT_SAMPLE_STEP_MIN = 10;
const RAY_ORIGIN_EPS = 1e-3;
const DEFAULT_CANOPY_HEIGHT_FACTOR = 0.55;
const SKY_HEMISPHERE_SAMPLES = 32;
const INDIRECT_BRIGHT_THRESHOLD = 0.16;
const DEG_TO_RAD = Math.PI / 180;

export type SeasonKey = "spring" | "summer" | "autumn" | "winter";

export const SEASON_DATES: ReadonlyArray<{ key: SeasonKey; monthDay: string }> = [
  { key: "spring", monthDay: "03-20" },
  { key: "summer", monthDay: "06-21" },
  { key: "autumn", monthDay: "09-22" },
  { key: "winter", monthDay: "12-21" },
];

interface OrientedBox3D {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  /** cos(-rotY) and sin(-rotY) for inverse rotation into box local XZ frame. */
  invCos: number;
  invSin: number;
  skipIfInside: boolean;
}

interface CeilingPolygon {
  roomId: string;
  y: number;
  points: Point2D[];
}

export interface SunlightPortal {
  wallId: string;
  cx: number;
  cy: number;
  cz: number;
  /** Unit normal in XZ perpendicular to wall segment. */
  nx: number;
  nz: number;
  /** +1 or -1 pointing outward from room; 0 for freestanding walls. */
  outwardSign: number;
  areaM2: number;
  isExterior: boolean;
  adjacentRoomIds: string[];
}

export interface SunlightOcclusionScene {
  boxes: OrientedBox3D[];
  ceilings: CeilingPolygon[];
  portals: SunlightPortal[];
}

export interface EstimateSunlightOptions {
  /** Optional explicit total plant height in meters (avoids importing Three.js). */
  effectiveHeightM?: number;
  /** Sampling interval in minutes (default: 10). */
  stepMinutes?: number;
  /** Reference year for seasonal dates (default: current UTC year). */
  year?: number;
  /** Optional timestamp override for computed_at (for deterministic tests). */
  computedAt?: string;
}

/**
 * Round daily sunlight minutes up to whole hours (`0` stays `0`, `1–60` -> `1`, etc.).
 */
export function formatSunlightHours(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return 0;
  }
  return Math.ceil(minutes / 60);
}

function makeWallObb(
  ax: number,
  ay: number,
  cosA: number,
  sinA: number,
  startM: number,
  endM: number,
  yBottom: number,
  yTop: number,
  thickness: number,
): OrientedBox3D | null {
  const segW = endM - startM;
  const segH = yTop - yBottom;
  if (segW < 0.005 || segH < 0.005 || thickness < 0.005) {
    return null;
  }
  const midM = (startM + endM) / 2;
  const cx = ax + midM * cosA;
  const cz = ay + midM * sinA;
  // Wall Three.js rotation.y = -alpha, so inverse rotation uses +alpha:
  // lx = rx * cosA + rz * sinA, lz = -rx * sinA + rz * cosA.
  return {
    cx,
    cy: (yBottom + yTop) / 2,
    cz,
    hx: segW / 2,
    hy: segH / 2,
    hz: thickness / 2,
    invCos: cosA,
    invSin: -sinA,
    skipIfInside: false,
  };
}

/**
 * Build reusable 3D occlusion geometry (wall slices with hollow openings,
 * closed solid doors, room ceilings, and furniture bounding boxes).
 */
export function buildSunlightOcclusionScene(
  floor: Floor,
  placeables: ReadonlyArray<PlaceableItem> = [],
  openingStates?: Record<string, OpeningStateReading>,
): SunlightOcclusionScene {
  const boxes: OrientedBox3D[] = [];
  const ceilings: CeilingPolygon[] = [];
  const portals: SunlightPortal[] = [];

  const wallHeight = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;
  const defaultThickness = floor.wall_thickness_m > 0 ? floor.wall_thickness_m : 0.15;

  // Precompute room polygons and wall-to-room adjacency for exterior portal detection
  const roomPolys: Array<{ roomId: string; points: Point2D[] }> = [];
  const wallAdjacentRooms = new Map<string, string[]>();
  for (const room of Object.values(floor.rooms)) {
    const poly = getRoomPolygon(room, floor.vertices);
    if (poly.length >= 3) {
      roomPolys.push({ roomId: room.id, points: poly });
      ceilings.push({ roomId: room.id, y: wallHeight, points: poly });
    }
    for (const wid of room.wall_ids) {
      const list = wallAdjacentRooms.get(wid);
      if (list) {
        list.push(room.id);
      } else {
        wallAdjacentRooms.set(wid, [room.id]);
      }
    }
  }

  // 1. Walls with hollow cutouts for windows, terrace doors, and open doors
  for (const wall of Object.values(floor.walls)) {
    const a = floor.vertices[wall.start_vertex_id];
    const b = floor.vertices[wall.end_vertex_id];
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-4) continue;

    const cosA = dx / length;
    const sinA = dy / length;
    const thickness = wall.thickness_m ?? defaultThickness;

    const validOpenings = (wall.openings ?? [])
      .map((op) => {
        const dims = resolveOpeningDimensions(op, wallHeight);
        const startM = Math.max(0, op.offset_m - dims.width_m / 2);
        const endM = Math.min(length, op.offset_m + dims.width_m / 2);
        return { op, dims, startM, endM };
      })
      .filter((entry) => entry.endM - entry.startM > 0.05)
      .sort((x, y) => x.startM - y.startM);

    if (validOpenings.length === 0) {
      const box = makeWallObb(a.x, a.y, cosA, sinA, 0, length, 0, wallHeight, thickness);
      if (box) boxes.push(box);
      continue;
    }

    let cursor = 0;
    for (const { op, dims, startM, endM } of validOpenings) {
      const clampedStart = Math.max(cursor, startM);
      if (endM <= clampedStart + 0.05) continue;

      if (clampedStart > cursor + 0.005) {
        const pier = makeWallObb(
          a.x,
          a.y,
          cosA,
          sinA,
          cursor,
          clampedStart,
          0,
          wallHeight,
          thickness,
        );
        if (pier) boxes.push(pier);
      }

      const sillY = dims.sill_height_m;
      const headY = Math.min(wallHeight, sillY + dims.height_m);

      if (sillY > 0.01) {
        const sillBox = makeWallObb(a.x, a.y, cosA, sinA, clampedStart, endM, 0, sillY, thickness);
        if (sillBox) boxes.push(sillBox);
      }

      if (headY < wallHeight - 0.01) {
        const lintelBox = makeWallObb(
          a.x,
          a.y,
          cosA,
          sinA,
          clampedStart,
          endM,
          headY,
          wallHeight,
          thickness,
        );
        if (lintelBox) boxes.push(lintelBox);
      }

      // Closed solid doors block sunlight; open doors, windows, and terrace doors pass light.
      const isClosedDoor = op.kind === "door" && !resolveOpeningIsOpen(op, openingStates);
      if (isClosedDoor) {
        const doorBox = makeWallObb(
          a.x,
          a.y,
          cosA,
          sinA,
          clampedStart,
          endM,
          sillY,
          headY,
          Math.min(thickness, 0.05),
        );
        if (doorBox) boxes.push(doorBox);
      } else {
        const openW = endM - clampedStart;
        const openH = Math.max(0, headY - sillY);
        if (openW > 0.05 && openH > 0.05) {
          const midM = (clampedStart + endM) / 2;
          const pcx = a.x + midM * cosA;
          const pcz = a.y + midM * sinA;
          const nx = -sinA;
          const nz = cosA;
          const adjRooms = wallAdjacentRooms.get(wall.id) ?? [];
          const isExterior = adjRooms.length < 2;
          let outwardSign = 0;
          if (adjRooms.length === 1) {
            const probeDist = Math.max(0.18, thickness * 0.75);
            const plusInRoom = roomPolys.some(
              (r) =>
                r.roomId === adjRooms[0] &&
                pointInPolygonPoints(
                  { x: pcx + nx * probeDist, y: pcz + nz * probeDist },
                  r.points,
                ),
            );
            const minusInRoom = roomPolys.some(
              (r) =>
                r.roomId === adjRooms[0] &&
                pointInPolygonPoints(
                  { x: pcx - nx * probeDist, y: pcz - nz * probeDist },
                  r.points,
                ),
            );
            if (plusInRoom && !minusInRoom) {
              outwardSign = -1;
            } else if (minusInRoom && !plusInRoom) {
              outwardSign = 1;
            }
          }
          portals.push({
            wallId: wall.id,
            cx: pcx,
            cy: (sillY + headY) / 2,
            cz: pcz,
            nx,
            nz,
            outwardSign,
            areaM2: openW * openH,
            isExterior,
            adjacentRoomIds: adjRooms,
          });
        }
      }

      cursor = endM;
    }

    if (cursor < length - 0.005) {
      const endPier = makeWallObb(a.x, a.y, cosA, sinA, cursor, length, 0, wallHeight, thickness);
      if (endPier) boxes.push(endPier);
    }
  }

  // 2. Furniture oriented bounding boxes
  for (const item of placeables) {
    if (item.floor_id !== floor.id) continue;
    const widthM = Math.max(0.01, item.width_m);
    const depthM = Math.max(0.01, item.depth_m);
    const heightM = Math.max(0.01, item.height_m);
    const zM = Math.max(0, item.z ?? 0);
    // In Three.js FurnitureSceneBuilder, rotation.y = -rotation_rad
    const cosR = Math.cos(item.rotation_rad ?? 0);
    const sinR = Math.sin(item.rotation_rad ?? 0);
    boxes.push({
      cx: item.x,
      cy: zM + heightM / 2,
      cz: item.y,
      hx: widthM / 2,
      hy: heightM / 2,
      hz: depthM / 2,
      invCos: cosR,
      invSin: -sinR,
      skipIfInside: true,
    });
  }

  return { boxes, ceilings, portals };
}

/**
 * Ray-vs-OBB slab test returning the entry hit distance `t >= RAY_ORIGIN_EPS`,
 * or `null` when there is no intersection in front of the origin.
 */
function rayObbHitDistance(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: OrientedBox3D,
): number | null {
  const rx = ox - box.cx;
  const ry = oy - box.cy;
  const rz = oz - box.cz;

  // Transform origin and direction into box local XZ frame
  const lox = rx * box.invCos - rz * box.invSin;
  const loz = rx * box.invSin + rz * box.invCos;
  const ldx = dx * box.invCos - dz * box.invSin;
  const ldz = dx * box.invSin + dz * box.invCos;

  let tMin = Number.NEGATIVE_INFINITY;
  let tMax = Number.POSITIVE_INFINITY;

  // X slab
  if (Math.abs(ldx) < 1e-8) {
    if (lox < -box.hx || lox > box.hx) return null;
  } else {
    let t1 = (-box.hx - lox) / ldx;
    let t2 = (box.hx - lox) / ldx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Y slab (world Y = local Y)
  if (Math.abs(dy) < 1e-8) {
    if (ry < -box.hy || ry > box.hy) return null;
  } else {
    let t1 = (-box.hy - ry) / dy;
    let t2 = (box.hy - ry) / dy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Z slab
  if (Math.abs(ldz) < 1e-8) {
    if (loz < -box.hz || loz > box.hz) return null;
  } else {
    let t1 = (-box.hz - loz) / ldz;
    let t2 = (box.hz - loz) / ldz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (box.skipIfInside) {
    return tMin > RAY_ORIGIN_EPS && tMax >= tMin ? tMin : null;
  }
  const hitT = Math.max(RAY_ORIGIN_EPS, tMin);
  return tMax >= hitT ? hitT : null;
}

/**
 * Ray-vs-OBB slab test returning true when the ray intersects the box in front
 * of the origin.
 */
function rayIntersectsObb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: OrientedBox3D,
): boolean {
  return rayObbHitDistance(ox, oy, oz, dx, dy, dz, box) !== null;
}

/** Test whether any occluder blocks the segment from `origin` to `target`. */
function isSegmentOccluded(origin: Vec3, target: Vec3, scene: SunlightOcclusionScene): boolean {
  const vx = target.x - origin.x;
  const vy = target.y - origin.y;
  const vz = target.z - origin.z;
  const dist = Math.hypot(vx, vy, vz);
  if (dist < 0.05) return false;
  const dx = vx / dist;
  const dy = vy / dist;
  const dz = vz / dist;
  const maxT = dist - 0.04;

  for (let i = 0; i < scene.boxes.length; i++) {
    const hitT = rayObbHitDistance(origin.x, origin.y, origin.z, dx, dy, dz, scene.boxes[i]!);
    if (hitT !== null && hitT < maxT) {
      return true;
    }
  }
  return false;
}

/** Deterministic Fibonacci hemisphere directions for sky-view factor sampling. */
const SKY_HEMISPHERE_DIRS: ReadonlyArray<{ dir: Vec3; weight: number }> = (() => {
  const dirs: Array<{ dir: Vec3; weight: number }> = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < SKY_HEMISPHERE_SAMPLES; i++) {
    const u = (i + 0.5) / SKY_HEMISPHERE_SAMPLES;
    // Elevation between ~8° and ~84°
    const sinElev = 0.14 + u * 0.85;
    const cosElev = Math.sqrt(Math.max(0, 1 - sinElev * sinElev));
    const phi = i * goldenAngle;
    dirs.push({
      dir: {
        x: cosElev * Math.cos(phi),
        y: sinElev,
        z: cosElev * Math.sin(phi),
      },
      weight: sinElev,
    });
  }
  return dirs;
})();

/** Compute cosine-weighted hemispherical sky-view factor in [0, 1]. */
export function computeSkyViewFactor(origin: Vec3, scene: SunlightOcclusionScene): number {
  let visibleWeight = 0;
  let totalWeight = 0;
  for (let i = 0; i < SKY_HEMISPHERE_DIRS.length; i++) {
    const sample = SKY_HEMISPHERE_DIRS[i]!;
    totalWeight += sample.weight;
    if (!isSunlightRayOccluded(origin, sample.dir, scene)) {
      visibleWeight += sample.weight;
    }
  }
  return totalWeight > 0 ? visibleWeight / totalWeight : 0;
}

interface CoupledPortal {
  portal: SunlightPortal;
  geoFactor: number;
}

function findPlantRoomIds(x: number, z: number, scene: SunlightOcclusionScene): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < scene.ceilings.length; i++) {
    const c = scene.ceilings[i]!;
    if (pointInPolygonPoints({ x, y: z }, c.points)) {
      ids.add(c.roomId);
    }
  }
  return ids;
}

function precomputeCoupledPortals(
  origin: Vec3,
  plantRoomIds: Set<string>,
  scene: SunlightOcclusionScene,
): CoupledPortal[] {
  const coupled: CoupledPortal[] = [];
  for (let i = 0; i < scene.portals.length; i++) {
    const portal = scene.portals[i]!;
    if (!portal.isExterior) continue;

    const dx = portal.cx - origin.x;
    const dy = portal.cy - origin.y;
    const dz = portal.cz - origin.z;
    const dist = Math.max(0.5, Math.hypot(dx, dy, dz));

    // Probe point slightly inside the room from the portal center to avoid hitting the opening frame
    const inset = portal.outwardSign !== 0 ? -0.18 * portal.outwardSign : 0;
    const target: Vec3 = {
      x: portal.cx + portal.nx * inset,
      y: portal.cy,
      z: portal.cz + portal.nz * inset,
    };

    const hasLineOfSight = !isSegmentOccluded(origin, target, scene);
    let visibility = 0;
    if (hasLineOfSight) {
      visibility = 1.0;
    } else if (portal.adjacentRoomIds.some((rid) => plantRoomIds.has(rid))) {
      // 1-bounce indirect light off sunlit walls/floor within the same room
      visibility = 0.45;
    }

    if (visibility <= 0) continue;
    const geoFactor = visibility * (portal.areaM2 / (1.0 + 0.35 * dist * dist));
    if (geoFactor > 0.005) {
      coupled.push({ portal, geoFactor });
    }
  }
  return coupled;
}

/**
 * Classify a plant's overall seasonal light exposure into a horticultural
 * light-level category.
 */
export function classifyPlantLightLevel(
  estimate: Pick<
    PlantSunlightEstimate,
    | "spring_min"
    | "summer_min"
    | "autumn_min"
    | "winter_min"
    | "spring_indirect_min"
    | "summer_indirect_min"
    | "autumn_indirect_min"
    | "winter_indirect_min"
  >,
): PlantLightLevel {
  const avgDirect =
    (estimate.spring_min + estimate.summer_min + estimate.autumn_min + estimate.winter_min) / 4;
  const avgIndirect =
    ((estimate.spring_indirect_min ?? 0) +
      (estimate.summer_indirect_min ?? 0) +
      (estimate.autumn_indirect_min ?? 0) +
      (estimate.winter_indirect_min ?? 0)) /
    4;
  const avgTotal = avgDirect + avgIndirect;

  if (avgDirect >= 240) {
    return "full_sun";
  }
  if (avgDirect >= 90 || avgTotal >= 300) {
    return "bright_indirect";
  }
  if (avgTotal >= 120) {
    return "medium_indirect";
  }
  return "low_light";
}

/** Test whether a ray from `origin` toward `direction` hits any occluder. */
export function isSunlightRayOccluded(
  origin: Vec3,
  direction: Vec3,
  scene: SunlightOcclusionScene,
): boolean {
  const { x: ox, y: oy, z: oz } = origin;
  const { x: dx, y: dy, z: dz } = direction;

  // Room ceilings (only if ray travels upward toward the ceiling plane)
  if (dy > 1e-6) {
    for (let i = 0; i < scene.ceilings.length; i++) {
      const ceiling = scene.ceilings[i]!;
      const t = (ceiling.y - oy) / dy;
      if (t <= RAY_ORIGIN_EPS) continue;
      const hx = ox + t * dx;
      const hz = oz + t * dz;
      if (pointInPolygonPoints({ x: hx, y: hz }, ceiling.points)) {
        return true;
      }
    }
  }

  // Walls, closed solid doors, and furniture boxes
  for (let i = 0; i < scene.boxes.length; i++) {
    if (rayIntersectsObb(ox, oy, oz, dx, dy, dz, scene.boxes[i]!)) {
      return true;
    }
  }

  return false;
}

export interface SeasonalSolarRay {
  dir: Vec3;
  elevPow055: number;
  elevPow050: number;
}

export interface SeasonalSolarTable {
  stepMinutes: number;
  seasons: Record<SeasonKey, SeasonalSolarRay[]>;
}

/**
 * Precompute daylight solar ray directions for all four seasons once per floor
 * so multi-point sampling (e.g. Spot Finder grid) avoids redundant solar math.
 */
export function buildSeasonalSolarTable(
  location: HomeLocation,
  northAngleDeg: number,
  options?: Pick<EstimateSunlightOptions, "stepMinutes" | "year">,
): SeasonalSolarTable {
  const stepMin = Math.max(1, Math.round(options?.stepMinutes ?? SUNLIGHT_SAMPLE_STEP_MIN));
  const year = options?.year ?? new Date().getUTCFullYear();
  const seasons: Record<SeasonKey, SeasonalSolarRay[]> = {
    spring: [],
    summer: [],
    autumn: [],
    winter: [],
  };

  for (const { key, monthDay } of SEASON_DATES) {
    const dateIso = `${String(year).padStart(4, "0")}-${monthDay}`;
    const rays = seasons[key];
    for (let minutes = 0; minutes < 1440; minutes += stepMin) {
      const date = buildDateAtLocalMinutes(dateIso, minutes, location.time_zone);
      const solarPos = computeSolarPosition(date, location.latitude, location.longitude);
      if (!solarPos.isDaylight) continue;
      const sinElev = Math.max(0, Math.sin(solarPos.elevationDeg * DEG_TO_RAD));
      rays.push({
        dir: solarPositionToLightDirection(solarPos, northAngleDeg),
        elevPow055: Math.pow(sinElev, 0.55),
        elevPow050: Math.pow(sinElev, 0.5),
      });
    }
  }

  return { stepMinutes: stepMin, seasons };
}

/**
 * Evaluate seasonal direct and bright-indirect daily sunlight minutes at an
 * arbitrary 3D canopy point using a pre-built occlusion scene and solar table.
 */
export function estimatePointSunlightWithScene(
  origin: Vec3,
  scene: SunlightOcclusionScene,
  solarTable: SeasonalSolarTable,
  computedAt?: string,
): PlantSunlightEstimate {
  const skyViewFactor = computeSkyViewFactor(origin, scene);
  const plantRoomIds = findPlantRoomIds(origin.x, origin.z, scene);
  const coupledPortals = precomputeCoupledPortals(origin, plantRoomIds, scene);
  const stepMin = solarTable.stepMinutes;

  const directResults: Record<SeasonKey, number> = {
    spring: 0,
    summer: 0,
    autumn: 0,
    winter: 0,
  };
  const indirectResults: Record<SeasonKey, number> = {
    spring: 0,
    summer: 0,
    autumn: 0,
    winter: 0,
  };

  for (const { key } of SEASON_DATES) {
    const rays = solarTable.seasons[key];
    let sunlitMinutes = 0;
    let indirectMinutes = 0;

    for (let i = 0; i < rays.length; i++) {
      const ray = rays[i]!;
      const lightDir = ray.dir;
      if (!isSunlightRayOccluded(origin, lightDir, scene)) {
        sunlitMinutes += stepMin;
        continue;
      }

      // Shaded from direct sunbeam: estimate bright indirect daylight from
      // sky-view factor + window/terrace portal bounce irradiance.
      const skyScore = skyViewFactor * ray.elevPow055 * 1.4;
      let bounceScore = 0;
      for (let p = 0; p < coupledPortals.length; p++) {
        const { portal, geoFactor } = coupledPortals[p]!;
        const rawDot = portal.nx * lightDir.x + portal.nz * lightDir.z;
        const sunIncidence =
          portal.outwardSign === 0 ? Math.abs(rawDot) : Math.max(0, rawDot * portal.outwardSign);
        bounceScore += geoFactor * ray.elevPow050 * (0.3 + 0.7 * sunIncidence);
      }

      if (skyScore + bounceScore >= INDIRECT_BRIGHT_THRESHOLD) {
        indirectMinutes += stepMin;
      }
    }

    directResults[key] = Math.max(0, Math.min(1440, Math.round(sunlitMinutes)));
    indirectResults[key] = Math.max(0, Math.min(1440, Math.round(indirectMinutes)));
  }

  const estimate: PlantSunlightEstimate = {
    spring_min: directResults.spring,
    summer_min: directResults.summer,
    autumn_min: directResults.autumn,
    winter_min: directResults.winter,
    spring_indirect_min: indirectResults.spring,
    summer_indirect_min: indirectResults.summer,
    autumn_indirect_min: indirectResults.autumn,
    winter_indirect_min: indirectResults.winter,
    computed_at: computedAt ?? new Date().toISOString(),
  };
  estimate.light_level = classifyPlantLightLevel(estimate);
  return estimate;
}

/**
 * Estimate direct daily sunlight minutes for a plant across Spring, Summer,
 * Autumn, and Winter dates (Mar 20, Jun 21, Sep 22, Dec 21).
 */
export function estimatePlantSeasonalSunlight(
  flower: Pick<Flower, "x" | "y" | "z" | "diameter_m" | "height_m">,
  floor: Floor,
  placeables: ReadonlyArray<PlaceableItem>,
  location: HomeLocation,
  openingStates?: Record<string, OpeningStateReading>,
  options?: EstimateSunlightOptions,
): PlantSunlightEstimate {
  const northAngleDeg = floor.north_angle_deg ?? 0;

  const fallbackHeight = Math.max(
    0.18,
    Math.min(4.0, (flower.diameter_m > 0 ? flower.diameter_m : 0.35) * 1.4),
  );
  const heightM =
    options?.effectiveHeightM !== undefined &&
    Number.isFinite(options.effectiveHeightM) &&
    options.effectiveHeightM > 0
      ? options.effectiveHeightM
      : typeof flower.height_m === "number" && Number.isFinite(flower.height_m)
        ? Math.max(0.05, Math.min(4.0, flower.height_m))
        : fallbackHeight;

  const origin: Vec3 = {
    x: flower.x,
    y: Math.max(0, flower.z ?? 0) + heightM * DEFAULT_CANOPY_HEIGHT_FACTOR,
    z: flower.y,
  };

  const scene = buildSunlightOcclusionScene(floor, placeables, openingStates);
  const solarTable = buildSeasonalSolarTable(location, northAngleDeg, {
    stepMinutes: options?.stepMinutes,
    year: options?.year,
  });
  return estimatePointSunlightWithScene(origin, scene, solarTable, options?.computedAt);
}
