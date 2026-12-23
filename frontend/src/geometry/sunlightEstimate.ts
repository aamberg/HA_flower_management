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
  PlantSunlightEstimate,
} from "../api/types";
import {
  getRoomPolygon,
  pointInPolygonPoints,
  type Point2D,
} from "./pointInPolygon";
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

export type SeasonKey = "spring" | "summer" | "autumn" | "winter";

export const SEASON_DATES: ReadonlyArray<{ key: SeasonKey; monthDay: string }> =
  [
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
  y: number;
  points: Point2D[];
}

export interface SunlightOcclusionScene {
  boxes: OrientedBox3D[];
  ceilings: CeilingPolygon[];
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

  const wallHeight = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;
  const defaultThickness =
    floor.wall_thickness_m > 0 ? floor.wall_thickness_m : 0.15;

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
      const box = makeWallObb(
        a.x,
        a.y,
        cosA,
        sinA,
        0,
        length,
        0,
        wallHeight,
        thickness,
      );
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
        const sillBox = makeWallObb(
          a.x,
          a.y,
          cosA,
          sinA,
          clampedStart,
          endM,
          0,
          sillY,
          thickness,
        );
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
      if (op.kind === "door" && !resolveOpeningIsOpen(op, openingStates)) {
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
      }

      cursor = endM;
    }

    if (cursor < length - 0.005) {
      const endPier = makeWallObb(
        a.x,
        a.y,
        cosA,
        sinA,
        cursor,
        length,
        0,
        wallHeight,
        thickness,
      );
      if (endPier) boxes.push(endPier);
    }
  }

  // 2. Room ceilings at y = wallHeight
  for (const room of Object.values(floor.rooms)) {
    const poly = getRoomPolygon(room, floor.vertices);
    if (poly.length >= 3) {
      ceilings.push({ y: wallHeight, points: poly });
    }
  }

  // 3. Furniture oriented bounding boxes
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

  return { boxes, ceilings };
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
    if (lox < -box.hx || lox > box.hx) return false;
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
    if (tMin > tMax) return false;
  }

  // Y slab (world Y = local Y)
  if (Math.abs(dy) < 1e-8) {
    if (ry < -box.hy || ry > box.hy) return false;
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
    if (tMin > tMax) return false;
  }

  // Z slab
  if (Math.abs(ldz) < 1e-8) {
    if (loz < -box.hz || loz > box.hz) return false;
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
    if (tMin > tMax) return false;
  }

  if (box.skipIfInside) {
    return tMin > RAY_ORIGIN_EPS && tMax >= tMin;
  }
  return tMax >= Math.max(RAY_ORIGIN_EPS, tMin);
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
  const stepMin = Math.max(
    1,
    Math.round(options?.stepMinutes ?? SUNLIGHT_SAMPLE_STEP_MIN),
  );
  const year = options?.year ?? new Date().getUTCFullYear();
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
  const results: Record<SeasonKey, number> = {
    spring: 0,
    summer: 0,
    autumn: 0,
    winter: 0,
  };

  for (const { key, monthDay } of SEASON_DATES) {
    const dateIso = `${String(year).padStart(4, "0")}-${monthDay}`;
    let sunlitMinutes = 0;

    for (let minutes = 0; minutes < 1440; minutes += stepMin) {
      const date = buildDateAtLocalMinutes(
        dateIso,
        minutes,
        location.time_zone,
      );
      const solarPos = computeSolarPosition(
        date,
        location.latitude,
        location.longitude,
      );
      if (!solarPos.isDaylight) continue;

      const lightDir = solarPositionToLightDirection(solarPos, northAngleDeg);
      if (!isSunlightRayOccluded(origin, lightDir, scene)) {
        sunlitMinutes += stepMin;
      }
    }

    results[key] = Math.max(0, Math.min(1440, Math.round(sunlitMinutes)));
  }

  return {
    spring_min: results.spring,
    summer_min: results.summer,
    autumn_min: results.autumn,
    winter_min: results.winter,
    computed_at: options?.computedAt ?? new Date().toISOString(),
  };
}
