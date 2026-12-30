import { computeAdaptiveInterval, normalizeTemperatureC } from "../../api/status";
import type {
  AiPlantResult,
  Flower,
  HomeLocation,
  LastScannedTag,
  RoomClimateReadings,
  UpsertFlowerInput,
} from "../../api/types";
import {
  clampPlantHeight,
  MAX_PLANT_HEIGHT_M,
  MIN_PLANT_HEIGHT_M,
} from "../three/plants/plantSizing";
import { buildPestQuarantinePayload, parseOptionalCareInterval } from "./careLifecycleHelpers";
import { type FlowerDraftValues, resolveAutoWaterDetectionPayload } from "./flowerDrawerState";

export const MIN_DIAMETER_M = 0.05;
export const MAX_DIAMETER_M = 3.0;
export const MAX_ELEVATION_M = 20;

export const ELEVATION_PRESETS = [
  [0, "plant.elevationPresetFloor"],
  [0.75, "plant.elevationPresetTable"],
  [0.9, "plant.elevationPresetSill"],
  [1.5, "plant.elevationPresetShelf"],
] as const;

export function buildFlowerUpsertPayload(
  flower: Flower,
  overrides: Partial<UpsertFlowerInput>,
): UpsertFlowerInput {
  return {
    flower_id: flower.id,
    floor_id: flower.floor_id,
    name: flower.name,
    species: flower.species ?? null,
    x: flower.x,
    y: flower.y,
    z: flower.z,
    diameter_m: flower.diameter_m,
    height_m: flower.height_m ?? null,
    watering_interval_days: flower.watering_interval_days,
    adaptive_watering_enabled: Boolean(flower.adaptive_watering_enabled),
    auto_water_detection_enabled: Boolean(flower.auto_water_detection_enabled),
    due_soon_hours: flower.due_soon_hours,
    moisture_entity_id: flower.moisture_entity_id,
    moisture_low_threshold: flower.moisture_low_threshold,
    care_info: flower.care_info,
    plant_archetype: flower.plant_archetype ?? null,
    pot_style: flower.pot_style ?? null,
    pot_color: flower.pot_color ?? null,
    fertilize_interval_days: flower.fertilize_interval_days ?? null,
    fertilize_winter_pause: flower.fertilize_winter_pause !== false,
    rotate_interval_days: flower.rotate_interval_days ?? null,
    pest_quarantine: flower.pest_quarantine ?? null,
    ...overrides,
  };
}

export function buildRenameUpsertPayload(
  flower: Flower,
  nameDraft: string,
  speciesDraft: string,
): UpsertFlowerInput | null {
  const trimmed = nameDraft.trim();
  if (!trimmed) return null;
  return buildFlowerUpsertPayload(flower, {
    name: trimmed,
    species: speciesDraft.trim() || null,
  });
}

function parseDiameter(raw: string, fallback: number): number {
  const parsed = Number.parseFloat(raw);
  if (Number.isFinite(parsed) && parsed >= MIN_DIAMETER_M) {
    return Math.min(MAX_DIAMETER_M, Math.round(parsed * 1000) / 1000);
  }
  return fallback;
}

function parseHeight(raw: string, fallback: number | null): number | null {
  const parsed = Number.parseFloat(raw);
  if (Number.isFinite(parsed) && parsed >= MIN_PLANT_HEIGHT_M && parsed <= MAX_PLANT_HEIGHT_M) {
    return clampPlantHeight(parsed);
  }
  return fallback;
}

function parseElevation(raw: string, fallback: number): number {
  const parsed = Number.parseFloat(raw);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return Math.min(MAX_ELEVATION_M, parsed);
  }
  return fallback;
}

function parsePositiveInterval(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseMoistureThreshold(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : null;
}

export function buildSetupUpsertPayload(
  flower: Flower,
  drafts: FlowerDraftValues,
): UpsertFlowerInput {
  const parsedDueSoon = Number.parseFloat(drafts.dueSoon);
  const trimmedNfc = drafts.nfcTag.trim();
  const existingQuarantineFlaggedAt = flower.pest_quarantine?.active
    ? flower.pest_quarantine.flagged_at
    : null;

  return buildFlowerUpsertPayload(flower, {
    diameter_m: parseDiameter(drafts.diameter, flower.diameter_m),
    height_m: parseHeight(drafts.height, flower.height_m ?? null),
    z: parseElevation(drafts.z, flower.z),
    watering_interval_days: parsePositiveInterval(drafts.interval),
    adaptive_watering_enabled: drafts.adaptiveWatering,
    auto_water_detection_enabled: resolveAutoWaterDetectionPayload(
      drafts.moistureEntity,
      drafts.autoWaterDetection,
    ),
    due_soon_hours:
      Number.isFinite(parsedDueSoon) && parsedDueSoon >= 0 ? parsedDueSoon : flower.due_soon_hours,
    moisture_entity_id: drafts.moistureEntity || null,
    moisture_low_threshold: parseMoistureThreshold(drafts.moistureThreshold),
    nfc_tag_id: trimmedNfc || null,
    plant_archetype: drafts.plantArchetype || null,
    pot_style: drafts.potStyle,
    pot_color: drafts.potColor || null,
    fertilize_interval_days: parseOptionalCareInterval(drafts.fertilizeInterval),
    fertilize_winter_pause: drafts.fertilizeWinterPause,
    rotate_interval_days: parseOptionalCareInterval(drafts.rotateInterval),
    pest_quarantine: buildPestQuarantinePayload(
      drafts.quarantineActive,
      drafts.quarantineNote,
      existingQuarantineFlaggedAt,
    ),
  });
}

export interface AdaptiveIntervalPreview {
  base: number;
  effectiveIntervalDays: number;
  season: "winter" | "spring" | "summer" | "autumn";
  climateApplied: boolean;
}

export function extractActiveClimate(climate: RoomClimateReadings | null | undefined) {
  const temperature =
    climate?.temperature?.available && climate.temperature.value !== null
      ? climate.temperature
      : null;
  const humidity =
    climate?.humidity?.available && climate.humidity.value !== null ? climate.humidity : null;
  return {
    activeTemp: temperature,
    activeHumidity: humidity,
    hasClimate: Boolean(temperature || humidity),
  };
}

export function computeAdaptiveIntervalPreview(
  intervalDraft: string,
  adaptiveEnabled: boolean,
  climate: RoomClimateReadings | null | undefined,
  location: HomeLocation | undefined,
  now: Date = new Date(),
): AdaptiveIntervalPreview | null {
  const parsedBase = intervalDraft.trim() ? Number.parseFloat(intervalDraft) : Number.NaN;
  if (!adaptiveEnabled || !Number.isFinite(parsedBase) || parsedBase <= 0) {
    return null;
  }
  const { activeTemp, activeHumidity } = extractActiveClimate(climate);
  const tempC = activeTemp ? normalizeTemperatureC(activeTemp.value, activeTemp.unit) : null;
  const humPct = activeHumidity ? activeHumidity.value : null;
  const result = computeAdaptiveInterval(parsedBase, now, {
    latitude: location?.latitude,
    temperatureC: tempC,
    humidityPct: humPct,
  });
  return {
    base: parsedBase,
    effectiveIntervalDays: result.effectiveIntervalDays,
    season: result.season,
    climateApplied: result.climateApplied,
  };
}

export function resolveSuggestedInterval(
  flower: Pick<Flower, "watering_interval_days" | "care_info">,
  lastAiResult: AiPlantResult | null,
): number | null {
  const suggested =
    lastAiResult?.suggested_watering_interval_days ??
    flower.care_info?.suggested_watering_interval_days;
  if (
    typeof suggested === "number" &&
    suggested > 0 &&
    suggested !== flower.watering_interval_days
  ) {
    return suggested;
  }
  return null;
}

export function shouldShowNameSuggestion(
  flower: Pick<Flower, "name">,
  lastAiResult: AiPlantResult | null,
): boolean {
  const suggested = lastAiResult?.suggested_name;
  return Boolean(suggested) && suggested?.trim().toLowerCase() !== flower.name.trim().toLowerCase();
}

export function isIncomingNfcScan(
  scanningNfc: boolean,
  lastScannedTag: LastScannedTag | null,
  scanBaseline: string | null,
): lastScannedTag is LastScannedTag {
  return Boolean(
    scanningNfc && lastScannedTag?.tag_id && lastScannedTag.scanned_at !== scanBaseline,
  );
}
