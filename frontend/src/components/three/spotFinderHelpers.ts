/**
 * Pure helpers for the 3D Spot Finder lens: target selection, searchable
 * grouped picker filtering, resolved needs badges, and best-match summary
 * formatting.
 *
 * Strictly zero DOM and zero Three.js imports for fast deterministic Vitest runs.
 */

import { resolveFlowerClimateMetrics } from "../../api/status";
import type {
  Floor,
  Flower,
  HomeLocation,
  Language,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  UpsertFlowerInput,
  ZoneClimateReadings,
} from "../../api/types";
import { getFurnitureItem } from "../../furniture/catalog";
import {
  PLANT_SPECIES_PRESETS,
  type PlantEnvironmentNeeds,
  type PlantSpeciesPreset,
  presetToEnvironmentNeeds,
  resolveFlowerEnvironmentNeeds,
} from "../../geometry/plantNeeds";
import {
  DEFAULT_CANOPY_OFFSET_M,
  DEFAULT_SPOT_SUNLIGHT_STEP_MIN,
  type FloorSpotMap,
  type RankedSpotPin,
} from "../../geometry/spotSampler";
import { type SpotSuitabilityBand, scoreSpotSuitability } from "../../geometry/spotSuitability";
import {
  type SeasonalSolarTable,
  type SunlightOcclusionScene,
  buildSeasonalSolarTable,
  buildSunlightOcclusionScene,
  estimatePointSunlightWithScene,
} from "../../geometry/sunlightEstimate";
import type { Translator } from "../../i18n";

export type SpotFinderTarget =
  { kind: "flower"; flowerId: string } | { kind: "species"; presetId: string };

export interface ResolvedSpotFinderTarget {
  target: SpotFinderTarget;
  label: string;
  subtitle: string | null;
  needs: PlantEnvironmentNeeds | null;
  flower: Flower | null;
  preset: PlantSpeciesPreset | null;
  /** Flower ID to highlight on the current floor, or null if not on this floor / species preset. */
  highlightFlowerId: string | null;
}

export type SpotScoreTier = "high" | "mid" | "low";

/**
 * Classify a 0..100 suitability score into visual highlight tiers:
 * - `high` (green): 90–100%
 * - `mid` (yellow): 70–89%
 * - `low` (red): < 70%
 */
export function getSpotScoreTier(score: number): SpotScoreTier {
  if (score >= 90) return "high";
  if (score >= 70) return "mid";
  return "low";
}

export interface SpotFinderPlantOption {
  flower: Flower;
  floorName: string;
  locationLabel: string | null;
  isCurrentFloor: boolean;
  score: number | null;
}

export interface FilteredSpotFinderOptions {
  plants: SpotFinderPlantOption[];
  presets: PlantSpeciesPreset[];
}

export function getPresetLocalizedName(preset: PlantSpeciesPreset, language: Language): string {
  return language === "de" ? preset.name_de : preset.name_en;
}

/**
 * Choose a smart default target when entering the Spot Finder lens:
 * 1. First plant on the current floor
 * 2. Else first plant on any floor
 * 3. Else first curated species preset
 */
export function pickDefaultSpotFinderTarget(
  floorFlowers: readonly Flower[],
  allFlowers: readonly Flower[],
): SpotFinderTarget {
  if (floorFlowers.length > 0) {
    return { kind: "flower", flowerId: floorFlowers[0]!.id };
  }
  if (allFlowers.length > 0) {
    return { kind: "flower", flowerId: allFlowers[0]!.id };
  }
  return { kind: "species", presetId: PLANT_SPECIES_PRESETS[0]!.id };
}

/**
 * Resolve a `SpotFinderTarget` into display metadata, `PlantEnvironmentNeeds`,
 * and optional current-floor highlight flower ID.
 */
export function resolveSpotFinderTarget(
  target: SpotFinderTarget | null,
  allFlowers: readonly Flower[],
  allFloors: readonly Floor[],
  currentFloorId: string,
  language: Language,
): ResolvedSpotFinderTarget | null {
  if (!target) return null;

  if (target.kind === "flower") {
    const flower = allFlowers.find((f) => f.id === target.flowerId) ?? null;
    if (!flower) return null;
    const floor = allFloors.find((fl) => fl.id === flower.floor_id);
    const roomName = flower.room_id ? floor?.rooms[flower.room_id]?.name : undefined;
    const zoneName = flower.zone_id ? floor?.zones?.[flower.zone_id]?.name : undefined;
    const locationPart = zoneName ?? roomName ?? null;
    const subtitleParts = [flower.species || null, locationPart].filter((p): p is string =>
      Boolean(p),
    );
    return {
      target,
      label: flower.name,
      subtitle: subtitleParts.length > 0 ? subtitleParts.join(" · ") : null,
      needs: resolveFlowerEnvironmentNeeds(flower),
      flower,
      preset: null,
      highlightFlowerId: flower.floor_id === currentFloorId ? flower.id : null,
    };
  }

  const preset = PLANT_SPECIES_PRESETS.find((p) => p.id === target.presetId) ?? null;
  if (!preset) return null;
  const localized = getPresetLocalizedName(preset, language);
  return {
    target,
    label: localized,
    subtitle: preset.botanical_name !== localized ? preset.botanical_name : null,
    needs: presetToEnvironmentNeeds(preset),
    flower: null,
    preset,
    highlightFlowerId: null,
  };
}

/**
 * Filter and sort `"Your Plants"` and `"Species Presets"` for the searchable
 * grouped picker. Current-floor plants appear first, sorted by ascending fit
 * score (lowest-scoring / most-mismatched plants first; unknown scores last).
 */
export function filterSpotFinderOptions(
  query: string,
  allFlowers: readonly Flower[],
  allFloors: readonly Floor[],
  currentFloorId: string,
  language: Language,
  flowerScores?: ReadonlyMap<string, number | null>,
): FilteredSpotFinderOptions {
  const q = query.trim().toLowerCase();
  const floorById = new Map<string, Floor>();
  for (const fl of allFloors) {
    floorById.set(fl.id, fl);
  }

  const plants: SpotFinderPlantOption[] = [];
  for (const flower of allFlowers) {
    const floor = floorById.get(flower.floor_id);
    const floorName = floor?.name ?? "";
    const zoneName = flower.zone_id ? floor?.zones?.[flower.zone_id]?.name : undefined;
    const roomName = flower.room_id ? floor?.rooms[flower.room_id]?.name : undefined;
    const locationLabel = zoneName ?? roomName ?? null;

    if (q.length > 0) {
      const hay = [flower.name, flower.species ?? "", locationLabel ?? "", floorName]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }

    plants.push({
      flower,
      floorName,
      locationLabel,
      isCurrentFloor: flower.floor_id === currentFloorId,
      score: flowerScores?.get(flower.id) ?? null,
    });
  }

  plants.sort((a, b) => {
    if (a.isCurrentFloor !== b.isCurrentFloor) {
      return a.isCurrentFloor ? -1 : 1;
    }
    const aHas = a.score !== null;
    const bHas = b.score !== null;
    if (aHas !== bHas) {
      return aHas ? -1 : 1;
    }
    if (a.score !== null && b.score !== null && a.score !== b.score) {
      return a.score - b.score;
    }
    return a.flower.name.localeCompare(b.flower.name);
  });

  const presets = PLANT_SPECIES_PRESETS.filter((preset) => {
    if (q.length === 0) return true;
    const hay = [
      preset.name_en,
      preset.name_de,
      preset.botanical_name,
      ...preset.aliases,
      getPresetLocalizedName(preset, language),
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  return { plants, presets };
}

/**
 * Resolve a human-readable location label for a ranked spot pin (e.g.
 * `"Living Room · Window Nook"` or `"Living Room · Sideboard"`).
 */
export function formatSpotLocationLabel(
  pin: RankedSpotPin,
  floor: Floor,
  placeables: readonly PlaceableItem[],
  t: Translator,
): string {
  const { sample } = pin;
  const roomName = sample.room_id ? (floor.rooms[sample.room_id]?.name ?? null) : null;
  const zoneName = sample.zone_id ? (floor.zones?.[sample.zone_id]?.name ?? null) : null;

  let furnitureLabel: string | null = null;
  if (sample.surface === "furniture" && sample.placeable_id) {
    const item = placeables.find((p) => p.id === sample.placeable_id);
    if (item) {
      const trimmed = item.label?.trim();
      if (trimmed) {
        furnitureLabel = trimmed;
      } else if (item.catalog_id) {
        const cat = getFurnitureItem(item.catalog_id);
        furnitureLabel = cat ? t(cat.labelKey) : item.catalog_id;
      }
    }
  }

  const parts: string[] = [];
  if (roomName) parts.push(roomName);
  if (zoneName && zoneName !== roomName) parts.push(zoneName);
  if (furnitureLabel) parts.push(furnitureLabel);

  return parts.length > 0 ? parts.join(" · ") : floor.name;
}

/**
 * Build the compact best-match summary string displayed in the Spot Finder card.
 */
export function formatBestMatchSummary(
  spotMap: FloorSpotMap | null,
  floor: Floor,
  placeables: readonly PlaceableItem[],
  roomClimate: Record<string, RoomClimateReadings>,
  zoneClimate: Record<string, ZoneClimateReadings>,
  t: Translator,
): { location: string; metrics: string; score: number } | null {
  const best = spotMap?.best_spots[0];
  if (!best) return null;

  const location = formatSpotLocationLabel(best, floor, placeables, t);
  const { sample } = best;
  const light = sample.suitability.factors?.light;

  const metricParts: string[] = [];
  if (light) {
    const directH = light.avg_direct_min / 60;
    const indirectH = light.avg_indirect_min / 60;
    if (directH >= 1.0 && directH >= indirectH * 0.6) {
      metricParts.push(t("scene3d.spotFinderMetricDirect", { hours: directH.toFixed(1) }));
    } else if (indirectH >= 0.3) {
      metricParts.push(t("scene3d.spotFinderMetricIndirect", { hours: indirectH.toFixed(1) }));
    } else {
      metricParts.push(
        t("scene3d.spotFinderMetricTotal", { hours: (light.avg_total_min / 60).toFixed(1) }),
      );
    }
  }

  const climate = resolveFlowerClimateMetrics(
    { room_id: sample.room_id, zone_id: sample.zone_id },
    roomClimate,
    zoneClimate,
  );
  if (climate.humidityPct !== null) {
    metricParts.push(
      t("scene3d.spotFinderMetricHumidity", { pct: Math.round(climate.humidityPct) }),
    );
  } else if (climate.temperatureC !== null) {
    metricParts.push(t("scene3d.spotFinderMetricTemp", { temp: climate.temperatureC.toFixed(1) }));
  }

  return {
    location,
    metrics: metricParts.join(", "),
    score: best.score,
  };
}

export interface BestMatchSummary {
  location: string;
  metrics: string;
  score: number;
  floorId: string;
  floorName: string;
  isOtherFloor: boolean;
}

export interface FloorSpotEntry {
  floor: Floor;
  spotMap: FloorSpotMap;
  placeables: readonly PlaceableItem[];
}

/**
 * Compare Best Match candidates across the current floor and lazily sampled
 * off-floor entries. Prefers the current floor on ties (another floor wins
 * only when its score is strictly higher, or when the current floor has no
 * scored spots).
 */
export function selectCrossFloorBestMatch(
  currentFloor: Floor,
  currentSpotMap: FloorSpotMap | null,
  currentPlaceables: readonly PlaceableItem[],
  offFloorEntries: readonly FloorSpotEntry[],
  roomClimate: Record<string, RoomClimateReadings>,
  zoneClimate: Record<string, ZoneClimateReadings>,
  t: Translator,
): BestMatchSummary | null {
  const currentBest = currentSpotMap
    ? formatBestMatchSummary(
        currentSpotMap,
        currentFloor,
        currentPlaceables,
        roomClimate,
        zoneClimate,
        t,
      )
    : null;

  let winner: BestMatchSummary | null = currentBest
    ? {
        ...currentBest,
        floorId: currentFloor.id,
        floorName: currentFloor.name,
        isOtherFloor: false,
      }
    : null;

  for (const entry of offFloorEntries) {
    const candidate = formatBestMatchSummary(
      entry.spotMap,
      entry.floor,
      entry.placeables,
      roomClimate,
      zoneClimate,
      t,
    );
    if (!candidate) continue;
    if (!winner || candidate.score > winner.score) {
      winner = {
        ...candidate,
        location: `${entry.floor.name} · ${candidate.location}`,
        floorId: entry.floor.id,
        floorName: entry.floor.name,
        isOtherFloor: true,
      };
    }
  }

  return winner;
}

export interface FlowerCurrentFit {
  score: number;
  band: SpotSuitabilityBand;
}

/**
 * Compute the current placement suitability percentage for an existing flower.
 * Uses the flower's persisted `sunlight_estimate` when available, or falls back
 * to the nearest sample in the current floor's `FloorSpotMap`.
 */
export function computeFlowerCurrentFit(
  flower: Flower | null,
  needs: PlantEnvironmentNeeds | null,
  spotMap: FloorSpotMap | null,
  roomClimate: Record<string, RoomClimateReadings>,
  zoneClimate: Record<string, ZoneClimateReadings>,
): FlowerCurrentFit | null {
  if (!flower || !needs) return null;

  let sunlight = flower.sunlight_estimate ?? null;
  if (!sunlight && spotMap && spotMap.floor_id === flower.floor_id && spotMap.samples.length > 0) {
    const preferFurniture = (flower.z ?? 0) > 0.05;
    let bestDist = Number.POSITIVE_INFINITY;
    let bestSample = spotMap.samples[0]!;
    for (const s of spotMap.samples) {
      const d2d = Math.hypot(s.x - flower.x, s.y - flower.y);
      const surfacePenalty = preferFurniture === (s.surface === "furniture") ? 0 : 0.35;
      const d = d2d + surfacePenalty;
      if (d < bestDist) {
        bestDist = d;
        bestSample = s;
      }
    }
    sunlight = bestSample.sunlight;
  }

  if (!sunlight) return null;

  const climate = resolveFlowerClimateMetrics(flower, roomClimate, zoneClimate);
  const result = scoreSpotSuitability(sunlight, climate, needs);
  if (result.score === null) return null;

  return {
    score: result.score,
    band: result.band,
  };
}

export interface ComputeAllFlowerScoresOptions {
  allFloors?: readonly Floor[];
  allPlaceables?: readonly PlaceableItem[];
  location?: HomeLocation | null;
  openingStates?: Record<string, OpeningStateReading>;
}

/**
 * Compute current fit scores (0..100 or null) for every plant in `allFlowers`,
 * including off-floor plants that do not yet have a persisted `sunlight_estimate`
 * (lazily raycasting their single point once per off-floor floor).
 */
export function computeAllFlowerFitScores(
  allFlowers: readonly Flower[],
  spotMap: FloorSpotMap | null,
  roomClimate: Record<string, RoomClimateReadings>,
  zoneClimate: Record<string, ZoneClimateReadings>,
  options?: ComputeAllFlowerScoresOptions,
): Map<string, number | null> {
  const scores = new Map<string, number | null>();
  const floorById = new Map<string, Floor>();
  for (const fl of options?.allFloors ?? []) {
    floorById.set(fl.id, fl);
  }
  const offFloorCache = new Map<
    string,
    { scene: SunlightOcclusionScene; solarTable: SeasonalSolarTable; wallHeightM: number }
  >();
  const location = options?.location;

  for (const flower of allFlowers) {
    const needs = resolveFlowerEnvironmentNeeds(flower);
    if (!needs) {
      scores.set(flower.id, null);
      continue;
    }

    const fit = computeFlowerCurrentFit(flower, needs, spotMap, roomClimate, zoneClimate);
    if (fit) {
      scores.set(flower.id, fit.score);
      continue;
    }

    // Off-floor plant without a persisted sunlight_estimate: evaluate its single point
    if (location?.configured) {
      const targetFloor = floorById.get(flower.floor_id);
      if (targetFloor) {
        let cached = offFloorCache.get(targetFloor.id);
        if (!cached) {
          const floorPlaceables = (options?.allPlaceables ?? []).filter(
            (p) => p.floor_id === targetFloor.id,
          );
          const scene = buildSunlightOcclusionScene(
            targetFloor,
            floorPlaceables,
            options?.openingStates,
          );
          const solarTable = buildSeasonalSolarTable(location, targetFloor.north_angle_deg ?? 0, {
            stepMinutes: DEFAULT_SPOT_SUNLIGHT_STEP_MIN,
          });
          const wallHeightM = targetFloor.wall_height_m > 0 ? targetFloor.wall_height_m : 2.5;
          cached = { scene, solarTable, wallHeightM };
          offFloorCache.set(targetFloor.id, cached);
        }
        const canopyY = Math.min(
          cached.wallHeightM - 0.1,
          Math.max(0.1, (flower.z ?? 0) + DEFAULT_CANOPY_OFFSET_M),
        );
        const sunlight = estimatePointSunlightWithScene(
          { x: flower.x, y: canopyY, z: flower.y },
          cached.scene,
          cached.solarTable,
        );
        const climate = resolveFlowerClimateMetrics(flower, roomClimate, zoneClimate);
        const result = scoreSpotSuitability(sunlight, climate, needs);
        scores.set(flower.id, result.score);
        continue;
      }
    }

    scores.set(flower.id, null);
  }
  return scores;
}

export const CURRENT_SPOT_DEDUP_RADIUS_M = 0.65;

/**
 * Exclude any ranked Best/Great/Good callout pin that sits at the same spot
 * as the selected flower's Current Spot marker on `currentFloorId`.
 */
export function filterPinsExcludingCurrentSpot(
  pins: readonly RankedSpotPin[],
  flower: Flower | null,
  currentFloorId: string,
  minDistM: number = CURRENT_SPOT_DEDUP_RADIUS_M,
): RankedSpotPin[] {
  if (!flower || flower.floor_id !== currentFloorId) {
    return [...pins];
  }
  return pins.filter(
    (pin) => Math.hypot(pin.sample.x - flower.x, pin.sample.y - flower.y) >= minDistM,
  );
}

/**
 * Format the compact callout pin pill text (e.g. "Best Spot · 95%", "Good · 84%").
 */
export function formatSpotPinBadgeLabel(pin: RankedSpotPin, t: Translator): string {
  if (pin.rank === 1) {
    return t("scene3d.spotPinBest", { score: pin.score });
  }
  const band = pin.sample.suitability.band;
  if (band === "great") return t("scene3d.spotPinGreat", { score: pin.score });
  if (band === "good") return t("scene3d.spotPinGood", { score: pin.score });
  if (band === "fair") return t("scene3d.spotPinFair", { score: pin.score });
  return t("scene3d.spotPinPoor", { score: pin.score });
}

/**
 * Build an `UpsertFlowerInput` payload that moves an existing plant to a
 * ranked Spot Finder candidate (preserving all care/sensor/schedule fields).
 */
export function buildMoveFlowerToSpotInput(
  flower: Flower,
  pin: RankedSpotPin,
  floorId: string,
): UpsertFlowerInput {
  return {
    flower_id: flower.id,
    floor_id: floorId,
    name: flower.name,
    species: flower.species ?? null,
    x: pin.sample.x,
    y: pin.sample.y,
    z: pin.sample.z,
    diameter_m: flower.diameter_m,
    height_m: flower.height_m ?? null,
    watering_interval_days: flower.watering_interval_days,
    adaptive_watering_enabled: flower.adaptive_watering_enabled,
    auto_water_detection_enabled: flower.auto_water_detection_enabled,
    due_soon_hours: flower.due_soon_hours,
    moisture_entity_id: flower.moisture_entity_id,
    moisture_low_threshold: flower.moisture_low_threshold,
    care_info: flower.care_info,
    sunlight_estimate: pin.sample.sunlight,
    nfc_tag_id: flower.nfc_tag_id ?? null,
  };
}

/**
 * Build an `UpsertFlowerInput` payload that creates a new plant from a curated
 * species preset at a ranked Spot Finder candidate.
 */
export function buildCreateFlowerAtSpotInput(
  preset: PlantSpeciesPreset,
  pin: RankedSpotPin,
  floorId: string,
  language: Language,
): UpsertFlowerInput {
  return {
    floor_id: floorId,
    name: getPresetLocalizedName(preset, language),
    species: preset.botanical_name,
    x: pin.sample.x,
    y: pin.sample.y,
    z: pin.sample.z,
    diameter_m: 0.35,
    watering_interval_days: 7,
    due_soon_hours: 24,
    care_info: {
      summary: "",
      language,
      updated_at: new Date().toISOString(),
      source: "manual",
      light_level: preset.light_level,
      temp_min_c: preset.temp_min_c,
      temp_max_c: preset.temp_max_c,
      humidity_min_pct: preset.humidity_min_pct,
      humidity_max_pct: preset.humidity_max_pct,
    },
    sunlight_estimate: pin.sample.sunlight,
  };
}
