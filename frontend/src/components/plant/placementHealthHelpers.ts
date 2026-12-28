/**
 * Pure Placement Health evaluation and localized warning formatting helpers
 * shared between the Care view sidebar card and the Plant Details Drawer.
 *
 * Strictly zero DOM and zero Three.js imports for fast deterministic Vitest runs.
 */

import { resolveFlowerClimateMetrics } from "../../api/status";
import type {
  Floor,
  Flower,
  HomeLocation,
  OpeningStateReading,
  PlaceableItem,
  PlantSunlightEstimate,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../../api/types";
import { resolveFlowerEnvironmentNeeds } from "../../geometry/plantNeeds";
import {
  DEFAULT_CANOPY_OFFSET_M,
  DEFAULT_SPOT_SUNLIGHT_STEP_MIN,
} from "../../geometry/spotSampler";
import {
  type FlowerPlacementHealth,
  type PlacementWarning,
  type SpotSuitabilityResult,
  scoreSpotSuitability,
} from "../../geometry/spotSuitability";
import {
  type SeasonalSolarTable,
  type SunlightOcclusionScene,
  buildSeasonalSolarTable,
  buildSunlightOcclusionScene,
  estimatePointSunlightWithScene,
} from "../../geometry/sunlightEstimate";
import type { Translator } from "../../i18n";

export const CARE_PLACEMENT_HEALTH_COLLAPSED_LIMIT = 3;

interface FloorRaycastCacheEntry {
  scene: SunlightOcclusionScene;
  solarTable: SeasonalSolarTable;
  wallHeightM: number;
}

export interface PlacementHealthEvalOptions {
  floors?: readonly Floor[];
  placeables?: readonly PlaceableItem[];
  climate?: RoomClimateReadings | ZoneClimateReadings | null;
  roomClimate?: Record<string, RoomClimateReadings> | null;
  zoneClimate?: Record<string, ZoneClimateReadings> | null;
  location?: HomeLocation | null;
  openingStates?: Record<string, OpeningStateReading>;
}

export interface CarePlacementHealthItem {
  flower: Flower;
  health: FlowerPlacementHealth;
  locationLabel: string;
  floorName: string | null;
}

export interface CarePlacementHealthSummary {
  issues: CarePlacementHealthItem[];
  evaluatedCount: number;
  totalCount: number;
}

function getOrBuildFloorCache(
  floor: Floor,
  allPlaceables: readonly PlaceableItem[],
  location: HomeLocation,
  openingStates: Record<string, OpeningStateReading> | undefined,
  cache: Map<string, FloorRaycastCacheEntry>,
): FloorRaycastCacheEntry {
  const existing = cache.get(floor.id);
  if (existing) return existing;

  const floorPlaceables = allPlaceables.filter((p) => p.floor_id === floor.id);
  const scene = buildSunlightOcclusionScene(floor, floorPlaceables, openingStates);
  const solarTable = buildSeasonalSolarTable(location, floor.north_angle_deg ?? 0, {
    stepMinutes: DEFAULT_SPOT_SUNLIGHT_STEP_MIN,
  });
  const wallHeightM = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;
  const entry: FloorRaycastCacheEntry = { scene, solarTable, wallHeightM };
  cache.set(floor.id, entry);
  return entry;
}

function resolveFlowerSunlightWithFallback(
  flower: Pick<Flower, "floor_id" | "x" | "y" | "z" | "sunlight_estimate">,
  floorById: ReadonlyMap<string, Floor>,
  allPlaceables: readonly PlaceableItem[],
  location: HomeLocation | null | undefined,
  openingStates: Record<string, OpeningStateReading> | undefined,
  cache: Map<string, FloorRaycastCacheEntry>,
): PlantSunlightEstimate | null {
  if (flower.sunlight_estimate) {
    return flower.sunlight_estimate;
  }
  if (!location?.configured) {
    return null;
  }
  const floor = floorById.get(flower.floor_id);
  if (!floor) {
    return null;
  }
  const entry = getOrBuildFloorCache(floor, allPlaceables, location, openingStates, cache);
  const canopyY = Math.min(
    entry.wallHeightM - 0.1,
    Math.max(0.1, (flower.z ?? 0) + DEFAULT_CANOPY_OFFSET_M),
  );
  return estimatePointSunlightWithScene(
    { x: flower.x, y: canopyY, z: flower.y },
    entry.scene,
    entry.solarTable,
  );
}

/**
 * Evaluate Placement Health for a single flower, using its persisted
 * `sunlight_estimate` when present and falling back to an in-memory
 * single-point raycast when `floor` and `location.configured` are available.
 */
export function evaluateFlowerPlacementHealthWithFallback(
  flower: Pick<
    Flower,
    | "id"
    | "floor_id"
    | "name"
    | "species"
    | "room_id"
    | "zone_id"
    | "x"
    | "y"
    | "z"
    | "care_info"
    | "sunlight_estimate"
  >,
  options: PlacementHealthEvalOptions = {},
): FlowerPlacementHealth {
  const needs = resolveFlowerEnvironmentNeeds(flower);
  if (!needs) {
    return {
      flower_id: flower.id,
      needs: null,
      suitability: scoreSpotSuitability(null, null, null),
    };
  }

  const floorById = new Map<string, Floor>();
  for (const fl of options.floors ?? []) {
    floorById.set(fl.id, fl);
  }
  const cache = new Map<string, FloorRaycastCacheEntry>();
  const sunlight = resolveFlowerSunlightWithFallback(
    flower,
    floorById,
    options.placeables ?? [],
    options.location,
    options.openingStates,
    cache,
  );
  const climate =
    options.climate !== undefined
      ? options.climate
      : resolveFlowerClimateMetrics(flower, options.roomClimate, options.zoneClimate);
  return {
    flower_id: flower.id,
    needs,
    suitability: scoreSpotSuitability(sunlight, climate, needs),
  };
}

/**
 * Evaluate Placement Health across a collection of flowers (with shared
 * per-floor raycast cache for any flower missing a persisted `sunlight_estimate`)
 * and sort by urgency (critical first, then flagged issues, then ascending score).
 */
export function evaluateAllPlacementHealthWithFallback(
  flowers: readonly Flower[],
  options: PlacementHealthEvalOptions = {},
): FlowerPlacementHealth[] {
  const floorById = new Map<string, Floor>();
  for (const fl of options.floors ?? []) {
    floorById.set(fl.id, fl);
  }
  const allPlaceables = options.placeables ?? [];
  const cache = new Map<string, FloorRaycastCacheEntry>();

  const results: FlowerPlacementHealth[] = flowers.map((flower) => {
    const needs = resolveFlowerEnvironmentNeeds(flower);
    if (!needs) {
      return {
        flower_id: flower.id,
        needs: null,
        suitability: scoreSpotSuitability(null, null, null),
      };
    }
    const sunlight = resolveFlowerSunlightWithFallback(
      flower,
      floorById,
      allPlaceables,
      options.location,
      options.openingStates,
      cache,
    );
    const climate = resolveFlowerClimateMetrics(flower, options.roomClimate, options.zoneClimate);
    return {
      flower_id: flower.id,
      needs,
      suitability: scoreSpotSuitability(sunlight, climate, needs),
    };
  });

  results.sort((a, b) => {
    const aCrit = a.suitability.warnings.some((w) => w.severity === "critical") ? 1 : 0;
    const bCrit = b.suitability.warnings.some((w) => w.severity === "critical") ? 1 : 0;
    if (aCrit !== bCrit) return bCrit - aCrit;

    const aIssue = a.suitability.has_issue ? 1 : 0;
    const bIssue = b.suitability.has_issue ? 1 : 0;
    if (aIssue !== bIssue) return bIssue - aIssue;

    const aScore = a.suitability.score ?? 101;
    const bScore = b.suitability.score ?? 101;
    if (aScore !== bScore) return aScore - bScore;

    return a.flower_id.localeCompare(b.flower_id);
  });

  return results;
}

function formatFlowerLocationLabel(
  flower: Flower,
  floor: Floor | undefined,
  unassignedLabel: string,
): string {
  const zoneName = flower.zone_id ? floor?.zones?.[flower.zone_id]?.name : undefined;
  const roomName = flower.room_id ? floor?.rooms[flower.room_id]?.name : undefined;
  if (zoneName && roomName && zoneName !== roomName) {
    return `${zoneName} · ${roomName}`;
  }
  return zoneName ?? roomName ?? unassignedLabel;
}

/**
 * Build the Care view Placement Health summary for the active floor scope.
 */
export function buildCarePlacementHealthSummary(params: {
  flowers: readonly Flower[];
  floors: readonly Floor[];
  selectedFloorId: string | null;
  placeables?: readonly PlaceableItem[];
  roomClimate?: Record<string, RoomClimateReadings> | null;
  zoneClimate?: Record<string, ZoneClimateReadings> | null;
  location?: HomeLocation | null;
  openingStates?: Record<string, OpeningStateReading>;
  unassignedLabel: string;
}): CarePlacementHealthSummary {
  const {
    flowers,
    floors,
    selectedFloorId,
    placeables = [],
    roomClimate,
    zoneClimate,
    location,
    openingStates,
    unassignedLabel,
  } = params;

  const scopedFlowers = selectedFloorId
    ? flowers.filter((flower) => flower.floor_id === selectedFloorId)
    : flowers;

  const floorById = new Map<string, Floor>();
  for (const fl of floors) {
    floorById.set(fl.id, fl);
  }
  const flowerById = new Map<string, Flower>();
  for (const fl of scopedFlowers) {
    flowerById.set(fl.id, fl);
  }

  const evaluations = evaluateAllPlacementHealthWithFallback(scopedFlowers, {
    floors,
    placeables,
    roomClimate,
    zoneClimate,
    location,
    openingStates,
  });

  const showFloorName = selectedFloorId === null && floors.length > 1;
  const issues: CarePlacementHealthItem[] = [];
  let evaluatedCount = 0;

  for (const health of evaluations) {
    if (health.suitability.score !== null) {
      evaluatedCount += 1;
    }
    if (!health.suitability.has_issue) continue;
    const flower = flowerById.get(health.flower_id);
    if (!flower) continue;
    const floor = floorById.get(flower.floor_id);
    issues.push({
      flower,
      health,
      locationLabel: formatFlowerLocationLabel(flower, floor, unassignedLabel),
      floorName: showFloorName ? (floor?.name ?? null) : null,
    });
  }

  return {
    issues,
    evaluatedCount,
    totalCount: scopedFlowers.length,
  };
}

function formatHoursFromMinutes(minutes: number): string {
  return (minutes / 60).toFixed(1);
}

/**
 * Format a single `PlacementWarning` with its observed metric into a concise
 * human-readable localized phrase (e.g. "Too dry (34% RH)").
 */
export function formatPlacementWarning(warning: PlacementWarning, t: Translator): string {
  switch (warning.code) {
    case "too_dry":
      return t("placement.warningTooDry", { pct: Math.round(warning.observed) });
    case "too_humid":
      return t("placement.warningTooHumid", { pct: Math.round(warning.observed) });
    case "too_cold":
      return t("placement.warningTooCold", { temp: warning.observed.toFixed(1) });
    case "too_warm":
      return t("placement.warningTooWarm", { temp: warning.observed.toFixed(1) });
    case "harsh_direct_sun":
      return t("placement.warningHarshSun", { hours: formatHoursFromMinutes(warning.observed) });
    case "too_dark":
      return t("placement.warningTooDark", { hours: formatHoursFromMinutes(warning.observed) });
  }
}

/**
 * Build a concise localized reason string for a flagged placement suitability
 * result (joining up to `maxWarnings` warnings, or falling back to score text).
 */
export function formatPlacementIssueSummary(
  suitability: SpotSuitabilityResult,
  t: Translator,
  maxWarnings = 2,
): string {
  if (suitability.warnings.length > 0) {
    return suitability.warnings
      .slice(0, Math.max(1, maxWarnings))
      .map((warning) => formatPlacementWarning(warning, t))
      .join(" · ");
  }
  if (suitability.score !== null) {
    return t("placement.warningSuboptimal", { score: suitability.score });
  }
  return t("placement.warningGeneric");
}

/**
 * Format the compact Spot Match badge text (e.g. "Great Spot · 92%"), or null
 * when suitability is unscored (`unknown`).
 */
export function formatSpotMatchBadgeLabel(
  suitability: SpotSuitabilityResult,
  t: Translator,
): string | null {
  if (suitability.score === null || suitability.band === "unknown") {
    return null;
  }
  switch (suitability.band) {
    case "great":
      return t("placement.badgeGreat", { score: suitability.score });
    case "good":
      return t("placement.badgeGood", { score: suitability.score });
    case "fair":
      return t("placement.badgeFair", { score: suitability.score });
    case "poor":
      return t("placement.badgePoor", { score: suitability.score });
  }
}
