/**
 * Pure 3D floorplan Spot Sampler and Ranked Candidate Finder for Spot Finder.
 *
 * Precomputes a cacheable per-floor seasonal sunlight sample grid across room
 * floors (and outdoor zones) plus elevated `can_place_flowers` furniture
 * surfaces, then re-scores all candidates instantaneously with zero additional
 * raycasts when switching target plants or species.
 *
 * Strictly zero DOM and zero Three.js imports.
 */

import { resolveFlowerClimateMetrics } from "../api/status";
import type {
  Floor,
  HomeLocation,
  OpeningStateReading,
  PlaceableItem,
  PlantSunlightEstimate,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../api/types";
import { getFurnitureSurfaceZ, isPointInFurniture } from "./furnitureSnap";
import type { PlantEnvironmentNeeds } from "./plantNeeds";
import {
  findRoomForPoint,
  findZoneForPoint,
  getRoomPolygon,
  projectPointToSegment,
} from "./pointInPolygon";
import { type SpotSuitabilityResult, scoreSpotSuitability } from "./spotSuitability";
import {
  buildSeasonalSolarTable,
  buildSunlightOcclusionScene,
  estimatePointSunlightWithScene,
} from "./sunlightEstimate";

export const DEFAULT_SPOT_GRID_SPACING_M = 0.5;
export const DEFAULT_SPOT_SUNLIGHT_STEP_MIN = 30;
export const DEFAULT_WALL_CLEARANCE_M = 0.25;
export const DEFAULT_CANOPY_OFFSET_M = 0.35;
export const DEFAULT_TOP_SPOT_COUNT = 3;
export const DEFAULT_MIN_PIN_SEPARATION_M = 1.2;
const FURNITURE_EDGE_MARGIN_M = 0.12;
const NON_PLANT_FURNITURE_PAD_M = 0.05;

export type SpotSampleSurface = "floor" | "furniture";

export interface CandidateSpotPoint {
  id: string;
  x: number;
  y: number;
  z: number;
  surface: SpotSampleSurface;
  room_id: string | null;
  zone_id: string | null;
  placeable_id: string | null;
}

export interface SunlightGridSample extends CandidateSpotPoint {
  sunlight: PlantSunlightEstimate;
}

export interface FloorSunlightGrid {
  floor_id: string;
  cache_key: string;
  grid_spacing_m: number;
  step_minutes: number;
  samples: SunlightGridSample[];
  computed_at: string;
}

export interface ScoredSpotSample extends SunlightGridSample {
  suitability: SpotSuitabilityResult;
}

export interface RankedSpotPin {
  rank: number;
  sample: ScoredSpotSample;
  score: number;
}

export interface FloorSpotMap {
  floor_id: string;
  cache_key: string;
  grid_spacing_m: number;
  samples: ScoredSpotSample[];
  best_spots: RankedSpotPin[];
}

export interface BuildSpotGridOptions {
  /** Grid spacing in meters for floor and furniture surface sampling (default: 0.5 m). */
  gridSpacingM?: number;
  /** Solar raycast step in minutes (default: 30 min for fast grid evaluation). */
  stepMinutes?: number;
  /** Minimum clearance from wall faces in meters (default: 0.25 m). */
  wallClearanceM?: number;
  /** Canopy elevation above resting surface for sunlight raycasting (default: 0.35 m). */
  canopyOffsetM?: number;
  /** Reference year for seasonal dates (default: current UTC year). */
  year?: number;
  /** Optional deterministic timestamp override for computed_at. */
  computedAt?: string;
}

export interface BuildSpotGridAsyncOptions extends BuildSpotGridOptions {
  /** Number of candidate points evaluated per async chunk (default: 24). */
  chunkSize?: number;
  /** Optional AbortSignal to cancel in-flight grid computation. */
  signal?: AbortSignal;
  /** Optional progress callback invoked after each chunk. */
  onProgress?: (completed: number, total: number) => void;
}

export interface EvaluateSpotMapOptions {
  /** Maximum number of ranked callout pins to extract (default: 3). */
  maxPins?: number;
  /** Minimum 2D horizontal distance between pins in meters (default: 1.2 m). */
  minSeparationM?: number;
}

function roundM(value: number): number {
  return Math.round(value * 1000) / 1000;
}

interface WallSegmentCache {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  halfThickness: number;
}

function buildWallSegments(floor: Floor): WallSegmentCache[] {
  const defaultThickness = floor.wall_thickness_m > 0 ? floor.wall_thickness_m : 0.15;
  const segments: WallSegmentCache[] = [];
  for (const wall of Object.values(floor.walls)) {
    const a = floor.vertices[wall.start_vertex_id];
    const b = floor.vertices[wall.end_vertex_id];
    if (!a || !b) continue;
    segments.push({
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      halfThickness: (wall.thickness_m ?? defaultThickness) / 2,
    });
  }
  return segments;
}

function isTooCloseToWalls(
  x: number,
  y: number,
  walls: readonly WallSegmentCache[],
  clearanceM: number,
): boolean {
  const pt = { x, y };
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i]!;
    const proj = projectPointToSegment(pt, { x: w.ax, y: w.ay }, { x: w.bx, y: w.by });
    if (proj.distance < w.halfThickness + clearanceM) {
      return true;
    }
  }
  return false;
}

interface Bounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function expandBoundsWithPoints(
  bounds: Bounds2D,
  points: ReadonlyArray<{ x: number; y: number }>,
): void {
  for (const pt of points) {
    bounds.minX = Math.min(bounds.minX, pt.x);
    bounds.minY = Math.min(bounds.minY, pt.y);
    bounds.maxX = Math.max(bounds.maxX, pt.x);
    bounds.maxY = Math.max(bounds.maxY, pt.y);
  }
}

function computeFloorSampleBounds(floor: Floor): Bounds2D | null {
  const bounds: Bounds2D = {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };

  for (const room of Object.values(floor.rooms)) {
    expandBoundsWithPoints(bounds, getRoomPolygon(room, floor.vertices));
  }
  for (const zone of Object.values(floor.zones ?? {})) {
    expandBoundsWithPoints(bounds, zone.points);
  }

  return Number.isFinite(bounds.minX) && Number.isFinite(bounds.minY) ? bounds : null;
}

function isBlockedOnFloorByFurniture(
  x: number,
  y: number,
  furniture: readonly PlaceableItem[],
): boolean {
  for (let i = 0; i < furniture.length; i++) {
    const item = furniture[i]!;
    const pad = item.can_place_flowers ? 0 : NON_PLANT_FURNITURE_PAD_M;
    if (isPointInFurniture(x, y, item, pad)) {
      return true;
    }
  }
  return false;
}

function sampleFurnitureAxisOffsets(extentM: number, spacingM: number): number[] {
  const usable = extentM - FURNITURE_EDGE_MARGIN_M * 2;
  if (usable < spacingM) {
    return [0];
  }
  const count = Math.max(1, Math.floor(usable / spacingM) + 1);
  const span = (count - 1) * spacingM;
  const start = -span / 2;
  const offsets: number[] = [];
  for (let i = 0; i < count; i++) {
    offsets.push(start + i * spacingM);
  }
  return offsets;
}

function appendFurnitureSurfaceCandidates(
  floor: Floor,
  furniture: readonly PlaceableItem[],
  spacingM: number,
  wallHeightM: number,
  out: CandidateSpotPoint[],
): void {
  for (const item of furniture) {
    if (!item.can_place_flowers) continue;
    const surfaceZ = getFurnitureSurfaceZ(item);
    if (surfaceZ >= wallHeightM - 0.15) continue;

    const xOffsets = sampleFurnitureAxisOffsets(item.width_m, spacingM);
    const yOffsets = sampleFurnitureAxisOffsets(item.depth_m, spacingM);
    const cosR = Math.cos(item.rotation_rad);
    const sinR = Math.sin(item.rotation_rad);

    let idx = 0;
    for (const lx of xOffsets) {
      for (const ly of yOffsets) {
        const wx = roundM(item.x + lx * cosR - ly * sinR);
        const wy = roundM(item.y + lx * sinR + ly * cosR);
        out.push({
          id: `furn_${item.id}_${idx++}`,
          x: wx,
          y: wy,
          z: surfaceZ,
          surface: "furniture",
          room_id: findRoomForPoint(wx, wy, floor),
          zone_id: findZoneForPoint(wx, wy, floor),
          placeable_id: item.id,
        });
      }
    }
  }
}

/**
 * Generate candidate 3D spot points across room/zone floors (excluding wall
 * clearance bands and furniture footprints) plus elevated `can_place_flowers`
 * furniture surfaces.
 */
export function generateCandidateSpotPoints(
  floor: Floor,
  placeables: ReadonlyArray<PlaceableItem>,
  options?: Pick<BuildSpotGridOptions, "gridSpacingM" | "wallClearanceM">,
): CandidateSpotPoint[] {
  const spacingM = Math.max(0.2, options?.gridSpacingM ?? DEFAULT_SPOT_GRID_SPACING_M);
  const wallClearanceM = Math.max(0, options?.wallClearanceM ?? DEFAULT_WALL_CLEARANCE_M);
  const wallHeightM = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;

  const floorFurniture = placeables.filter(
    (item) => item.floor_id === floor.id && item.kind === "furniture",
  );
  const candidates: CandidateSpotPoint[] = [];

  const bounds = computeFloorSampleBounds(floor);
  if (bounds) {
    const walls = buildWallSegments(floor);
    let idx = 0;
    for (let x = bounds.minX + spacingM / 2; x <= bounds.maxX - 1e-6; x += spacingM) {
      const rx = roundM(x);
      for (let y = bounds.minY + spacingM / 2; y <= bounds.maxY - 1e-6; y += spacingM) {
        const ry = roundM(y);
        const roomId = findRoomForPoint(rx, ry, floor);
        const zoneId = findZoneForPoint(rx, ry, floor);
        if (!roomId && !zoneId) continue;
        if (isTooCloseToWalls(rx, ry, walls, wallClearanceM)) continue;
        if (isBlockedOnFloorByFurniture(rx, ry, floorFurniture)) continue;

        candidates.push({
          id: `floor_${idx++}`,
          x: rx,
          y: ry,
          z: 0,
          surface: "floor",
          room_id: roomId,
          zone_id: zoneId,
          placeable_id: null,
        });
      }
    }
  }

  appendFurnitureSurfaceCandidates(floor, floorFurniture, spacingM, wallHeightM, candidates);
  return candidates;
}

/**
 * Compute a deterministic cache key for a floor's sunlight grid so Phase 3's
 * Spot Finder can reuse cached raycast results when switching plants/species.
 */
export function computeFloorSunlightGridCacheKey(
  floor: Floor,
  placeables: ReadonlyArray<PlaceableItem>,
  location: HomeLocation | null | undefined,
  openingStates?: Record<string, OpeningStateReading>,
  options?: Pick<BuildSpotGridOptions, "gridSpacingM" | "stepMinutes" | "wallClearanceM">,
): string {
  const floorPlaceables = placeables
    .filter((p) => p.floor_id === floor.id)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({
      id: p.id,
      kind: p.kind,
      x: p.x,
      y: p.y,
      z: p.z ?? 0,
      r: p.rotation_rad,
      w: p.width_m,
      d: p.depth_m,
      h: p.height_m,
      can: p.can_place_flowers,
    }));

  const sortedOpenings = openingStates
    ? Object.keys(openingStates)
        .sort()
        .map((id) => [id, openingStates[id]?.is_open ?? false])
    : [];

  return JSON.stringify({
    fid: floor.id,
    n: floor.north_angle_deg ?? 0,
    wh: floor.wall_height_m,
    wt: floor.wall_thickness_m,
    v: Object.values(floor.vertices).sort((a, b) => a.id.localeCompare(b.id)),
    w: Object.values(floor.walls).sort((a, b) => a.id.localeCompare(b.id)),
    r: Object.values(floor.rooms)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((r) => ({ id: r.id, v: r.vertex_ids })),
    z: Object.values(floor.zones ?? {})
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((z) => ({ id: z.id, p: z.points })),
    p: floorPlaceables,
    o: sortedOpenings,
    loc: location
      ? {
          lat: location.latitude,
          lon: location.longitude,
          tz: location.time_zone,
          cfg: location.configured,
        }
      : null,
    gs: options?.gridSpacingM ?? DEFAULT_SPOT_GRID_SPACING_M,
    sm: options?.stepMinutes ?? DEFAULT_SPOT_SUNLIGHT_STEP_MIN,
    wc: options?.wallClearanceM ?? DEFAULT_WALL_CLEARANCE_M,
  });
}

function evaluateCandidateSunlight(
  candidate: CandidateSpotPoint,
  wallHeightM: number,
  canopyOffsetM: number,
  scene: ReturnType<typeof buildSunlightOcclusionScene>,
  solarTable: ReturnType<typeof buildSeasonalSolarTable>,
  computedAt: string,
): SunlightGridSample {
  const originY = Math.min(wallHeightM - 0.05, Math.max(0.05, candidate.z + canopyOffsetM));
  const sunlight = estimatePointSunlightWithScene(
    { x: candidate.x, y: originY, z: candidate.y },
    scene,
    solarTable,
    computedAt,
  );
  return {
    ...candidate,
    sunlight,
  };
}

/**
 * Synchronously build a cacheable per-floor seasonal sunlight grid across rooms,
 * zones, and `can_place_flowers` furniture surfaces.
 */
export function buildFloorSunlightGrid(
  floor: Floor,
  placeables: ReadonlyArray<PlaceableItem>,
  location: HomeLocation | null | undefined,
  openingStates?: Record<string, OpeningStateReading>,
  options?: BuildSpotGridOptions,
): FloorSunlightGrid {
  const gridSpacingM = Math.max(0.2, options?.gridSpacingM ?? DEFAULT_SPOT_GRID_SPACING_M);
  const stepMinutes = Math.max(
    1,
    Math.round(options?.stepMinutes ?? DEFAULT_SPOT_SUNLIGHT_STEP_MIN),
  );
  const canopyOffsetM = Math.max(0.05, options?.canopyOffsetM ?? DEFAULT_CANOPY_OFFSET_M);
  const computedAt = options?.computedAt ?? new Date().toISOString();
  const cacheKey = computeFloorSunlightGridCacheKey(floor, placeables, location, openingStates, {
    gridSpacingM,
    stepMinutes,
    wallClearanceM: options?.wallClearanceM,
  });

  if (!location || !location.configured) {
    return {
      floor_id: floor.id,
      cache_key: cacheKey,
      grid_spacing_m: gridSpacingM,
      step_minutes: stepMinutes,
      samples: [],
      computed_at: computedAt,
    };
  }

  const candidates = generateCandidateSpotPoints(floor, placeables, {
    gridSpacingM,
    wallClearanceM: options?.wallClearanceM,
  });
  if (candidates.length === 0) {
    return {
      floor_id: floor.id,
      cache_key: cacheKey,
      grid_spacing_m: gridSpacingM,
      step_minutes: stepMinutes,
      samples: [],
      computed_at: computedAt,
    };
  }

  const floorPlaceables = placeables.filter((p) => p.floor_id === floor.id);
  const scene = buildSunlightOcclusionScene(floor, floorPlaceables, openingStates);
  const solarTable = buildSeasonalSolarTable(location, floor.north_angle_deg ?? 0, {
    stepMinutes,
    year: options?.year,
  });
  const wallHeightM = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;

  const samples = candidates.map((candidate) =>
    evaluateCandidateSunlight(candidate, wallHeightM, canopyOffsetM, scene, solarTable, computedAt),
  );

  return {
    floor_id: floor.id,
    cache_key: cacheKey,
    grid_spacing_m: gridSpacingM,
    step_minutes: stepMinutes,
    samples,
    computed_at: computedAt,
  };
}

/**
 * Chunked, cancellable async variant of `buildFloorSunlightGrid` that yields
 * between batches so large floors never block the browser main thread.
 * Returns `null` if aborted via `options.signal`.
 */
export async function buildFloorSunlightGridAsync(
  floor: Floor,
  placeables: ReadonlyArray<PlaceableItem>,
  location: HomeLocation | null | undefined,
  openingStates?: Record<string, OpeningStateReading>,
  options?: BuildSpotGridAsyncOptions,
): Promise<FloorSunlightGrid | null> {
  if (options?.signal?.aborted) {
    return null;
  }

  const gridSpacingM = Math.max(0.2, options?.gridSpacingM ?? DEFAULT_SPOT_GRID_SPACING_M);
  const stepMinutes = Math.max(
    1,
    Math.round(options?.stepMinutes ?? DEFAULT_SPOT_SUNLIGHT_STEP_MIN),
  );
  const canopyOffsetM = Math.max(0.05, options?.canopyOffsetM ?? DEFAULT_CANOPY_OFFSET_M);
  const chunkSize = Math.max(1, Math.round(options?.chunkSize ?? 24));
  const computedAt = options?.computedAt ?? new Date().toISOString();
  const cacheKey = computeFloorSunlightGridCacheKey(floor, placeables, location, openingStates, {
    gridSpacingM,
    stepMinutes,
    wallClearanceM: options?.wallClearanceM,
  });

  if (!location || !location.configured) {
    options?.onProgress?.(0, 0);
    return {
      floor_id: floor.id,
      cache_key: cacheKey,
      grid_spacing_m: gridSpacingM,
      step_minutes: stepMinutes,
      samples: [],
      computed_at: computedAt,
    };
  }

  const candidates = generateCandidateSpotPoints(floor, placeables, {
    gridSpacingM,
    wallClearanceM: options?.wallClearanceM,
  });
  const total = candidates.length;
  if (total === 0) {
    options?.onProgress?.(0, 0);
    return {
      floor_id: floor.id,
      cache_key: cacheKey,
      grid_spacing_m: gridSpacingM,
      step_minutes: stepMinutes,
      samples: [],
      computed_at: computedAt,
    };
  }

  const floorPlaceables = placeables.filter((p) => p.floor_id === floor.id);
  const scene = buildSunlightOcclusionScene(floor, floorPlaceables, openingStates);
  const solarTable = buildSeasonalSolarTable(location, floor.north_angle_deg ?? 0, {
    stepMinutes,
    year: options?.year,
  });
  const wallHeightM = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;

  const samples: SunlightGridSample[] = [];
  for (let start = 0; start < total; start += chunkSize) {
    if (options?.signal?.aborted) {
      return null;
    }
    const end = Math.min(total, start + chunkSize);
    for (let i = start; i < end; i++) {
      samples.push(
        evaluateCandidateSunlight(
          candidates[i]!,
          wallHeightM,
          canopyOffsetM,
          scene,
          solarTable,
          computedAt,
        ),
      );
    }
    options?.onProgress?.(end, total);
    if (end < total) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  if (options?.signal?.aborted) {
    return null;
  }

  return {
    floor_id: floor.id,
    cache_key: cacheKey,
    grid_spacing_m: gridSpacingM,
    step_minutes: stepMinutes,
    samples,
    computed_at: computedAt,
  };
}

/**
 * Score a cached floor sunlight grid against a target plant's environmental
 * needs and live room/zone climate with zero additional raycasts, and extract
 * spatially separated top-N `Best Spot` callout pins.
 */
export function evaluateFloorSpotMap(
  grid: FloorSunlightGrid,
  needs: PlantEnvironmentNeeds | null | undefined,
  roomClimate?: Record<string, RoomClimateReadings> | null,
  zoneClimate?: Record<string, ZoneClimateReadings> | null,
  options?: EvaluateSpotMapOptions,
): FloorSpotMap {
  const maxPins = Math.max(0, Math.round(options?.maxPins ?? DEFAULT_TOP_SPOT_COUNT));
  const minSeparationM = Math.max(0, options?.minSeparationM ?? DEFAULT_MIN_PIN_SEPARATION_M);

  const scoredSamples: ScoredSpotSample[] = grid.samples.map((sample) => {
    const climate = resolveFlowerClimateMetrics(
      { room_id: sample.room_id, zone_id: sample.zone_id },
      roomClimate,
      zoneClimate,
    );
    const suitability = scoreSpotSuitability(sample.sunlight, climate, needs);
    return {
      ...sample,
      suitability,
    };
  });

  const rankedCandidates = scoredSamples
    .filter((s) => s.suitability.score !== null)
    .sort((a, b) => {
      const scoreDiff = (b.suitability.score ?? 0) - (a.suitability.score ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      if (a.surface !== b.surface) {
        return a.surface === "furniture" ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

  const bestSpots: RankedSpotPin[] = [];
  for (const candidate of rankedCandidates) {
    if (bestSpots.length >= maxPins) break;
    const tooClose = bestSpots.some(
      (pin) => Math.hypot(candidate.x - pin.sample.x, candidate.y - pin.sample.y) < minSeparationM,
    );
    if (tooClose) continue;
    bestSpots.push({
      rank: bestSpots.length + 1,
      sample: candidate,
      score: candidate.suitability.score ?? 0,
    });
  }

  return {
    floor_id: grid.floor_id,
    cache_key: grid.cache_key,
    grid_spacing_m: grid.grid_spacing_m,
    samples: scoredSamples,
    best_spots: bestSpots,
  };
}
